import { reviewGit } from "./gitReview";
import { launchTerminal } from "./pty";
import { app, BrowserWindow, dialog, ipcMain, nativeImage } from "electron";
import { DatabaseSync } from "node:sqlite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, resolve, dirname } from "node:path";
import {
  watch,
  chmodSync,
  realpathSync,
  statSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Runtime } from "./runtime";
import {
  usesFullAccess,
  conflicts,
  type Checkout,
  initial,
  restore,
  apply,
  ready,
  running,
  removeSession,
  clean,
  type OfficeState,
  type Member,
  type Job,
  type Snapshot,
} from "./core";
import type { Catalog, Update } from "./types";
import { schema } from "./rpc";
let db: DatabaseSync, win: BrowserWindow, current: Project | undefined;
const projects = new Map<string, Project>();
const recent = () =>
  (
    db.prepare("SELECT cwd FROM offices ORDER BY touched DESC").all() as {
      cwd: string;
    }[]
  ).map((x) => x.cwd);
const run = promisify(execFile);
const git = async (cwd: string, ...args: string[]) =>
  (
    await run(
      "/usr/bin/git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd, timeout: 15000, maxBuffer: 1024 * 1024 },
    )
  ).stdout;
let timer: NodeJS.Timeout | undefined;
function refresh() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (win && !win.isDestroyed()) win.webContents.send("snapshot", snapshot());
  }, 90);
}
function snapshot(): Snapshot {
  return {
    conflicts: current?.checkout
      ? conflicts(
          current.checkout,
          Array.from(projects.values()).flatMap((p) =>
            p.checkout ? [p.checkout] : [],
          ),
        )
      : [],
    cli: !!current?.cli,
    shell: !!current?.shell,
    server: current?.server,
    autoAccept: current?.runtime.autoAccept,
    state: current?.s,
    catalog: current?.catalog,
    info: current?.info || "",
    git: current?.changes || "",
    recent: recent(),
    overview: Array.from(projects.values(), (p) => ({
      cwd: p.cwd,
      active: p.s.jobs.filter(running).length,
      pending: p.s.pending.length,
    })),
  };
}
class Project {
  s: OfficeState;
  cli?: ReturnType<typeof launchTerminal>;
  shell?: ReturnType<typeof launchTerminal>;
  server?: Snapshot["server"];
  runtime: Runtime;
  catalog?: Catalog;
  info = "Connecting to Codex…";
  checkout?: Checkout;
  changes = "";
  dirty = false;
  attached = new Set<string>();
  constructor(public cwd: string) {
    const row = db.prepare("SELECT data FROM offices WHERE cwd=?").get(cwd);
    this.s = row ? JSON.parse(String(row.data)) : initial(cwd);
    restore(this.s);
    this.runtime = new Runtime(cwd, (u) => this.receive(u));
    this.save();
    void this.scan();
  }
  save() {
    this.dirty = false;
    db.prepare("INSERT OR REPLACE INTO offices VALUES (?,?,?)").run(
      this.cwd,
      Date.now(),
      JSON.stringify({
        ...this.s,
        pending: [],
        jobs: this.s.jobs.map((j) => ({ ...j, text: clean(j.text) })),
        people: this.s.people.map((p) => ({ ...p, task: clean(p.task) })),
      }),
    );
  }
  changed() {
    this.dirty = true;
    refresh();
  }
  async status() {
    try {
      const root = (
        await git(
          this.cwd,
          "rev-parse",
          "--path-format=absolute",
          "--git-common-dir",
        )
      ).trim();
      const raw = await git(this.cwd, "status", "-z", "--no-renames");
      const records = raw.split("\0").filter(Boolean);
      this.checkout = {
        root,
        cwd: this.cwd,
        files: records.map((line) => line.slice(3)),
        unmerged: records
          .filter((line) => /^(DD|AU|UD|UA|DU|AA|UU) /.test(line))
          .map((line) => line.slice(3)),
      };
    } catch {
      this.checkout = undefined;
    }
    this.changes = await git(this.cwd, "status", "--short", "--branch")
      .then(clean)
      .catch(() => "Git unavailable");
    this.changed();
  }
  async scan() {
    void this.status();
    try {
      this.catalog = await this.runtime.catalog();
      this.info = existsSync(join(this.cwd, "AGENTS.md"))
        ? "AGENTS.md detected"
        : "";
    } catch (e) {
      this.info = clean(String(e));
    }
    this.changed();
  }
  receive(u: Update) {
    if (
      this.s.hiddenPeople?.includes(u.id) ||
      (u.child?.id && this.s.hiddenPeople?.includes(u.child.id))
    )
      return;
    const resolveId = (id: string) =>
      this.s.people.find((p) => p.thread === id)?.id || id;
    const id = resolveId(u.id);
    const child = u.child
      ? {
          ...u.child,
          parent: u.child.parent ? resolveId(u.child.parent) : undefined,
        }
      : undefined;
    if (u.status === "offline" || u.type === "disconnected")
      this.attached.delete(u.id);
    apply(this.s, { ...u, id, child });
    this.changed();
    if (["completed", "error", "interrupted"].includes(u.status || "")) {
      void this.status();
      this.pump();
    }
  }
  async attach(p: Member, j?: Job) {
    if (p.thread && this.attached.has(p.thread)) return p.thread;
    const thread = await this.runtime.start({
      resume: p.thread,
      model: j?.model,
      effort: j?.effort,
      role: p.kind === "worker" ? p.role : undefined,
      readOnly: p.readOnly,
      access: p.access,
    });
    p.thread = thread;
    this.attached.add(thread);
    return thread;
  }
  pump() {
    if (this.cli) return;
    let j: Job | undefined;
    while ((j = ready(this.s))) {
      j.stage = "Assigned";
      let p = this.s.people.find((a) => a.id === j!.owner);
      if (!p) {
        p = {
          id: randomUUID(),
          kind: "worker",
          role: j.role,
          name: j.role,
          status: "available",
          task: "",
          readOnly: j.readOnly,
          access: j.access,
        };
        this.s.people.push(p);
        j.owner = p.id;
      }
      p.task = clean(j.text);
      p.status = "task assigned";
      p.started = Date.now();
      p.end = undefined;
      this.changed();
      void this.execute(j, p);
    }
  }
  async execute(j: Job, p: Member) {
    try {
      if (realpathSync(this.cwd) !== this.cwd)
        throw Error("Project path changed. Reopen the folder.");
      const id = await this.attach(p, j);
      j.stage = "In progress";
      apply(this.s, {
        id: p.id,
        type: "user",
        text: j.text,
        status: "thinking",
      });
      this.save();
      this.changed();
      j.requestedFullAccess = usesFullAccess(p, this.s.fullAccess);
      await this.runtime.send(
        id,
        j.text,
        j.effort,
        j.model,
        j.images,
        j.requestedFullAccess,
      );
    } catch (e) {
      if (p.thread) this.attached.delete(p.thread);
      this.receive({
        id: p.id,
        type: "error",
        text: clean(String(e)),
        status: "error",
      });
    }
  }
  async action(a: z.infer<typeof schema>) {
    const s = this.s;
    const person = "id" in a ? s.people.find((p) => p.id === a.id) : undefined;
    const job = "id" in a ? s.jobs.find((j) => j.id === a.id) : undefined;
    const checkRole = (r: string) => {
      const role = this.catalog?.agents.find((d) => d.name === r);
      if (r && !role) throw Error("Unknown role");
      return role;
    };
    switch (a.op) {
      case "stopShell":
        this.shell?.close();
        return;
      case "startShell":
      case "startCli": {
        const kind = a.op === "startShell" ? "shell" : "cli";
        if (kind === "shell" && this.shell) return;
        if (
          kind === "cli" &&
          (this.cli || s.paused || s.jobs.some(running) || s.pending.length)
        )
          throw Error(
            "Resume scheduling and wait for active tasks before launching the CLI.",
          );
        this[kind] = launchTerminal(
          this.cwd,
          kind,
          (data) => {
            if (current === this && !win.isDestroyed())
              win.webContents.send(
                "terminal",
                this.cwd,
                data,
                kind === "shell",
              );
          },
          (code) => {
            this[kind] = undefined;
            if (kind === "shell") {
              this.server = undefined;
              refresh();
              return;
            }
            apply(s, {
              id: "main",
              type: "cli",
              text: "Independent CLI exited with code " + code,
            });
            this.changed();
            void this.scan();
            this.pump();
          },
          (url) => {
            this.server = { url, id: randomUUID() };
            if (current === this) refresh();
          },
        );
        break;
      }
      case "key":
        (a.shell ? this.shell : this.cli)?.term.write(a.input);
        return;
      case "resize":
        (a.shell ? this.shell : this.cli)?.term.resize(a.cols, a.rows);
        return;
      case "repaint":
        (a.shell ? this.shell : this.cli)?.repaint();
        return;
      case "stopCli":
        this.cli?.close();
        return;
      case "add": {
        checkRole(a.id);
        const worker: Member = {
          id: randomUUID(),
          role: a.id,
          kind: "worker",
          name: a.id,
          status: "available",
          task: "",
          access: a.access,
          readOnly: a.access === "read-only",
        };
        s.people.push(worker);
        this.changed();
        this.save();
        return worker.id;
      }
      case "refresh":
        await this.scan();
        break;
      case "commits":
      case "branches":
      case "pushes": {
        const read = (...args: string[]) => git(this.cwd, ...args);
        const branch = (
          await read(
            "status",
            "--short",
            "--branch",
            "--untracked-files=no",
          ).then((output) => output.split("\n")[0])
        ).replace(/^## /, "");
        const result = { branch: clean(branch), rows: [] as string[][] };
        if (a.op === "commits") {
          const log = await read(
            "log",
            "--all",
            "--max-count=60",
            "--date-order",
            "--no-color",
            "--no-show-signature",
            "--format=%h%x09%s%x09%an%x09%ad%x09%D",
            "--date=format-local:%Y-%m-%d %H:%M",
          );
          result.rows = log
            .split("\n")
            .filter(Boolean)
            .map((line) => line.split("\t").map(clean));
        } else if (a.op === "branches") {
          const refs = await read(
            "for-each-ref",
            "--sort=refname",
            "--sort=-HEAD",
            "--format=%(HEAD)%09%(refname:short)%09%(objectname:short)%09%(upstream:short)%09%(upstream:track)%09%(refname)",
            "refs/heads",
            "refs/remotes",
          );
          result.rows = refs
            .split("\n")
            .filter(Boolean)
            .map((line) => line.split("\t").map(clean));
        } else {
          const log = await read(
            "reflog",
            "show",
            "--all",
            "--max-count=40",
            "--grep-reflog=^update by push$",
            "--date=format-local:%Y-%m-%d %H:%M",
            "--format=%h%x09%gD%x09%s",
            "--no-color",
            "--no-show-signature",
          );
          for (const line of log.split("\n")) {
            const [hash, selector, subject] = line.split("\t");
            const match = selector?.match(/^refs\/remotes\/(.+)@\{(.+)\}$/);
            if (match)
              result.rows.push([hash, match[1], match[2], subject].map(clean));
          }
        }
        return result;
      }
      case "autoAccept":
        this.runtime.autoAccept = a.enabled;
        break;
      case "reviewGit":
        return reviewGit(this.cwd);
      case "reviewDecision":
        await reviewGit(this.cwd, a);
        await this.status();
        return true;
      case "diff": {
        const status = await git(this.cwd, "status", "--short", "--branch")
          .then(clean)
          .catch(() => "Git unavailable");
        if (status !== this.changes)
          await Promise.all([...projects.values()].map((p) => p.status()));
        if (status === "Git unavailable") return status;
        const args = ["diff", "--no-color", "--no-ext-diff", "--no-textconv"];
        const hasHead = await git(
          this.cwd,
          "rev-parse",
          "--verify",
          "HEAD",
        ).then(
          () => true,
          () => false,
        );
        try {
          const patch = hasHead
            ? await git(this.cwd, ...args, "HEAD", "--")
            : (await git(this.cwd, ...args, "--cached")) +
              (await git(this.cwd, ...args));
          return (
            status +
            (patch.length > 24000
              ? "\nShowing the end of a large diff.\n"
              : "\n") +
            clean(patch)
          );
        } catch {
          return status + "\nCould not load the diff. It may exceed 1 MB.";
        }
      }
      case "pause":
        s.paused = !s.paused;
        break;
      case "route": {
        if (
          a.model &&
          !this.catalog?.models.some(
            (m) =>
              m.name === a.model && (!a.effort || m.efforts.includes(a.effort)),
          )
        )
          throw Error("Invalid model preset");
        s.routes ??= {};
        if (a.model)
          s.routes[a.category] = { model: a.model, effort: a.effort };
        else delete s.routes[a.category];
        break;
      }
      case "permissions":
        s.fullAccess = a.fullAccess;
        break;
      case "limit":
        s.limit = a.limit;
        s.budget = a.budget;
        break;
      case "template":
        if (a.text.trim())
          s.templates = [...new Set([...s.templates, clean(a.text)])].slice(
            -25,
          );
        break;
      case "resume": {
        if (!this.catalog?.history.some((h) => h.id === a.id))
          throw Error("Unknown thread");
        const existing = s.people.find((p) => p.thread === a.id);
        if (existing) return existing.id;
        const p: Member = {
          id: randomUUID(),
          thread: a.id,
          kind: "worker",
          role: "Resumed session",
          status: "offline",
          task: "",
          name: "Session " + a.id.slice(0, 6),
        };
        s.people.push(p);
        try {
          await this.attach(p);
          p.status = "idle";
        } catch (e) {
          s.people = s.people.filter((x) => x !== p);
          throw e;
        }
        this.changed();
        return p.id;
      }
      case "removeSession":
        removeSession(s, a.id);
        break;
      case "interrupt":
        if (person?.thread) await this.runtime.interrupt(person.thread);
        break;
      case "answer": {
        const req = s.pending.find((r) => r.key === a.id);
        if (!req) throw Error("Request expired");
        await this.runtime.answer(req.key, a.accept, a.answers);
        s.pending = s.pending.filter((r) => r !== req);
        const p = s.people.find((p) => p.id === req.id);
        if (p && p.status === "waiting for approval") p.status = "thinking";
        break;
      }
      case "stage":
        if (job && !running(job)) {
          if (a.stage === "Completed" && job.stage !== "Review")
            throw Error("Only reviewed work can be accepted");
          if (job.stage === "Completed") throw Error("Create a follow-up task");
          if (a.role !== undefined) {
            const role = checkRole(a.role);
            job.access = a.role ? (role?.sandbox ?? "read-only") : undefined;
            job.readOnly = job.access === "read-only";
            job.owner = a.role ? undefined : "main";
            job.role = a.role;
          }
          job.stage = a.stage;
          job.turn = undefined;
        }
        break;
      case "files": {
        const query = a.query.toLowerCase();
        const found: string[] = [];
        const dirs = [""];
        let visited = 0;
        while (dirs.length && visited < 20000) {
          const dir = dirs.shift()!;
          let entries;
          try {
            entries = readdirSync(join(this.cwd, dir), { withFileTypes: true });
          } catch {
            continue;
          }
          for (const entry of entries) {
            if (++visited > 20000) break;
            if (
              entry.name.startsWith(".") ||
              ["node_modules", "dist", "vendor", "build"].includes(entry.name)
            )
              continue;
            const path = dir ? `${dir}/${entry.name}` : entry.name;
            if (entry.isDirectory()) dirs.push(path);
            else if (entry.isFile() && path.toLowerCase().includes(query))
              found.push(path);
          }
        }
        return found
          .sort((a, b) => a.length - b.length || a.localeCompare(b))
          .slice(0, 30);
      }
      case "send": {
        const role = checkRole(a.role);
        if (
          (!a.text.trim() && !a.images?.length) ||
          a.deps.some((id) => !s.jobs.some((j) => j.id === id))
        )
          throw Error("Invalid task");
        if (a.effort && !a.model) throw Error("Choose a model first");
        if (
          a.model &&
          !this.catalog?.models.some(
            (m) =>
              m.name === a.model && (!a.effort || m.efforts.includes(a.effort)),
          )
        )
          throw Error("Unsupported model or effort");
        let p = a.role ? undefined : person;
        if (!p && !a.role) throw Error("Select a conversation");
        let text = a.text || "Please review the attached image.";
        const images = (a.images || []).map((data) => {
          const image = nativeImage.createFromBuffer(
            Buffer.from(data.slice(data.indexOf(",") + 1), "base64"),
          );
          if (image.isEmpty()) throw Error("Could not read the pasted image");
          const folder = join(app.getPath("userData"), "attachments");
          mkdirSync(folder, { recursive: true, mode: 0o700 });
          const path = join(folder, randomUUID() + ".png");
          writeFileSync(path, image.toPNG(), { mode: 0o600, flag: "wx" });
          return path;
        });
        if (p?.kind === "native") {
          text =
            "Use native followup_task to send the text below to agent " +
            p.name +
            " (" +
            p.thread +
            "). Wait for that agent to respond and include its actual answer in your reply. If the agent is unavailable, report that.\n" +
            text;
          const visited = new Set<string>();
          while (p?.kind === "native") {
            if (visited.has(p.id))
              throw Error("Invalid parent chain. Select Codex directly.");
            visited.add(p.id);
            const parent: string | undefined = p.parent;
            p = s.people.find((q) => q.id === parent);
          }
          if (!p) throw Error("Parent unavailable");
        }
        if (
          !a.queue &&
          p?.thread &&
          s.jobs.some((j) => j.stage === "In progress" && j.owner === p!.id) &&
          !a.backlog &&
          !a.deps.length
        ) {
          await this.runtime.send(
            p.thread,
            text,
            undefined,
            undefined,
            images,
            s.fullAccess,
          );
          apply(s, { id: p.id, type: "user", text });
          break;
        }
        // A message cannot change an existing session's permissions.
        const access = p
          ? p.access
          : (a.access ?? role?.sandbox ?? "read-only");
        s.jobs.push({
          id: randomUUID(),
          text,
          images,
          role: a.role,
          owner: p?.id,
          stage: a.backlog ? "Backlog" : "Ready",
          deps: a.deps,
          access,
          readOnly: p ? !!p.readOnly : access === "read-only",
          review: a.review,
          model: a.model || undefined,
          effort: a.effort || undefined,
        });
        break;
      }
    }
    this.changed();
    this.pump();
    this.save();
  }
}
function open(path: string) {
  const cwd = realpathSync(path);
  if (!statSync(cwd).isDirectory()) throw Error("Select a directory");
  current = projects.get(cwd) ?? new Project(cwd);
  projects.set(cwd, current);
  current.save();
  refresh();
}
app.setName("Agentopia");

const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
app.on("second-instance", (_event, args, cwd) => {
  const folder = args
    .slice(app.isPackaged ? 1 : 2)
    .find((a) => !a.startsWith("-"));
  if (folder)
    try {
      open(resolve(cwd, folder));
    } catch {}
  win?.show();
  win?.focus();
});
if (primary)
  app.whenReady().then(() => {
    const file = join(app.getPath("userData"), "office.sqlite");
    const previousMask = process.umask(0o077);
    try {
      db = new DatabaseSync(file);
      chmodSync(file, 0o600);
    } finally {
      process.umask(previousMask);
    }
    const agents = join(
      process.env.CODEX_HOME || join(homedir(), ".codex"),
      "agents",
    );
    let debounce: NodeJS.Timeout;
    if (existsSync(agents)) {
      try {
        watch(agents, { persistent: false }, () => {
          clearTimeout(debounce);
          debounce = setTimeout(() => void current?.scan(), 500);
        }).on("error", () => {});
      } catch {}
    }
    db.exec(
      "CREATE TABLE IF NOT EXISTS offices (cwd TEXT PRIMARY KEY,touched INTEGER,data TEXT)",
    );
    win = new BrowserWindow({
      width: 1500,
      height: 970,
      minWidth: 1024,
      minHeight: 690,
      backgroundColor: "#111519",
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: join(__dirname, "preload.cjs"),
      },
    });
    win.removeMenu();
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_w, _p, cb) =>
      cb(false),
    );
    const arg = process.argv
      .slice(app.isPackaged ? 1 : 2)
      .find((x) => !x.startsWith("-"));
    const first =
      arg ||
      recent().find((p) => {
        try {
          return realpathSync(p) === p;
        } catch {
          return false;
        }
      });
    if (first)
      try {
        open(first);
      } catch {}
    ipcMain.handle("action", async (e, input) => {
      if (e.senderFrame !== win.webContents.mainFrame)
        throw Error("Unauthorized frame");
      const a = schema.parse(input);
      if (a.op === "init") return snapshot();
      if (a.op === "fullscreen") {
        win.setFullScreen(!win.isFullScreen());
        return;
      }
      if (a.op === "open" || a.op === "new") {
        const { filePaths } = await dialog.showOpenDialog(win, {
          title: a.op === "new" ? "Select parent folder" : "Open project",
          properties: ["openDirectory", "createDirectory"],
        });
        if (filePaths[0]) {
          let path = filePaths[0];
          if (a.op === "new") {
            path = join(path, a.name);
            mkdirSync(path);
          }
          open(path);
        }
        return;
      }
      if (a.op === "switch") {
        if (!recent().includes(a.id) || realpathSync(a.id) !== a.id)
          throw Error("Reopen the folder");
        open(a.id);
        return;
      }
      if (!current || a.cwd !== current.cwd) throw Error("Project changed");
      if (
        [
          "worktree",
          "reviewGit",
          "reviewDecision",
          "autoAccept",
          "diff",
          "commits",
          "branches",
          "pushes",
          "startCli",
          "startShell",
          "refresh",
          "resume",
          "send",
          "files",
        ].includes(a.op) &&
        realpathSync(current.cwd) !== current.cwd
      )
        throw Error("Project path changed");
      if (a.op === "worktree") {
        const path = join(
          dirname(current.cwd),
          "agentopia-" + randomUUID().slice(0, 10),
        );
        await git(
          current.cwd,
          "worktree",
          "add",
          "-b",
          "agentopia/" + a.name,
          path,
          "HEAD",
        );
        open(path);
        return;
      }
      return current.action(a);
    });
    setInterval(() => {
      for (const p of projects.values()) if (p.dirty) p.save();
    }, 1000).unref();
    void win.loadFile(join(__dirname, "index.html"));
  });
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  for (const p of projects.values()) {
    p.save();
    p.runtime.close();
    p.cli?.close();
    p.shell?.close();
  }
  db?.close();
});
