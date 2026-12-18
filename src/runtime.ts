import { lstatSync, realpathSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readFile, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { parse } from "smol-toml";
import type { ClientRequest } from "../protocol/ClientRequest";
import type { ServerNotification } from "../protocol/ServerNotification";
import type { ServerRequest } from "../protocol/ServerRequest";
import type { Thread } from "../protocol/v2/Thread";
import type { ThreadItem } from "../protocol/v2/ThreadItem";
import type { ThreadStartResponse } from "../protocol/v2/ThreadStartResponse";
import type { ThreadResumeResponse } from "../protocol/v2/ThreadResumeResponse";
import type { ThreadReadResponse } from "../protocol/v2/ThreadReadResponse";
import type { ThreadListResponse } from "../protocol/v2/ThreadListResponse";
import type { ThreadItemsListResponse } from "../protocol/v2/ThreadItemsListResponse";

import type { TurnStartResponse } from "../protocol/v2/TurnStartResponse";
import type { ModelListResponse } from "../protocol/v2/ModelListResponse";
import type { SkillsListResponse } from "../protocol/v2/SkillsListResponse";
import type { ListMcpServerStatusResponse } from "../protocol/v2/ListMcpServerStatusResponse";
import type { UserInput } from "../protocol/v2/UserInput";
import { usesFullAccess, type Access } from "./core";
import type { Catalog, Definition, Person, Update } from "./types";

type Method = ClientRequest["method"];
type Params<M extends Method> = Extract<ClientRequest, { method: M }>["params"];
type RequestId = ServerRequest["id"];
type ApprovalRequest = Extract<
  ServerRequest,
  {
    method:
      | "item/commandExecution/requestApproval"
      | "item/fileChange/requestApproval"
      | "item/permissions/requestApproval"
      | "item/tool/requestUserInput";
  }
>;
type Pending = {
  resolve(value: unknown): void;
  reject(reason: Error): void;
  timer: NodeJS.Timeout;
};
type Entry = import("../protocol/v2/FileUpdateChange").FileUpdateChange;
type Role = Definition & { instructions?: string };

const managerInstructions = [
  "You are the main project orchestrator in Agentopia. Follow the project and global AGENTS.md instructions.",
  "Apply installed Superpowers workflows where relevant. Handle simple tasks directly.",
  "For complex work, choose native subagents by capability, give them scoped ownership, and parallelize only independent work.",
  "Coordinate integration, review and verification. Report measured results and any unresolved issues.",
].join(" ");

export function frameDecoder(maxBytes = 32 * 1024 * 1024) {
  let buffer = "";
  return (chunk: string) => {
    const lines = (buffer + chunk).split("\n");
    buffer = lines.pop() ?? "";
    if (
      Buffer.byteLength(buffer) > maxBytes ||
      lines.some((line) => Buffer.byteLength(line) > maxBytes)
    ) {
      throw new Error("Codex protocol frame exceeded the receive limit.");
    }
    return lines.filter((line) => line.trim());
  };
}

export function redact(text: string) {
  return text
    .replace(/\bBearer\s+[\w.\-~+/=]+/gi, "Bearer [redacted]")
    .replace(
      /\b(?:sk-[\w-]{8,}|gh[opstu]_[\w-]{8,}|github_pat_[\w-]{8,})\b/g,
      "[redacted]",
    )
    .replace(
      /((?:["']?[\w-]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret)["']?)\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi,
      "$1[redacted]",
    )
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      "[redacted]",
    )
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[redacted]@");
}

export function runtimeStatus(state: string) {
  switch (state) {
    case "inProgress":
    case "running":
      return "thinking";
    case "pendingInit":
      return "task assigned";
    case "failed":
    case "errored":
    case "systemError":
      return "error";
    case "interrupted":
    case "completed":
      return state;
    case "notLoaded":
    case "shutdown":
    case "notFound":
      return "offline";
    default:
      return "idle";
  }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
const str = (value: unknown) => (typeof value === "string" ? value : undefined);
const codexHome = () => process.env.CODEX_HOME || join(homedir(), ".codex");

async function toml(path: string) {
  try {
    return object(parse(await readFile(path, "utf8")));
  } catch {
    return {};
  }
}

async function projectRoots(cwd: string) {
  const roots = [codexHome()];
  const dirs: string[] = [];
  let dir = cwd;
  while (dir !== dirname(dir) && dir !== homedir()) {
    dirs.unshift(join(dir, ".codex"));
    const entries: string[] = await readdir(dir).catch((): string[] => []);
    if (entries.includes(".git")) break;
    dir = dirname(dir);
  }
  return [...roots, ...dirs];
}

async function definitions(roots: string[]) {
  const roles = new Map<string, Role>();
  for (const root of roots) {
    const directory = join(root, "agents");
    if ((await realpath(directory).catch(() => null)) !== directory) continue;
    const files = (await readdir(directory).catch(() => [])).filter((name) =>
      name.endsWith(".toml"),
    );
    const configs = await Promise.all(
      files.map(async (file) => {
        const path = join(directory, file);
        return (await realpath(path).catch(() => null)) === path
          ? toml(path)
          : (Object.create(null) as Record<string, unknown>);
      }),
    );
    for (const config of configs) {
      const name = str(config.name);
      const description = str(config.description);
      if (!name || !description) continue;
      roles.set(name, {
        name,
        description,
        model: str(config.model),
        effort: str(config.model_reasoning_effort),
        instructions: str(config.developer_instructions),
        sandbox:
          config.sandbox_mode === "read-only" ||
          config.sandbox_mode === "workspace-write"
            ? config.sandbox_mode
            : undefined,
      });
    }
  }
  return roles;
}

function sourceParent(thread: Thread) {
  const source = thread.source;
  if (typeof source !== "object" || !("subAgent" in source)) return undefined;
  const agent = source.subAgent;
  return typeof agent === "object" && "thread_spawn" in agent
    ? agent.thread_spawn.parent_thread_id
    : undefined;
}

function summarize(item: ThreadItem): string | undefined {
  switch (item.type) {
    case "agentMessage":
      return item.text;
    case "userMessage":
      return item.content
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n");
    case "commandExecution":
      return [
        item.command,
        item.aggregatedOutput,
        item.exitCode === null ? "" : "Exit code " + item.exitCode,
      ]
        .filter(Boolean)
        .join("\n");
    case "fileChange":
      return item.changes.map((change) => change.path).join("\n");
    case "mcpToolCall":
      return item.server + " / " + item.tool + " · " + item.status;
    case "dynamicToolCall":
      return item.tool + " · " + item.status;
    case "collabAgentToolCall":
      return item.tool + " · " + item.receiverThreadIds.join(", ");
    case "plan":
      return item.text;
    default:
      return undefined;
  }
}

export class Runtime {
  private proc?: ChildProcessWithoutNullStreams;
  private ready?: Promise<void>;
  private closed = false;
  private nextId = 0;
  private pending = new Map<number, Pending>();
  private approvals = new Map<string, ApprovalRequest>();
  private displayedOperations = new Map<string, string>();
  private answering = new Set<string>();
  private managed = new Map<
    string,
    {
      active?: string;
      submitting?: boolean;
      disconnected?: boolean;
      defaults?: Pick<ThreadStartResponse, "sandbox" | "approvalPolicy">;
      fullAccess?: boolean;
      readOnly?: boolean;
      access?: Access;
    }
  >();
  private children = new Map<string, Person>();
  private itemState = new Map<string, Set<string>>();
  private patches = new Map<string, Entry[]>();
  private snapshots = new Map<string, NodeJS.Timeout>();
  private closing = new WeakSet<ChildProcessWithoutNullStreams>();

  constructor(
    private cwd: string,
    private emit: (update: Update) => void,
  ) {}

  private publish(update: Update) {
    const child = this.children.get(update.id);
    if (child && update.status) child.status = update.status;
    const clean = (value: string) => redact(value).slice(0, 64 * 1024);
    this.emit({
      ...update,
      text: update.text === undefined ? undefined : clean(update.text),
      child: update.child && {
        ...update.child,
        name: update.child.name && clean(update.child.name),
        task: update.child.task && clean(update.child.task),
      },
      approval: update.approval && {
        ...update.approval,
        action: update.approval.action,
        questions: update.approval.questions?.map((q) => ({
          ...q,
          question: clean(q.question),
        })),
      },
    });
  }

  private startProcess() {
    if (this.closed) throw new Error("Codex runtime is closed.");
    const proc = spawn(
      process.env.AGENTOPIA_CODEX_BIN || "codex",
      ["app-server", "--listen", "stdio://"],
      {
        cwd: this.cwd,
        shell: false,
      },
    );
    this.proc = proc;
    proc.stderr.resume();
    proc.stdout.setEncoding("utf8");
    const decode = frameDecoder();
    proc.stdout.on("data", (chunk: string) => {
      try {
        for (const line of decode(chunk)) this.receive(JSON.parse(line));
      } catch {
        this.disconnect(
          proc,
          "Codex sent an invalid protocol frame. Resume the conversation to reconnect.",
        );
      }
    });
    proc.once("error", (error) =>
      this.disconnect(
        proc,
        "Could not launch Codex App Server (" +
          (error as NodeJS.ErrnoException).code +
          ").",
      ),
    );
    proc.stdin.on("error", () =>
      this.disconnect(
        proc,
        "The Codex connection closed. Resume the conversation to reconnect.",
      ),
    );
    proc.once("exit", (code, signal) => {
      this.disconnect(
        proc,
        "Codex App Server exited (" +
          (signal ?? code) +
          "). Resume the conversation to reconnect.",
      );
    });
    this.ready = this.raw(proc, "initialize", {
      clientInfo: { name: "agentopia", title: "Agentopia", version: "0.3.0" },
      capabilities: {
        experimentalApi: true,
        requestAttestation: false,
        requiredHumanApproval: true,
      },
    }).then(() => this.write(proc, { method: "initialized" }));
    return this.ready;
  }

  private terminate(proc: ChildProcessWithoutNullStreams) {
    if (this.closing.has(proc)) return;
    this.closing.add(proc);
    proc.stdin.end();
    if (proc.exitCode !== null || proc.signalCode !== null) return;
    proc.kill("SIGTERM");
    const timer = setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null)
        proc.kill("SIGKILL");
    }, 2000);
    timer.unref();
    proc.once("close", () => clearTimeout(timer));
  }

  private disconnect(proc: ChildProcessWithoutNullStreams, message: string) {
    if (this.proc !== proc) return;
    this.proc = undefined;
    this.ready = undefined;
    this.terminate(proc);
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(message));
    }
    this.pending.clear();
    for (const [key, request] of this.approvals) {
      if (this.closed) break;
      this.publish({
        id: request.params.threadId,
        type: "resolved",
        item: key,
        text: "Connection closed.",
      });
    }
    this.approvals.clear();
    this.displayedOperations.clear();
    this.answering.clear();
    this.patches.clear();
    for (const timer of this.snapshots.values()) clearTimeout(timer);
    this.snapshots.clear();
    for (const [id, state] of this.managed) {
      const status = state.active || state.submitting ? "error" : "offline";
      state.disconnected = true;
      state.active = undefined;
      if (!this.closed)
        this.publish({ id, type: "disconnected", text: message, status });
    }
    for (const id of this.children.keys()) {
      if (!this.closed)
        this.publish({ id, type: "status", text: message, status: "offline" });
    }
  }

  private write(proc: ChildProcessWithoutNullStreams, frame: object) {
    if (this.proc !== proc || !proc.stdin.writable)
      return Promise.reject(new Error("Codex connection is closed."));
    return new Promise<void>((resolve, reject) =>
      proc.stdin.write(JSON.stringify(frame) + "\n", (error) =>
        error ? reject(error) : resolve(),
      ),
    );
  }

  private raw<M extends Method>(
    proc: ChildProcessWithoutNullStreams,
    method: M,
    params: Params<M>,
  ) {
    if (this.pending.size >= 64)
      return Promise.reject(new Error("Codex request queue is full."));
    const id = ++this.nextId;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Codex did not answer " + method + " in time."));
      }, 45_000);
      timer.unref();
      this.pending.set(id, { resolve, reject, timer });
      void this.write(proc, { id, method, params }).catch((error) => {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      });
    });
  }

  private rpc<T, M extends Method>(method: M, params: Params<M>): Promise<T> {
    return (this.ready ?? this.startProcess()).then(() => {
      if (!this.proc)
        throw new Error("Codex connection closed during initialization.");
      return this.raw(this.proc, method, params) as Promise<T>;
    });
  }

  private receive(frame: unknown) {
    const wire = object(frame);
    if (typeof wire.method === "string") {
      if ("id" in wire) this.serverRequest(wire as ServerRequest);
      else this.notification(wire as ServerNotification);
      return;
    }
    if (typeof wire.id !== "number") return;
    const pending = this.pending.get(wire.id);
    if (!pending) return;
    this.pending.delete(wire.id);
    clearTimeout(pending.timer);
    if (wire.error) {
      pending.reject(
        new Error(
          redact(str(object(wire.error).message) ?? "Codex request failed."),
        ),
      );
    } else {
      pending.resolve(wire.result);
    }
  }

  async catalog(): Promise<Catalog> {
    const roots = await projectRoots(this.cwd);
    const [agents, servers] = await Promise.all([
      definitions([codexHome()]),
      Promise.all(roots.map((root) => toml(join(root, "config.toml")))),
    ]);
    const configured = new Map<string, Catalog["servers"][number]>();
    for (const config of servers) {
      for (const [name, server] of Object.entries(object(config.mcp_servers))) {
        configured.set(name, {
          name,
          status: object(server).enabled === false ? "disabled" : "configured",
          tools: [],
        });
      }
    }
    const [skills, mcp, models, threads] = await Promise.allSettled([
      this.rpc<SkillsListResponse, "skills/list">("skills/list", {
        cwds: [this.cwd],
        forceReload: true,
      }),
      this.rpc<ListMcpServerStatusResponse, "mcpServerStatus/list">(
        "mcpServerStatus/list",
        { limit: 100 },
      ),
      this.rpc<ModelListResponse, "model/list">("model/list", { limit: 100 }),
      this.rpc<ThreadListResponse, "thread/list">("thread/list", {
        cwd: this.cwd,
        currentAccountOnly: true,
        limit: 50,
      }),
    ]);
    if (mcp.status === "fulfilled") {
      for (const server of mcp.value.data) {
        if (configured.get(server.name)?.status === "disabled") continue;
        configured.set(server.name, {
          name: server.name,
          status:
            server.runtimeStatus ??
            (server.toolsError ? "tool discovery failed" : "listed"),
          tools: Object.keys(server.tools),
        });
      }
    }
    return {
      agents: [...agents.values()].map(
        ({ name, description, model, effort, sandbox }) => ({
          sandbox,
          name: redact(name),
          description: redact(description),
          model,
          effort,
        }),
      ),
      skills:
        skills.status === "fulfilled"
          ? skills.value.data.flatMap((entry) =>
              entry.skills.map(({ name, description, enabled }) => ({
                name,
                description: redact(description),
                enabled,
              })),
            )
          : [],
      servers: [...configured.values()],
      models:
        models.status === "fulfilled"
          ? models.value.data
              .filter((model) => !model.hidden)
              .map((model) => ({
                name: model.model,
                efforts: model.supportedReasoningEfforts.map(
                  (e) => e.reasoningEffort,
                ),
              }))
          : [],
      history:
        threads.status === "fulfilled"
          ? threads.value.data
              .filter((thread) => thread.cwd === this.cwd)
              .map((thread) => ({
                id: thread.id,
                title: redact(thread.name ?? thread.preview),
              }))
          : [],
    };
  }

  async start(
    options: {
      model?: string;
      effort?: string;
      role?: string;
      resume?: string;
      readOnly?: boolean;
      access?: Access;
    } = {},
  ) {
    const roles = await definitions([codexHome()]);
    const role = options.role ? roles.get(options.role) : undefined;
    // Only the main thread inherits coordination guidance. Model, effort and
    // sandbox remain the user's session settings, even on resume.
    const developerInstructions = options.role
      ? options.resume
        ? undefined
        : role?.instructions
      : [managerInstructions, roles.get("master-orchestrator")?.instructions]
          .filter(Boolean)
          .join("\n\n");
    if (options.role && !role && !options.resume)
      throw new Error("The selected agent definition is no longer installed.");
    const effort = options.effort ?? role?.effort;
    const access = options.access;
    const readOnly =
      options.readOnly || (access ?? role?.sandbox) === "read-only";
    const overrides = {
      developerInstructions,
      cwd: this.cwd,
      model: options.model ?? role?.model,
      config: effort ? { model_reasoning_effort: effort } : undefined,
      // Full access is requested per turn, never during thread creation.
      sandbox: readOnly
        ? ("read-only" as const)
        : access
          ? ("workspace-write" as const)
          : role?.sandbox,
    };
    if (options.resume) {
      const { thread } = await this.rpc<ThreadReadResponse, "thread/read">(
        "thread/read",
        { threadId: options.resume },
      );
      const threadCwd = await realpath(thread.cwd).catch(() => null);
      const projectCwd = await realpath(this.cwd);
      if (threadCwd !== projectCwd)
        throw new Error(
          "This conversation belongs to another project directory.",
        );
      if (thread.status?.type === "active")
        throw new Error(
          "Thread is active in another session. Wait for it to finish before resuming.",
        );
      if (sourceParent(thread))
        throw new Error(
          "Native subagent conversations are read-only. Relay instructions via the parent.",
        );
      const resumed = {
        readOnly,
        access,
        active: undefined as string | undefined,
      };
      this.managed.set(options.resume, resumed);
      const result = await this.rpc<ThreadResumeResponse, "thread/resume">(
        "thread/resume",
        {
          ...overrides,
          threadId: options.resume,
          excludeTurns: true,
        },
      ).catch((error) => {
        this.managed.delete(options.resume!);
        throw error;
      });
      if (result.thread.status.type === "active") {
        this.managed.delete(result.thread.id);
        throw Error("Cannot attach while an external turn is active.");
      }
      this.managed.set(result.thread.id, {
        ...resumed,
        defaults: {
          sandbox: result.sandbox,
          approvalPolicy: result.approvalPolicy,
        },
      });
      this.publish({
        id: result.thread.id,
        type: "status",
        status: runtimeStatus(result.thread.status.type),
        model: result.model,
        effort: result.reasoningEffort ?? undefined,
      });
      setImmediate(() => void this.hydrate(result.thread.id, true));
      return result.thread.id;
    }
    const result = await this.rpc<ThreadStartResponse, "thread/start">(
      "thread/start",
      overrides,
    );
    this.managed.set(result.thread.id, {
      readOnly,
      access,
      defaults: {
        sandbox: result.sandbox,
        approvalPolicy: result.approvalPolicy,
      },
    });
    setImmediate(() =>
      this.publish({
        id: result.thread.id,
        type: "status",
        model: result.model,
        effort: result.reasoningEffort ?? undefined,
      }),
    );
    return result.thread.id;
  }

  async send(
    id: string,
    text: string,
    effort?: string,
    model?: string,
    images: string[] = [],
    fullAccess = false,
  ) {
    const state = this.managed.get(id);
    if (!state)
      throw new Error(
        "This conversation is read-only. Use the parent relay for native subagents.",
      );
    if (state.disconnected)
      throw new Error(
        "Resume the conversation before submitting another prompt.",
      );
    if (state.submitting)
      throw new Error(
        "Codex is already accepting an instruction for this conversation.",
      );
    state.submitting = true;
    const input: UserInput[] = [
      { type: "text", text, text_elements: [] },
      ...images.map((path): UserInput => ({ type: "localImage", path })),
    ];
    try {
      if (state.active) {
        await this.rpc("turn/steer", {
          threadId: id,
          expectedTurnId: state.active,
          input,
        });
      } else {
        // Turn overrides persist on the thread. Restore the original server
        // settings explicitly when leaving full access, even on a reused thread.
        const full = usesFullAccess(state, fullAccess);
        if (
          (full || state.fullAccess) &&
          (!state.defaults?.sandbox || !state.defaults.approvalPolicy)
        )
          throw Error(
            "Codex did not report its default permissions. Reconnect before changing access.",
          );
        const restore = state.fullAccess ? state.defaults : undefined;
        state.fullAccess = full || state.fullAccess;
        await this.rpc<TurnStartResponse, "turn/start">("turn/start", {
          sandboxPolicy: full ? { type: "dangerFullAccess" } : restore?.sandbox,
          approvalPolicy: full ? "never" : restore?.approvalPolicy,
          threadId: id,
          input,
          model,
          effort,
        });
        state.fullAccess = full;
      }
    } finally {
      state.submitting = false;
    }
  }

  async interrupt(id: string) {
    const state = this.managed.get(id);
    if (!state)
      throw new Error(
        "Ask the parent conversation to interrupt this native subagent.",
      );
    if (!state.active) throw new Error("This conversation has no active turn.");
    await this.rpc("turn/interrupt", { threadId: id, turnId: state.active });
  }

  private native(id: string, parent: string, patch: Partial<Person>) {
    if (this.managed.has(id) || id === parent || !this.known(parent)) return;
    const previous = this.children.get(id);
    const child: Person = {
      id,
      parent,
      kind: "native",
      role: "Native subagent",
      name: id.slice(0, 8),
      status: "task assigned",
      task: "",
      ...previous,
      ...patch,
    };
    this.children.set(id, child);
    this.publish({
      id,
      type: previous ? "status" : "child",
      child,
      status: child.status,
    });
  }

  private known(id: string) {
    return this.managed.has(id) || this.children.has(id);
  }

  private once(id: string, key: string) {
    const seen = this.itemState.get(id) ?? new Set<string>();
    if (seen.has(key)) return false;
    seen.add(key);
    if (seen.size > 2000) seen.delete(seen.values().next().value!);
    this.itemState.set(id, seen);
    return true;
  }

  private async hydrate(id: string, history: boolean) {
    if (this.closed || !this.proc || !this.known(id)) return;
    try {
      const page = await this.rpc<ThreadItemsListResponse, "thread/items/list">(
        "thread/items/list",
        {
          threadId: id,
          limit: history ? 60 : 24,
          sortDirection: "desc",
        },
      );
      for (const { item, turnId, completedAtMs } of page.data.reverse()) {
        if (completedAtMs === null) continue;
        if (
          item.type === "collabAgentToolCall" ||
          item.type === "subAgentActivity"
        ) {
          if (!history) this.item(id, turnId, item, true);
          continue;
        }
        if (item.type === "userMessage" && !history) {
          const known = this.children.get(id);
          if (known && !known.task && known.parent)
            this.native(id, known.parent, { task: summarize(item) ?? "" });
        }
        const summary = summarize(item);
        if (!summary) continue;
        if (!this.once(id, item.id + ":end")) continue;
        this.publish({
          id,
          type: history
            ? "history"
            : item.type === "agentMessage"
              ? "message"
              : "history",
          text: item.type === "userMessage" ? "You: " + summary : summary,
          item: item.id,
          turn: turnId,
        });
      }
    } catch {
      if (history && this.known(id) && !this.closed) {
        this.publish({
          id,
          type: "notice",
          text: "Saved conversation history could not be loaded from Codex.",
        });
      }
    }
  }

  private reconcileChild(id: string, remaining = 15) {
    if (this.closed || !this.proc || this.snapshots.has(id) || remaining === 0)
      return;
    const timer = setTimeout(
      async () => {
        this.snapshots.delete(id);
        const child = this.children.get(id);
        if (!child || !this.proc) return;
        try {
          const { thread } = await this.rpc<ThreadReadResponse, "thread/read">(
            "thread/read",
            { threadId: id },
          );
          this.native(id, child.parent!, {
            name: thread.agentNickname ?? child.name,
            role: thread.agentRole ?? child.role,
            model: thread.model ?? child.model,
            effort: thread.reasoningEffort ?? child.effort,
          });
          await this.hydrate(id, false);
        } catch {
          // A child can be announced before its history becomes readable.
        }
        if (
          !["completed", "interrupted", "error", "offline"].includes(
            this.children.get(id)?.status ?? "",
          )
        ) {
          this.reconcileChild(id, remaining - 1);
        }
      },
      remaining === 15 || remaining === 1 ? 250 : 3500,
    );
    timer.unref();
    this.snapshots.set(id, timer);
  }

  private item(id: string, turn: string, item: ThreadItem, done: boolean) {
    const key = item.id + (done ? ":end" : ":start");
    if (item.type !== "collabAgentToolCall" && !this.once(id, key)) return;
    const base = { id, turn, item: item.id };
    const publish = (type: string, text?: string, status?: string) =>
      this.publish({ ...base, type, text, status });
    switch (item.type) {
      case "agentMessage":
        if (done) publish("message", item.text);
        break;
      case "commandExecution": {
        const testing =
          /(?:^|\s)(?:pytest|vitest|cargo test|npm test|npm run test|phpunit|artisan test|go test)(?:\s|$)/.test(
            item.command,
          );
        if (!done)
          publish(
            "command",
            item.command,
            testing
              ? "testing"
              : /\b(cat|head|tail|rg|less|sed -n)\b/.test(item.command)
                ? "reading files"
                : "executing commands",
          );
        else {
          if (item.aggregatedOutput)
            this.publish({
              ...base,
              type: "output",
              text: item.aggregatedOutput,
              aggregated: true,
            });
          this.publish({
            ...base,
            type: testing ? "test" : "tool",
            exitCode: item.exitCode ?? undefined,
            text:
              item.command +
              " · " +
              item.status +
              (item.exitCode === null ? "" : " · exit " + item.exitCode),
            status: "thinking",
          });
        }
        break;
      }
      case "fileChange":
        if (!done) {
          const patchKey = id + ":" + item.id;
          this.patches.set(patchKey, item.changes);
          if (this.patches.size > 256)
            this.patches.delete(this.patches.keys().next().value!);
          publish("tool", "Applying patch", "coding");
        } else {
          this.patches.delete(id + ":" + item.id);
          const text = item.changes.map((change) => change.path).join("\n");
          publish(
            item.status === "completed" ? "file" : "tool",
            text,
            "thinking",
          );
        }
        break;
      case "plan":
        publish(
          done ? "plan" : "status",
          done ? item.text : undefined,
          "planning",
        );
        break;
      case "reasoning":
        if (!done) publish("status", undefined, "thinking");
        break;
      case "mcpToolCall":
        publish(
          "tool",
          item.server +
            " / " +
            item.tool +
            (item.error?.message ? " · " + item.error.message : ""),
          done ? "thinking" : "researching",
        );
        break;
      case "dynamicToolCall":
        publish("tool", item.tool, done ? "thinking" : "executing commands");
        break;
      case "webSearch":
        publish("tool", "Web search", done ? "thinking" : "researching");
        break;
      case "enteredReviewMode":
        publish("tool", item.review, "reviewing");
        break;
      case "exitedReviewMode":
        publish("message", item.review, "thinking");
        break;
      case "collabAgentToolCall":
        if (this.once(id, key)) {
          const waiting = item.tool === "wait";
          const participants = item.receiverThreadIds.length
            ? item.receiverThreadIds
            : [...this.children.values()]
                .filter(
                  (c) =>
                    c.parent === id &&
                    !["completed", "interrupted", "error", "offline"].includes(
                      c.status,
                    ),
                )
                .map((c) => c.id);
          this.publish({
            ...base,
            type: "collaboration",
            text: [
              item.tool + (done ? " finished" : " started"),
              participants.join(", "),
              item.prompt,
            ]
              .filter(Boolean)
              .join(" · "),
            participants,
            meeting: waiting ? !done : undefined,
            status: waiting && !done ? "waiting for another agent" : "thinking",
          });
        }
        for (const childId of item.receiverThreadIds) {
          const state = item.agentsStates?.[childId];
          const previous = this.children.get(childId);
          if (!previous && item.tool !== "spawnAgent") continue;
          this.native(childId, previous?.parent ?? id, {
            status: state
              ? runtimeStatus(state.status)
              : (previous?.status ?? "task assigned"),
            task:
              item.tool === "spawnAgent" || item.tool === "followupTask"
                ? (item.prompt ?? previous?.task ?? "")
                : (previous?.task ?? ""),
            model: item.model ?? previous?.model,
            effort: item.reasoningEffort ?? previous?.effort,
          });
          if (
            state?.message &&
            this.once(childId, item.id + ":result:" + state.status)
          ) {
            this.publish({
              id: childId,
              type: state.status === "errored" ? "error" : "message",
              text: state.message,
              turn,
            });
          }
          this.reconcileChild(childId);
        }
        break;
      case "subAgentActivity": {
        const status =
          item.kind === "started" || item.kind === "interacted"
            ? "thinking"
            : item.kind;
        // Activity can point back to the managed parent, not just a child.
        if (this.managed.has(item.agentThreadId) || item.agentThreadId === id)
          break;
        const previous = this.children.get(item.agentThreadId);
        this.native(item.agentThreadId, id, {
          status,
          name: previous?.name ?? item.agentPath,
          model: item.model ?? previous?.model,
          effort: item.reasoningEffort ?? previous?.effort,
        });
        this.reconcileChild(item.agentThreadId);
        break;
      }
      default:
        break;
    }
  }

  private notification(notification: ServerNotification) {
    const { params } = notification;
    if (notification.method === "thread/started") {
      const thread = notification.params.thread;
      const parent = sourceParent(thread);
      if (parent)
        this.native(thread.id, parent, {
          name: thread.agentNickname ?? thread.id.slice(0, 8),
          role: thread.agentRole ?? "Native subagent",
          model: thread.model ?? undefined,
          effort: thread.reasoningEffort ?? undefined,
          started: thread.createdAt * 1000,
        });
      return;
    }
    if (
      !params ||
      !("threadId" in params) ||
      typeof params.threadId !== "string"
    )
      return;
    const id = params.threadId;
    if (!this.known(id)) return;
    const state = this.managed.get(id);
    switch (notification.method) {
      case "thread/status/changed": {
        const { status } = notification.params;
        if (status.type === "active") {
          if (status.activeFlags.includes("waitingOnApproval")) {
            this.publish({
              id,
              type: "status",
              status: "waiting for approval",
            });
          } else if (status.activeFlags.includes("waitingOnUserInput")) {
            this.publish({ id, type: "status", status: "blocked" });
          }
        } else if (
          status.type === "systemError" ||
          status.type === "notLoaded"
        ) {
          this.publish({
            id,
            type: "status",
            status: runtimeStatus(status.type),
          });
        }
        break;
      }
      case "turn/started": {
        const { turn } = notification.params;
        if (state) state.active = turn.id;
        this.publish({
          id,
          type: "started",
          turn: turn.id,
          status: "thinking",
        });
        break;
      }
      case "turn/completed": {
        const { turn } = notification.params;
        if (state?.active === turn.id) state.active = undefined;
        if (!this.once(id, turn.id + ":turnEnd")) break;
        for (const request of this.approvals.values()) {
          if (
            request.params.threadId === id &&
            request.params.turnId === turn.id
          ) {
            this.resolveApproval(request.id, id);
          }
        }
        const status = runtimeStatus(turn.status);
        this.publish({
          id,
          type: status,
          status,
          turn: turn.id,
          text: turn.error?.message,
        });
        if (!state) this.reconcileChild(id, 1);
        break;
      }
      case "item/started":
      case "item/completed":
        this.item(
          id,
          notification.params.turnId,
          notification.params.item,
          notification.method === "item/completed",
        );
        break;
      case "item/agentMessage/delta":
      case "item/commandExecution/outputDelta":
      case "item/fileChange/outputDelta": {
        const { itemId, turnId, delta } = notification.params;
        this.publish({
          id,
          type:
            notification.method === "item/agentMessage/delta"
              ? "delta"
              : "output",
          text: delta,
          item: itemId,
          turn: turnId,
        });
        break;
      }
      case "item/fileChange/patchUpdated": {
        const { itemId, changes } = notification.params;
        const key = id + ":" + itemId;
        this.patches.set(key, changes);
        if (this.patches.size > 256)
          this.patches.delete(this.patches.keys().next().value!);
        break;
      }
      case "turn/diff/updated":
        this.publish({
          id,
          type: "diff",
          text: notification.params.diff,
          turn: notification.params.turnId,
        });
        break;
      case "thread/settings/updated": {
        const { model, effort } = notification.params.threadSettings;
        this.publish({
          id,
          type: "settings",
          model,
          effort: effort ?? undefined,
        });
        break;
      }
      case "model/rerouted":
        this.publish({
          id,
          type: "settings",
          model: notification.params.toModel,
          turn: notification.params.turnId,
        });
        break;
      case "thread/tokenUsage/updated":
        this.publish({
          id,
          type: "usage",
          tokens: notification.params.tokenUsage.total.totalTokens,
          turn: notification.params.turnId,
        });
        break;
      case "serverRequest/resolved":
        this.resolveApproval(notification.params.requestId, id);
        break;
      case "error": {
        const { error, willRetry, turnId } = notification.params;
        this.publish({
          id,
          type: willRetry ? "notice" : "error",
          text: error.message,
          status: willRetry ? undefined : "blocked",
          turn: turnId,
        });
        break;
      }
      default:
        break;
    }
  }

  private respond(id: RequestId, result: object) {
    if (!this.proc)
      return Promise.reject(
        new Error("The Codex connection closed before the response was sent."),
      );
    return this.write(this.proc, { id, result });
  }

  private refuse(id: RequestId) {
    if (!this.proc) return;
    void this.write(this.proc, {
      id,
      error: {
        code: -32601,
        message: "This server request is unavailable in Agentopia.",
      },
    }).catch(() => {});
  }

  private readOnly(id: string): boolean {
    const visited = new Set<string>();
    while (!visited.has(id)) {
      visited.add(id);
      const root = this.managed.get(id);
      if (root) return !!root.readOnly;
      const parent = this.children.get(id)?.parent;
      if (!parent) break;
      id = parent;
    }
    return true;
  }

  autoAccept = false;

  private projectFile(path: string) {
    if (!path || typeof path !== "string") return false;
    const rel = relative(this.cwd, resolve(this.cwd, path));
    if (
      !rel ||
      isAbsolute(rel) ||
      rel.split("/").some((part) => part === ".." || part === ".git") ||
      path.split("/").includes("..")
    )
      return false;
    try {
      if (realpathSync(this.cwd) !== this.cwd) return false;
      let dir = this.cwd;
      for (const part of rel.split("/")) {
        dir = join(dir, part);
        const stat = lstatSync(dir, { throwIfNoEntry: false });
        if (!stat) break;
        if (
          stat.isSymbolicLink() ||
          (!stat.isDirectory() && (!stat.isFile() || stat.nlink > 1))
        )
          return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private operation(request: ApprovalRequest) {
    switch (request.method) {
      case "item/commandExecution/requestApproval": {
        const { command, cwd, kind, networkApprovalContext, environmentId } =
          request.params;
        if (!command && !networkApprovalContext) return undefined;
        return [
          JSON.stringify(
            { kind, cwd, networkApprovalContext, environmentId },
            null,
            2,
          ),
          command,
        ]
          .filter(Boolean)
          .join("\n");
      }
      case "item/fileChange/requestApproval": {
        const patches = this.patches.get(
          request.params.threadId + ":" + request.params.itemId,
        );
        if (!patches?.length || request.params.grantRoot) return undefined;
        return patches
          .map(
            (p) =>
              JSON.stringify({ path: p.path, kind: p.kind }) + "\n" + p.diff,
          )
          .join("\n\n");
      }
      case "item/permissions/requestApproval":
        return JSON.stringify(request.params.permissions, null, 2);
      default:
        return undefined;
    }
  }

  private serverRequest(request: ServerRequest) {
    if (request.method === "mcpServer/elicitation/request") {
      void this.respond(request.id, {
        action: "decline",
        content: null,
        _meta: null,
      }).catch(() => {});
      const id = request.params.threadId;
      if (this.known(id))
        this.publish({
          id,
          type: "notice",
          text: "MCP elicitation is unsupported in Agentopia.",
        });
      return;
    }
    if (
      request.method !== "item/commandExecution/requestApproval" &&
      request.method !== "item/fileChange/requestApproval" &&
      request.method !== "item/permissions/requestApproval" &&
      request.method !== "item/tool/requestUserInput"
    ) {
      this.refuse(request.id);
      return;
    }
    const { threadId, turnId } = request.params;
    if (!this.known(threadId) || this.approvals.size >= 64) {
      this.refuse(request.id);
      return;
    }
    if (
      request.method === "item/tool/requestUserInput" &&
      request.params.questions.some((question) => question.isSecret)
    ) {
      this.refuse(request.id);
      this.publish({
        id: threadId,
        type: "notice",
        text: "Secret user input requires a Codex client with secure input.",
      });
      return;
    }
    if (
      [...this.approvals.values()].some((pending) => pending.id === request.id)
    )
      return;
    const key = randomUUID();
    const operation = this.operation(request);
    const details = operation
      ? redact(operation).slice(0, 64 * 1024)
      : undefined;
    const reason =
      "reason" in request.params && request.params.reason
        ? redact(request.params.reason)
        : "";
    const action =
      request.method === "item/tool/requestUserInput"
        ? "Codex is requesting user input."
        : details
          ? [reason, details].filter(Boolean).join("\n\n")
          : [
              reason,
              "The precise operation is unavailable. You can decline this request.",
            ]
              .filter(Boolean)
              .join("\n");
    this.approvals.set(key, request);
    if (operation && operation === details)
      this.displayedOperations.set(key, operation);
    const files =
      request.method === "item/fileChange/requestApproval"
        ? this.displayedOperations.has(key)
          ? this.patches.get(threadId + ":" + request.params.itemId)
          : []
        : undefined;
    const canAccept = !!files?.length && !this.readOnly(threadId);
    this.publish({
      id: threadId,
      type: "approval",
      turn: turnId,
      status: "waiting for approval",
      approval: {
        key,
        action,
        files,
        canAccept,
        questions:
          request.method === "item/tool/requestUserInput"
            ? request.params.questions.map((q) => ({
                id: q.id,
                question: q.question,
                options: q.options?.map((o) => redact(o.label)),
              }))
            : undefined,
      },
    });
    if (
      this.autoAccept &&
      canAccept &&
      files?.every(
        (file) =>
          this.projectFile(file.path) &&
          (file.kind.type !== "update" ||
            file.kind.move_path === null ||
            this.projectFile(file.kind.move_path)),
      )
    ) {
      void this.answer(key, true).catch(() =>
        this.publish({
          id: threadId,
          type: "notice",
          text: "Automatic file approval failed. Check pending requests.",
        }),
      );
    }
  }

  private resolveApproval(requestId: RequestId, threadId: string) {
    const key = [...this.approvals.entries()].find(
      ([, request]) => request.id === requestId,
    )?.[0];
    if (!key) return;
    this.approvals.delete(key);
    this.displayedOperations.delete(key);
    const stillWaiting = [...this.approvals.values()].some(
      (request) => request.params.threadId === threadId,
    );
    this.publish({
      id: threadId,
      type: "resolved",
      item: key,
      status: stillWaiting ? "waiting for approval" : "thinking",
    });
  }

  async answer(
    key: string,
    accept: boolean,
    answers: Record<string, string> = {},
  ) {
    const request = this.approvals.get(key);
    if (!request) throw new Error("This Codex request has already closed.");
    if (this.answering.has(key))
      throw new Error("A response is already being sent.");
    if (accept && request.method !== "item/tool/requestUserInput") {
      if (this.readOnly(request.params.threadId)) {
        throw new Error(
          "This worker is read-only. Decline requests for permission to leave its sandbox.",
        );
      }
      const operation = this.operation(request);
      if (!operation || operation !== this.displayedOperations.get(key)) {
        throw new Error(
          "The complete operation cannot be displayed safely. Decline this request.",
        );
      }
    }
    this.answering.add(key);
    try {
      if (request.method === "item/tool/requestUserInput") {
        const fields: Record<string, { answers: string[] }> =
          Object.create(null);
        if (accept)
          for (const question of request.params.questions) {
            const value = Object.hasOwn(answers, question.id)
              ? answers[question.id]
              : undefined;
            if (!value?.trim())
              throw new Error("Answer every question or decline the request.");
            fields[question.id] = { answers: [value] };
          }
        await this.respond(request.id, { answers: fields });
      } else if (request.method === "item/permissions/requestApproval") {
        const { network, fileSystem } = request.params.permissions;
        const permissions = accept
          ? {
              network: network ?? undefined,
              fileSystem: fileSystem ?? undefined,
            }
          : {};
        await this.respond(request.id, { permissions, scope: "turn" });
      } else {
        await this.respond(request.id, {
          decision: accept ? "accept" : "decline",
        });
      }
      this.resolveApproval(request.id, request.params.threadId);
    } finally {
      this.answering.delete(key);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.proc) this.disconnect(this.proc, "Codex connection closed.");
  }
}
