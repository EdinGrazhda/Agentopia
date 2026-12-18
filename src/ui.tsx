import CodeReview from "./CodeReview";
import Pipeline from "./Pipeline";
import { LiveChanges, Preview } from "./LivePanels";
import Cli from "./Cli";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import {
  Building2,
  Users,
  Layers,
  Workflow,
  History,
  Plug,
  Zap,
  Settings,
  FolderOpen,
  Plus,
  Minus,
  GitBranch,
  GitCompare,
  Pause,
  Play,
  Maximize,
  ShieldCheck,
  ArrowUp,
  Square,
  Activity,
  RefreshCw,
  Globe,
  Terminal,
  ChevronRight,
  X,
  FolderPlus,
  PanelLeft,
  PanelRight,
  Check,
} from "lucide-react";
import Office, { Portrait } from "./Office";
import type { Snapshot, Member } from "./core";
import type { Definition } from "./types";
import {
  running,
  categories,
  accessModes,
  usesFullAccess,
  type Access,
} from "./core";
import type { Action } from "./rpc";
import "./style.css";
const pages = {
  Office: Building2,
  Agents: Users,
  Tasks: Layers,
  Workflows: Workflow,
  History,
  "Code Review": GitCompare,
  Approvals: ShieldCheck,
  "MCP servers": Plug,
  Skills: Zap,
  Overview: Globe,
  Settings,
};
type Page = keyof typeof pages;
const useApp = create<{ snap?: Snapshot; error: string }>(() => ({
  error: "",
}));
const set = (snap: Snapshot) => useApp.setState({ snap });
window.office.watch(set);
window.office.call({ op: "init" }).then((x) => set(x as Snapshot));
const base = (x: string) => x.split("/").pop() || x;
const active = (p: Member) =>
  ![
    "error",
    "completed",
    "interrupted",
    "offline",
    "available",
    "idle",
  ].includes(p.status);
function App() {
  const { snap, error } = useApp();
  const s = snap?.state;
  const [name, N] = useState("");
  const act = async (a: Action) => {
    try {
      useApp.setState({ error: "" });
      return await window.office.call({ ...a, cwd: s?.cwd });
    } catch (e) {
      useApp.setState({ error: String(e).replace(/^.*Error: /, "") });
      return false;
    }
  };
  return (
    <>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button onClick={() => useApp.setState({ error: "" })}>
            <X />
          </button>
        </div>
      )}
      {snap && s ? (
        <Workspace key={s.cwd} {...{ snap, act }} />
      ) : (
        <main>
          <Building2 size={48} />
          <h1>Agentopia</h1>
          <p>Choose a project to connect your Codex office.</p>
          <button className="primary" onClick={() => act({ op: "open" })}>
            <FolderOpen />
            Open project
          </button>
          <section>
            <input
              placeholder="New folder name"
              value={name}
              onChange={(e) => N(e.target.value)}
            />
            <button onClick={() => act({ op: "new", name })}>
              Create project
            </button>
          </section>
        </main>
      )}
    </>
  );
}
const accessNames = {
  "read-only": "Read-only",
  "workspace-write": "Workspace edit",
  full: "Full access",
};
const accessDescriptions: Record<Access, string> = {
  "read-only": "Can read files and suggest edits. It cannot change files.",
  "workspace-write":
    "Can edit project files and run commands. Network access and edits outside the project may need approval.",
  full: "Can run commands, access the network and edit files outside this project without routine approval.",
};
const accessDescriptionId = (role: Definition) =>
  "access-" + encodeURIComponent(role.name);
function AccessPicker({
  role,
  value,
  onChange,
}: {
  role: Definition;
  value: Access;
  onChange: (mode: Access) => void;
}) {
  return (
    <select
      aria-label={`Permissions for ${role.name}`}
      aria-describedby={accessDescriptionId(role)}
      value={value}
      onChange={(e) => onChange(e.target.value as Access)}
    >
      {accessModes.map((mode) => (
        <option key={mode} value={mode}>
          {accessNames[mode]}
          {mode === (role.sandbox ?? "read-only") ? " (default)" : ""}
        </option>
      ))}
    </select>
  );
}

function AccessDescription({
  role,
  value,
}: {
  role: Definition;
  value: Access;
}) {
  return (
    <p
      id={accessDescriptionId(role)}
      className={value === "full" ? "warn" : "access-description"}
      role="status"
    >
      {accessDescriptions[value]}
    </p>
  );
}

function AgentRow({
  role,
  add,
  assign,
}: {
  role: Definition;
  add: (access: Access) => void;
  assign: (access: Access) => void;
}) {
  const [access, setAccess] = useState<Access>(role.sandbox ?? "read-only");
  return (
    <div className="row">
      <section>
        <b>{role.name}</b>
        <small>
          {role.model} {role.effort}
        </small>
        <i />
        <AccessPicker role={role} value={access} onChange={setAccess} />
        <button onClick={() => add(access)}>Add agent</button>
        <button onClick={() => assign(access)}>
          Assign <ChevronRight />
        </button>
      </section>
      <AccessDescription role={role} value={access} />
      {role.description}
    </div>
  );
}

function Workspace({
  snap,
  act,
}: {
  snap: Snapshot;
  act: (a: Action) => Promise<unknown>;
}) {
  const { catalog: c, git, info } = snap,
    s = snap.state!;
  const [page, P] = useState<Page>("Office"),
    [id, I] = useState("main"),
    [tab, T] = useState("Conversation"),
    [zoom, Z] = useState(1),
    [left, L] = useState(true),
    [h, H] = useState(235),
    [w, W] = useState(250);
  const [preview, setPreview] = useState<"closed" | "split" | "full">("closed");
  const [drawer, setDrawer] = useState<"nav" | "inspector" | null>(null);
  const [split, setSplit] = useState(45);
  const [dockHeight, setDockHeight] = useState<number>();
  const docked = preview !== "closed";
  const expanded = preview === "full";
  useEffect(() => {
    if (snap.server) setPreview((mode) => (mode === "closed" ? "split" : mode));
  }, [snap.server?.id]);
  function showPreview(mode: typeof preview) {
    setDrawer(null);
    setPreview(mode);
  }
  function resizeSplit(value: number) {
    setSplit(Math.max(30, Math.min(65, value)));
  }
  const [category, C] = useState<(typeof categories)[number]>("Implementation");
  const [text, F] = useState(""),
    [role, R] = useState(""),
    [model, M] = useState(""),
    [effort, E] = useState(""),
    [deps, D] = useState<string[]>([]),
    [workflowAccess, setWorkflowAccess] = useState<Access>(),
    [review, V] = useState(false),
    [filter, Q] = useState(""),
    [name, N] = useState(""),
    [answers, B] = useState<Record<string, string>>({}),
    [who, U] = useState(""),
    [job, J] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [mention, setMention] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [, tick] = useState(0);
  const p = s.people.find((a) => a.id === id) || s.people[0];
  const inspector = useRef<HTMLElement>(null);
  const select = (id: string) => {
    if (docked) setDrawer("inspector");
    inspector.current?.scrollTo(0, 0);
    I(id);
    P("Office");
    T("Conversation");
    R("");
    setWorkflowAccess(undefined);
    D([]);
    M("");
    E("");
    F("");
    setImages([]);
    setMention(null);
  };
  const log = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const list = s.events.filter((e) => e.id === p.id);
  const owner = (id?: string) => s.people.find((a) => a.id === id)?.name;
  const [breaks, breakFor] = useState<string[]>([]);
  const n = s.people.filter(active).length;
  useEffect(() => {
    breakFor((old) =>
      old.some((id) => s.people.some((p) => p.id === id && active(p)))
        ? old.filter((id) => !s.people.some((p) => p.id === id && active(p)))
        : old,
    );
  }, [s.people]);
  const items =
    tab === "Activity"
      ? s.events.filter(
          (e) =>
            (!who || who === e.id) &&
            (!job || job === e.job) &&
            (!filter ||
              (e.type + " " + e.text)
                .toLowerCase()
                .includes(filter.toLowerCase())),
        )
      : list.filter((e) =>
          tab === "Files"
            ? ["file", "diff"].includes(e.type)
            : tab === "Tests"
              ? e.type === "test" ||
                (e.type === "output" &&
                  list.some(
                    (r) =>
                      r.item === e.item &&
                      (r.type === "test" || r.status === "testing"),
                  ))
              : tab === "Commands"
                ? ["command", "output", "tool", "test"].includes(e.type)
                : !!e.text && !["diff", "file", "output"].includes(e.type),
        );
  const submit = async (backlog = false) => {
    if (!text.trim() && !images.length) return;
    const result = await act({
      op: "send",
      queue: page === "Workflows",
      text,
      images,
      id: page === "Workflows" ? "main" : p.id,
      role: page === "Workflows" ? role : "",
      model: page === "Settings" ? "" : model,
      effort: page === "Settings" ? "" : effort,
      deps: page === "Workflows" ? deps : [],
      access: page === "Workflows" && role ? selectedAccess : undefined,
      review: page === "Workflows" && review,
      backlog,
    });
    if (result !== false) {
      F("");
      setImages([]);
      setMention(null);
      D([]);
      if (page === "Workflows") {
        setWorkflowAccess(undefined);
        P("Tasks");
      }
      T("Conversation");
    }
  };
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (log.current && tab !== "Git")
      log.current.scrollTop = log.current.scrollHeight;
  }, [items.length, items.at(-1)?.text, tab, id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        void act({ op: "fullscreen" });
      }
      if (e.ctrlKey && e.key === "o") {
        e.preventDefault();
        void act({ op: "open" });
      }
      if (e.ctrlKey && e.key === "j") {
        P("Office");
        input.current?.focus();
      }
      if (e.key === "Escape") {
        if (drawer) setDrawer(null);
        else if (expanded) showPreview("split");
        else P("Office");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [drawer, expanded]);
  function resize(axis: string) {
    return (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const el = e.currentTarget as HTMLElement;
      el.onpointermove = (m) => {
        if (m.buttons)
          axis === "x"
            ? W(
                Math.max(
                  210,
                  Math.min(innerWidth * 0.38, innerWidth - m.clientX),
                ),
              )
            : (docked ? setDockHeight : H)(
                Math.max(
                  150,
                  Math.min(innerHeight * 0.65, innerHeight - m.clientY),
                ),
              );
      };
      el.onpointerup = () => (el.onpointermove = null);
    };
  }
  const sessionRole = c?.agents.find((a) => a.name === p.role);
  const workflowRole = c?.agents.find((a) => a.name === role);
  const selectedAccess = workflowAccess ?? workflowRole?.sandbox ?? "read-only";
  const addWorker = async (name: string, access: Access, copyTask = false) => {
    const id = await act({ op: "add", id: name, access });
    if (typeof id !== "string") return;
    select(id);
    if (copyTask) {
      F(text || p.task);
      setImages(images);
    }
  };
  const roles = (
    <>
      <option value="">Codex · Main</option>
      {c?.agents.map((a) => (
        <option key={a.name}>{a.name}</option>
      ))}
    </>
  );
  const applyRoute = (key: string) => {
    const route = s.routes?.[key];
    M(route?.model || "");
    E(route?.effort || "");
  };
  const models = (
    <>
      <select
        aria-label="Model"
        value={model}
        onChange={(e) => {
          M(e.target.value);
          E("");
        }}
      >
        <option value="">Inherit model</option>
        {c?.models.map((m) => (
          <option key={m.name}>{m.name}</option>
        ))}
      </select>
      {model && (
        <select
          aria-label="Effort"
          value={effort}
          onChange={(e) => E(e.target.value)}
        >
          <option value="">Default effort</option>
          {c?.models
            .find((m) => m.name === model)
            ?.efforts.map((f) => (
              <option key={f}>{f}</option>
            ))}
        </select>
      )}
    </>
  );
  const refresh = () => act({ op: "refresh" });
  const nav = (Object.keys(pages) as Page[]).map((x) => {
    const Icon = pages[x];
    return (
      <button
        title={x}
        className={page === x ? "chosen" : ""}
        key={x}
        onClick={() => {
          P(x);
          if (docked) showPreview("split");
          Q("");
          if (x === "Settings") {
            M(s.routes?.[category]?.model || "");
            E(s.routes?.[category]?.effort || "");
          } else if (page === "Settings") {
            M("");
            E("");
          }
        }}
      >
        <Icon />
        {x}
        {x === "Code Review" && s.pending.some((p) => p.files) && (
          <b>{s.pending.filter((p) => p.files).length}</b>
        )}
        {x === "Approvals" && s.pending.length > 0 && <b>{s.pending.length}</b>}
      </button>
    );
  });
  useEffect(() => {
    if (!mention) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void act({ op: "files", query: mention.query }).then((result) => {
        if (!cancelled)
          setSuggestions(Array.isArray(result) ? (result as string[]) : []);
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mention?.query]);
  function chooseFile(path: string) {
    if (!mention) return;
    const inserted = `@${path} `;
    F(text.slice(0, mention.start) + inserted + text.slice(mention.end));
    const cursor = mention.start + inserted.length;
    setMention(null);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(cursor, cursor);
    });
  }
  const command = (
    <div className="prompt-wrap">
      {mention && suggestions.length > 0 && (
        <div
          className="file-suggestions"
          role="listbox"
          aria-label="Project files"
        >
          {suggestions.map((path) => (
            <button
              type="button"
              role="option"
              aria-selected="false"
              key={path}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => chooseFile(path)}
            >
              {path}
            </button>
          ))}
        </div>
      )}
      {images.length > 0 && (
        <div className="prompt-images">
          {images.map((image, index) => (
            <span key={index}>
              <img src={image} alt={`Pasted image ${index + 1}`} />
              <button
                type="button"
                aria-label={`Remove image ${index + 1}`}
                onClick={() =>
                  setImages((old) => old.filter((_, i) => i !== index))
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={input}
        aria-label="Prompt"
        value={text}
        onChange={(e) => {
          const value = e.target.value,
            cursor = e.target.selectionStart;
          F(value);
          const match = value.slice(0, cursor).match(/(?:^|\s)@([^\s@]*)$/);
          setMention(
            match
              ? {
                  start: cursor - match[1].length - 1,
                  end: cursor,
                  query: match[1],
                }
              : null,
          );
        }}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.items)
            .filter((item) => item.type.startsWith("image/"))
            .map((item) => item.getAsFile())
            .filter((file): file is File => !!file);
          if (!files.length) return;
          e.preventDefault();
          for (const file of files.slice(0, Math.max(0, 4 - images.length))) {
            if (
              file.size > 5 * 1024 * 1024 ||
              !["image/png", "image/jpeg", "image/webp"].includes(file.type)
            ) {
              useApp.setState({
                error: "Paste PNG, JPEG or WebP images up to 5 MB.",
              });
              continue;
            }
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string")
                setImages((old) =>
                  [...old, reader.result as string].slice(0, 4),
                );
            };
            reader.readAsDataURL(file);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && mention) {
            e.stopPropagation();
            setMention(null);
            return;
          }
          if (
            (e.key === "Tab" || e.key === "Enter") &&
            mention &&
            suggestions.length
          ) {
            e.preventDefault();
            chooseFile(suggestions[0]);
            return;
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder={
          page === "Workflows"
            ? "Describe the task…"
            : p.kind === "native"
              ? "Relay instructions through parent…"
              : "Message " + p.name + "…"
        }
      />
    </div>
  );
  useEffect(() => {
    if (!["Agents", "History", "Skills", "MCP servers"].includes(page)) return;
    void refresh();
  }, [page]);
  const match = (x: string) => x.toLowerCase().includes(filter.toLowerCase());
  const current = s.jobs.find((j) => j.owner === p.id && running(j));
  return (
    <div
      className={
        "shell" + (docked ? " docked" : "") + (expanded ? " preview-full" : "")
      }
      style={{
        gridTemplateColumns: docked
          ? expanded
            ? "0 0 minmax(0,1fr)"
            : "0 clamp(440px," + split + "vw,100vw - 410px) minmax(0,1fr)"
          : (left ? "184px" : "0px") + " minmax(0,1fr) " + w + "px",
        gridTemplateRows:
          "48px minmax(0,1fr) " +
          (docked
            ? dockHeight
              ? "min(" + dockHeight + "px,55vh)"
              : "clamp(220px,33vh,380px)"
            : h + "px"),
      }}
    >
      <header>
        <strong>
          <Building2 />
          Agentopia
        </strong>
        <button
          title="Toggle navigation"
          onClick={() =>
            docked ? setDrawer(drawer === "nav" ? null : "nav") : L(!left)
          }
        >
          <PanelLeft />
        </button>
        <b title={s.cwd}>{base(s.cwd)}</b>
        <small title={git.split("\n")[0]}>
          <GitBranch />
          {git.split("\n")[0].replace(/^## /, "").split("...")[0].slice(0, 24)}
        </small>
        <i />
        <span className="green">● {n} working</span>
        <small>
          {
            s.people.filter(
              (a) =>
                !active(a) &&
                !["offline", "error", "interrupted"].includes(a.status),
            ).length
          }{" "}
          idle
        </small>
        <button
          className={s.pending.length ? "warn" : ""}
          onClick={() => {
            if (docked) showPreview("split");
            P("Approvals");
          }}
          title="Approvals"
        >
          <ShieldCheck />
          {s.pending.length}
        </button>
        <button
          title="Pause or resume scheduling"
          onClick={() => act({ op: "pause" })}
        >
          {s.paused ? <Play /> : <Pause />}
          {s.paused
            ? "Paused"
            : snap.cli
              ? "CLI active"
              : s.jobs.some(running)
                ? "Running"
                : "Ready"}
        </button>
        {docked && (
          <button
            title="Toggle inspector"
            aria-pressed={drawer === "inspector"}
            onClick={() =>
              setDrawer(drawer === "inspector" ? null : "inspector")
            }
          >
            <PanelRight />
          </button>
        )}
        <button
          title="Settings"
          onClick={() => {
            if (docked) showPreview("split");
            P("Settings");
          }}
        >
          <Settings />
        </button>
        <button
          title="Fullscreen (F11)"
          onClick={() => act({ op: "fullscreen" })}
        >
          <Maximize />
        </button>
      </header>
      {docked && drawer && (
        <div className="drawer-shade" onClick={() => setDrawer(null)} />
      )}
      {(docked ? drawer === "nav" : left) && (
        <nav>
          <button onClick={() => act({ op: "open" })}>
            <FolderOpen />
            Open project
          </button>
          <label>Workspace</label>
          {nav}
          <label>Recent projects</label>
          {snap.recent.map((path) => (
            <button
              key={path}
              title={path}
              onClick={() => act({ op: "switch", id: path })}
            >
              <GitBranch />
              {base(path)}
            </button>
          ))}
          <div className="spacer" />
          <small>{info || "Codex App Server"}</small>
        </nav>
      )}
      <div className="center">
        <div
          style={{ display: page === "Office" ? "block" : "none" }}
          className="map"
        >
          <Office
            people={
              breaks.length
                ? s.people.map((person) =>
                    breaks.includes(person.id) && !active(person)
                      ? { ...person, coffee: true }
                      : person,
                  )
                : s.people
            }
            selected={p.id}
            onSelect={select}
            zoom={zoom}
          />
          <div className="zoom">
            <button
              title="Zoom out"
              onClick={() => Z(Math.max(0.6, zoom - 0.2))}
            >
              <Minus />
            </button>
            <button title="Reset scale" onClick={() => Z(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button title="Zoom in" onClick={() => Z(Math.min(4, zoom + 0.2))}>
              <Plus />
            </button>
          </div>
        </div>
        {page !== "Office" && (
          <article>
            <section>
              <h2>{page}</h2>
              <i />
              {["Agents", "Skills", "History", "MCP servers"].includes(
                page,
              ) && (
                <input
                  placeholder="Filter…"
                  value={filter}
                  onChange={(e) => Q(e.target.value)}
                />
              )}
              {page !== "Code Review" && (
                <button title="Refresh catalog" onClick={refresh}>
                  <RefreshCw />
                </button>
              )}
            </section>
            {page === "Agents" && (
              <p>
                Choose permissions for each new session. Add agent opens a chat.
                Assign opens Workflows with the same permissions.
              </p>
            )}
            {page === "Agents" &&
              c?.agents
                .filter((a) => match(a.name + " " + a.description))
                .map((a) => (
                  <AgentRow
                    key={a.name + "/" + a.sandbox}
                    role={a}
                    add={(access) => addWorker(a.name, access)}
                    assign={(access) => {
                      P("Workflows");
                      R(a.name);
                      setWorkflowAccess(access);
                      F("");
                    }}
                  />
                ))}
            {page === "Workflows" && (
              <>
                <section>
                  <select
                    aria-label="Assignee"
                    value={role}
                    onChange={(e) => {
                      R(e.target.value);
                      setWorkflowAccess(undefined);
                    }}
                  >
                    {roles}
                  </select>
                  {!!Object.keys(s.routes || {}).length && (
                    <select
                      value=""
                      aria-label="Apply preset"
                      onChange={(e) => applyRoute(e.target.value)}
                    >
                      <option value="">Apply preset</option>
                      {Object.keys(s.routes || {}).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  )}
                  {models}
                </section>
                {workflowRole && (
                  <>
                    <section>
                      Session permissions
                      <AccessPicker
                        role={workflowRole}
                        value={selectedAccess}
                        onChange={setWorkflowAccess}
                      />
                    </section>
                    <AccessDescription
                      role={workflowRole}
                      value={selectedAccess}
                    />
                  </>
                )}
                {command}
                <section>
                  <input
                    type="checkbox"
                    checked={review}
                    onChange={(e) => V(e.target.checked)}
                  />
                  Require review
                  <i />
                  <button
                    disabled={!text.trim()}
                    onClick={() => act({ op: "template", text })}
                  >
                    Save template
                  </button>
                  <button disabled={!text.trim()} onClick={() => submit(true)}>
                    Backlog
                  </button>
                  <button
                    disabled={!text.trim() && !images.length}
                    className="primary"
                    onClick={() => submit()}
                  >
                    Queue task
                  </button>
                </section>
                <label>Wait for completion</label>
                {s.jobs.map((j) => (
                  <div key={j.id}>
                    <input
                      type="checkbox"
                      checked={deps.includes(j.id)}
                      onChange={() =>
                        D(
                          deps.includes(j.id)
                            ? deps.filter((d) => d !== j.id)
                            : [...deps, j.id],
                        )
                      }
                    />
                    {j.text.slice(0, 85)} · {j.stage}
                  </div>
                ))}
                <label>Prompt templates</label>
                {s.templates.map((t) => (
                  <button key={t} onClick={() => F(t)}>
                    {t.slice(0, 70)}
                  </button>
                ))}
              </>
            )}
            {page === "Tasks" && (
              <>
                <section>
                  <small>
                    {s.jobs.filter((j) => j.stage === "Completed").length}{" "}
                    completed · {s.jobs.filter(running).length} active ·{" "}
                    {s.jobs.filter((j) => j.stage === "Review").length} in
                    review · {s.jobs.filter((j) => j.stage === "Failed").length}{" "}
                    failed
                  </small>
                </section>
                <button
                  className="primary"
                  onClick={() => {
                    P("Workflows");
                    F("");
                  }}
                >
                  <Plus />
                  New task
                </button>
                <div className="board">
                  {[
                    "Backlog",
                    "Ready",
                    "Assigned",
                    "In progress",
                    "Blocked",
                    "Review",
                    "Completed",
                    "Failed",
                  ].map((stage) => (
                    <div key={stage}>
                      <label>{stage}</label>
                      {s.jobs
                        .filter((j) => j.stage === stage)
                        .map((j) => (
                          <div key={j.id} className="card">
                            <p>{j.text.slice(0, 240)}</p>
                            {j.access && <small>{accessNames[j.access]}</small>}
                            {j.owner && (
                              <button onClick={() => select(j.owner!)}>
                                {owner(j.owner)}
                                <ChevronRight />
                              </button>
                            )}
                            {j.deps.map((d) => (
                              <small key={d}>
                                Requires{" "}
                                {s.jobs
                                  .find((k) => k.id === d)
                                  ?.text.slice(0, 35)}
                              </small>
                            ))}
                            {stage === "Review" ? (
                              <button
                                onClick={() =>
                                  act({
                                    op: "stage",
                                    id: j.id,
                                    stage: "Completed",
                                  })
                                }
                              >
                                <Check />
                                Accept
                              </button>
                            ) : (
                              !running(j) &&
                              stage !== "Completed" && (
                                <>
                                  <select
                                    value={j.role}
                                    onChange={(e) =>
                                      act({
                                        op: "stage",
                                        id: j.id,
                                        role: e.target.value,
                                        stage: "Backlog",
                                      })
                                    }
                                  >
                                    {roles}
                                  </select>
                                  <button
                                    onClick={() =>
                                      act({
                                        op: "stage",
                                        id: j.id,
                                        stage:
                                          stage === "Ready"
                                            ? "Backlog"
                                            : "Ready",
                                      })
                                    }
                                  >
                                    {stage === "Ready" ? "Hold" : "Queue"}
                                  </button>
                                </>
                              )
                            )}
                          </div>
                        ))}
                    </div>
                  ))}
                </div>
              </>
            )}
            {page === "Skills" &&
              c?.skills
                .filter((a) => match(a.name))
                .map((a) => (
                  <div key={a.name + a.description} className="row">
                    <b>{a.name}</b> · {a.enabled ? "Enabled" : "Disabled"}
                    <p>{a.description}</p>
                  </div>
                ))}
            {page === "MCP servers" &&
              c?.servers
                .filter((a) => match(a.name))
                .map((a) => (
                  <details key={a.name} className="row">
                    <summary>
                      {a.name} · {a.status} · {a.tools.length} tools
                    </summary>
                    {a.tools.join(" · ")}
                  </details>
                ))}
            {page === "Overview" &&
              snap.overview.map((a) => (
                <button
                  key={a.cwd}
                  onClick={() => act({ op: "switch", id: a.cwd })}
                >
                  {base(a.cwd)} · {a.active} tasks running · {a.pending}{" "}
                  requests
                </button>
              ))}
            {page === "History" && (
              <>
                {s.people
                  .filter((a) => a.thread)
                  .map((a) => (
                    <button key={a.id} onClick={() => select(a.id)}>
                      {a.name} · {a.thread?.slice(0, 8)}
                    </button>
                  ))}
                <label>Codex threads in this folder</label>
                {c?.history
                  .filter((a) => match(a.title))
                  .map((a) => (
                    <button
                      key={a.id}
                      onClick={async () => {
                        const next = await act({ op: "resume", id: a.id });
                        if (typeof next === "string") select(next);
                      }}
                    >
                      {a.title || a.id}
                    </button>
                  ))}
              </>
            )}
            {page === "Code Review" && <CodeReview snap={snap} act={act} />}
            {page === "Approvals" && (
              <>
                {!s.pending.length && (
                  <p>No pending requests in this project.</p>
                )}
                {s.pending.map((a) => (
                  <div className="row" key={a.key}>
                    <b>{owner(a.id)}</b>
                    {usesFullAccess(
                      s.people.find((person) => person.id === a.id) ?? {},
                      s.fullAccess,
                    ) && (
                      <p>
                        Full access cannot change a pending request. Review this
                        operation before deciding.
                      </p>
                    )}
                    {a.files && (
                      <button onClick={() => P("Code Review")}>
                        Review side by side
                      </button>
                    )}
                    <pre>{a.action}</pre>
                    {a.questions?.map((q) => (
                      <p key={q.id}>
                        {q.question} {q.options?.join(" / ")}{" "}
                        <input
                          onChange={(e) =>
                            B({ ...answers, [a.key + q.id]: e.target.value })
                          }
                        />
                      </p>
                    ))}
                    <section>
                      {[false, true].map((accept) => (
                        <button
                          key={String(accept)}
                          onClick={() =>
                            act({
                              op: "answer",
                              id: a.key,
                              accept,
                              answers: Object.fromEntries(
                                (a.questions || []).map((q) => [
                                  q.id,
                                  answers[a.key + q.id] || "",
                                ]),
                              ),
                            })
                          }
                        >
                          {accept
                            ? a.questions
                              ? "Submit"
                              : "Approve once"
                            : "Decline"}
                        </button>
                      ))}
                    </section>
                  </div>
                ))}
              </>
            )}
            {page === "Settings" && (
              <>
                <label>Permissions per project</label>
                <section>
                  <select
                    aria-label="Project permissions"
                    value={s.fullAccess ? "full" : "default"}
                    onChange={(e) =>
                      act({
                        op: "permissions",
                        fullAccess: e.target.value === "full",
                      })
                    }
                  >
                    <option value="default">Codex defaults</option>
                    <option value="full">
                      Full access · no routine prompts
                    </option>
                  </select>
                </section>
                <p>
                  Project permissions apply to Codex and older editable sessions
                  on the next turn. New independent agents keep their selected
                  permissions. Full access allows file and network access and
                  commands without routine approvals. Running turns, pending
                  requests and the separate CLI are unaffected.
                </p>
                {s.jobs.some(
                  (j) =>
                    running(j) &&
                    !j.access &&
                    !j.readOnly &&
                    j.requestedFullAccess !== undefined &&
                    j.requestedFullAccess !== !!s.fullAccess,
                ) && (
                  <p className="warn" role="status">
                    A running task is using the previous permissions. Finish or
                    interrupt it before starting a new turn.
                  </p>
                )}
                <label>Scheduling per project</label>
                <section>
                  Max sessions
                  <select
                    value={s.limit}
                    onChange={(e) =>
                      act({
                        op: "limit",
                        limit: +e.target.value,
                        budget: s.budget,
                      })
                    }
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  Token threshold
                  <input
                    type="number"
                    min={0}
                    defaultValue={s.budget}
                    onBlur={(e) =>
                      act({
                        op: "limit",
                        limit: s.limit,
                        budget: +e.target.value,
                      })
                    }
                  />
                </section>
                <p>
                  Zero disables the threshold. New tasks wait once reported
                  cumulative usage reaches it. Running turns continue.
                </p>
                <label>Model presets</label>
                <section>
                  <select
                    aria-label="Preset"
                    value={category}
                    onChange={(e) => {
                      C(e.target.value as typeof category);
                      applyRoute(e.target.value);
                    }}
                  >
                    {categories.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  {models}
                  <button
                    onClick={() =>
                      act({ op: "route", category, model, effort })
                    }
                  >
                    Save preset
                  </button>
                </section>
                {Object.entries(s.routes || {}).map(([k, r]) => (
                  <small key={k}>
                    {k} · {r.model} {r.effort}
                  </small>
                ))}
                <label>Projects</label>
                <input
                  value={name}
                  onChange={(e) => N(e.target.value)}
                  placeholder="Folder or branch name"
                />
                <section>
                  <button onClick={() => act({ op: "new", name })}>
                    <FolderPlus />
                    New project
                  </button>
                  <button onClick={() => act({ op: "worktree", name })}>
                    <GitBranch />
                    Create worktree
                  </button>
                </section>
                <p>
                  Each worktree opens as a separate project from HEAD.
                  Uncommitted changes stay here.
                </p>
                <label>Keyboard</label>Ctrl O · Open project　 Ctrl J ·
                Conversation　 F11 · Fullscreen
              </>
            )}
          </article>
        )}
      </div>
      <aside ref={inspector} hidden={docked && drawer !== "inspector"}>
        {docked && (
          <button
            className="dismiss-inspector"
            title="Close inspector"
            onClick={() => setDrawer(null)}
          >
            <X />
          </button>
        )}
        <div className="v" onPointerDown={resize("x")} />
        <label>Inspector</label>
        <section>
          <Portrait person={p} />
          <div>
            <b>{p.name}</b>
            <small>{p.role}</small>
            <span className={p.status === "error" ? "warn" : "green"}>
              ● {p.status}
            </span>
          </div>
        </section>
        <label>
          {p.kind === "native"
            ? "Native subagent"
            : p.kind === "worker"
              ? p.readOnly
                ? "Independent · read-only"
                : usesFullAccess(p, s.fullAccess)
                  ? "Independent · full access"
                  : p.access === "workspace-write" ||
                      sessionRole?.sandbox === "workspace-write"
                    ? "Independent · workspace edits"
                    : "Independent session"
              : "Main orchestrator"}
        </label>
        {p.kind === "worker" && p.readOnly && sessionRole && (
          <>
            <small>
              This session cannot edit files. Open a new session and review the
              draft before sending. Chat history stays here.
            </small>
            <button
              onClick={() =>
                addWorker(sessionRole.name, "workspace-write", true)
              }
            >
              New editable session
            </button>
          </>
        )}
        {p.meeting && <small>In meeting · waiting for collaborators</small>}
        {p.parent && (
          <button onClick={() => select(p.parent!)}>
            Parent · {owner(p.parent)}
          </button>
        )}
        <p>
          {p.task.slice(0, 300) ||
            (p.kind === "native"
              ? "Task text unavailable"
              : "No task assigned")}
        </p>
        {current?.deps.map((d) => (
          <small key={d}>
            Needs {s.jobs.find((j) => j.id === d)?.text.slice(0, 48)}
          </small>
        ))}
        {p.kind !== "main" && (
          <Pipeline key={p.id + "/" + p.started} person={p} events={s.events} />
        )}
        <dl>
          {Object.entries({
            Model: p.model || "Inherited",
            Effort: p.effort || "Inherited",
            Duration: p.started
              ? Math.floor(((p.end || Date.now()) - p.started) / 1000) + " s"
              : "—",
            Tokens: p.tokens?.toLocaleString() || "—",
          }).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {s.pending.length > 0 && (
          <button className="warn" onClick={() => P("Approvals")}>
            {s.pending.length} awaiting approval
          </button>
        )}
        {["available", "idle", "completed"].includes(p.status) && (
          <button
            onClick={() =>
              breakFor((b) =>
                b.includes(p.id) ? b.filter((i) => i !== p.id) : [...b, p.id],
              )
            }
          >
            {breaks.includes(p.id) ? "Return to desk" : "Coffee break"}
          </button>
        )}
        {p.id !== "main" && p.kind !== "main" && (
          <button
            onClick={async () => {
              const result = await act({ op: "removeSession", id: p.id });
              if (result !== false) select("main");
            }}
          >
            <X /> Remove session
          </button>
        )}
        <label>Sessions · {s.people.length}</label>
        {s.people.map((a) => (
          <button
            key={a.id}
            className={a.id === p.id ? "chosen" : ""}
            onClick={() => select(a.id)}
          >
            <span className={active(a) ? "green" : ""}>●</span>
            <span className="clip" title={a.name}>
              {a.name}
            </span>
            <i />
            <small>{a.kind}</small>
          </button>
        ))}
        {p.kind === "main" && <label>Recent activity</label>}
        {p.kind === "main" &&
          list
            .filter((e) => e.text)
            .slice(-4)
            .reverse()
            .map((e) => (
              <button
                className="recent"
                key={e.seq}
                onClick={() => T(e.type === "file" ? "Files" : "Activity")}
              >
                {e.type} · {e.text?.slice(0, 80)}
              </button>
            ))}
      </aside>
      <footer>
        <div className="h" onPointerDown={resize("y")} />
        <section className="tool-tabs">
          <Terminal />
          {[
            "Conversation",
            "Activity",
            "Commands",
            "Files",
            "Tests",
            "Git",
            "Preview",
            "Terminal",
            "CLI",
          ].map((t) => (
            <button
              className={t === tab || (t === "Preview" && docked) ? "on" : ""}
              key={t}
              onClick={() => {
                if (t === "Preview") {
                  showPreview("split");
                  return;
                }
                T(t);
                Q("");
                if (t === "Terminal" && !snap.shell)
                  void act({ op: "startShell" });
                if (t === "CLI" || t === "Terminal") H(Math.max(h, 390));
              }}
            >
              {t}
              {t === "Git" && !!snap.conflicts?.length ? " !" : ""}
            </button>
          ))}
          <i />
          <small>{p.name}</small>
          {current && (
            <button
              className="warn"
              onClick={() => act({ op: "interrupt", id: p.id })}
            >
              <Square />
              Interrupt
            </button>
          )}
        </section>
        {tab === "Activity" && (
          <section>
            <input
              placeholder="Event type or text"
              value={filter}
              onChange={(e) => Q(e.target.value)}
            />
            <select value={who} onChange={(e) => U(e.target.value)}>
              <option value="">Everyone</option>
              {s.people.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select value={job} onChange={(e) => J(e.target.value)}>
              <option value="">All tasks</option>
              {s.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.text.slice(0, 38)}
                </option>
              ))}
            </select>
          </section>
        )}
        <Cli
          key={s.cwd}
          cwd={s.cwd}
          act={act}
          visible={tab === "CLI"}
          running={!!snap.cli}
        />
        <Cli
          shell
          cwd={s.cwd}
          act={act}
          visible={tab === "Terminal"}
          running={!!snap.shell}
        />

        <div
          ref={log}
          className="log"
          hidden={tab === "CLI" || tab === "Terminal"}
        >
          {tab === "Git" ? (
            <>
              <div className="warn">{snap.conflicts?.join("\n")}</div>
              <LiveChanges cwd={s.cwd} />
            </>
          ) : items.length ? (
            items.slice(-160).map((e) => (
              <div className={e.status === "error" ? "warn" : ""} key={e.seq}>
                <time>{new Date(e.time).toLocaleTimeString()} </time>
                <em>
                  {owner(e.id)} · {e.type}{" "}
                </em>
                {e.text || e.status}
              </div>
            ))
          ) : (
            <small>
              {tab === "Conversation"
                ? "Start a conversation with " +
                  p.name +
                  ". Shift + Enter adds a line."
                : "No matching events."}
            </small>
          )}
        </div>
        {tab === "Conversation" && page !== "Workflows" && (
          <section className="composer">
            {command}
            {!p.thread && page !== "Settings" && models}
            <button
              title="Send"
              disabled={!text.trim() && !images.length}
              className="primary"
              onClick={() => submit()}
            >
              <ArrowUp />
            </button>
          </section>
        )}
      </footer>
      <div className="preview-dock" hidden={!docked}>
        {!expanded && (
          <div
            className="split-handle"
            role="separator"
            tabIndex={0}
            aria-label="Resize office and preview"
            aria-orientation="vertical"
            aria-valuemin={30}
            aria-valuemax={65}
            aria-valuenow={Math.round(split)}
            title="Drag to resize · Double-click to reset"
            onDoubleClick={() => setSplit(45)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                resizeSplit(split + (e.key === "ArrowLeft" ? -2 : 2));
              }
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resizeSplit((100 * e.clientX) / innerWidth);
            }}
          />
        )}
        <Preview
          server={snap.server}
          visible={docked}
          expanded={expanded}
          toggle={() => showPreview(expanded ? "split" : "full")}
          close={() => showPreview("closed")}
        />
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
