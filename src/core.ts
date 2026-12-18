import type { Person, Update, Approval, Catalog } from "./types";
export const accessModes = ["read-only", "workspace-write", "full"] as const;
export type Access = (typeof accessModes)[number];

// Sessions created before per-worker permissions follow the project setting.
export function usesFullAccess(
  worker: { access?: Access; readOnly?: boolean },
  projectFull = false,
) {
  return (
    !worker.readOnly && (worker.access ? worker.access === "full" : projectFull)
  );
}

export interface Job {
  access?: Access;
  id: string;
  text: string;
  images?: string[];
  stage: string;
  role: string;
  deps: string[];
  readOnly: boolean;
  owner?: string;
  review?: boolean;
  requestedFullAccess?: boolean;
  model?: string;
  effort?: string;
  turn?: string;
  end?: number;
}
export type Member = Person & {
  access?: Access;
  thread?: string;
  readOnly?: boolean;
  end?: number;
};
export type Entry = Update & {
  seq: number;
  time: number;
  job?: string;
  project: string;
  session?: string;
};
export type OfficeState = {
  routes?: Record<string, { model: string; effort: string }>;
  cwd: string;
  people: Member[];
  hiddenPeople?: string[];
  jobs: Job[];
  events: Entry[];
  seq: number;
  pending: (Approval & { id: string })[];
  limit: number;
  fullAccess?: boolean;
  paused: boolean;
  templates: string[];
  budget: number;
};
export type Snapshot = {
  autoAccept?: boolean;
  conflicts?: string[];
  cli?: boolean;
  shell?: boolean;
  server?: { url: string; id: string };
  state?: OfficeState;
  catalog?: Catalog;
  recent: string[];
  git: string;
  info: string;
  overview: { cwd: string; active: number; pending: number }[];
};
export const running = (j: Job) =>
  ["Assigned", "In progress", "Waiting"].includes(j.stage);
export const initial = (cwd: string): OfficeState => ({
  cwd,
  people: [
    {
      id: "main",
      name: "Codex",
      role: "Orchestrator",
      kind: "main",
      task: "",
      status: "available",
    },
  ],
  jobs: [],
  events: [],
  seq: 0,
  pending: [],
  limit: 2,
  paused: false,
  templates: [],
  budget: 0,
});
// Older builds treated reverse subAgentActivity reports as new children. The
// original thread survives, but the local owner ID and parent may be wrong.
function restoreOwners(s: OfficeState) {
  function reclaim(p: Member, id: string, role: string) {
    const old = p.id;
    p.id = id;
    p.kind = id === "main" ? "main" : "worker";
    p.name = id === "main" ? "Codex" : role;
    p.role = role;
    delete p.parent;
    for (const child of s.people) if (child.parent === old) child.parent = id;
    for (const e of s.events) if (e.id === old) e.id = id;
    for (const j of s.jobs) if (j.owner === old) j.owner = id;
  }
  const thread = s.events.findLast(
    (e) => e.id === "main" && e.session,
  )?.session;
  const main =
    s.people.find((p) => p.id === "main") ??
    s.people.find((p) => p.kind === "main") ??
    s.people.find((p) => thread && p.thread === thread && p.kind === "native");
  if (main) reclaim(main, "main", "Orchestrator");
  else s.people.unshift(initial(s.cwd).people[0]);
  s.hiddenPeople = s.hiddenPeople?.filter(
    (id) => id !== "main" && id !== main?.thread,
  );
  for (const p of s.people) {
    if (
      p.kind !== "native" ||
      p.name !== "/root" ||
      p.readOnly === undefined ||
      !p.task
    )
      continue;
    const matches = s.jobs.filter(
      (j) =>
        j.owner &&
        j.role &&
        j.text === p.task &&
        j.readOnly === p.readOnly &&
        !s.hiddenPeople?.includes(j.owner) &&
        !s.people.some((a) => a.id === j.owner),
    );
    if (matches.length === 1) reclaim(p, matches[0].owner!, matches[0].role);
  }
}

export function restore(s: OfficeState) {
  restoreOwners(s);
  s.pending = [];
  for (const p of s.people) delete p.meeting;
  for (const j of s.jobs) if (running(j)) j.stage = "Blocked";
  for (const p of s.people)
    if (!["available", "completed", "error", "interrupted"].includes(p.status))
      p.status = "offline";
  if (s.jobs.some((j) => j.stage === "Ready")) s.paused = true;
}
export function ready(s: OfficeState) {
  const active = s.jobs.filter(running);
  if (
    s.paused ||
    active.length >= s.limit ||
    (s.budget && s.people.reduce((n, p) => n + (p.tokens || 0), 0) >= s.budget)
  )
    return;
  return s.jobs.find(
    (j) =>
      j.stage === "Ready" &&
      j.deps.every((d) =>
        s.jobs.some((k) => k.id === d && k.stage === "Completed"),
      ) &&
      !active.some(
        (k) =>
          (!!j.owner && k.owner === j.owner) || (!j.readOnly && !k.readOnly),
      ),
  );
}
export function removeSession(s: OfficeState, id: string) {
  const person = s.people.find((p) => p.id === id);
  if (id === "main" || !person || person.kind === "main")
    throw Error("The main session cannot be removed.");
  if (
    ![
      "available",
      "idle",
      "completed",
      "interrupted",
      "error",
      "offline",
    ].includes(person.status) ||
    s.pending.some((a) => a.id === id) ||
    s.jobs.some(
      (j) =>
        j.owner === id &&
        ["Backlog", "Ready", "Assigned", "In progress", "Waiting"].includes(
          j.stage,
        ),
    )
  )
    throw Error(
      "Finish or clear this agent's tasks and approvals before removing it.",
    );
  if (s.people.some((p) => p.parent === id))
    throw Error("Remove this agent's child sessions first.");
  s.people = s.people.filter((p) => p.id !== id);
  s.hiddenPeople = [
    ...new Set([
      ...(s.hiddenPeople || []),
      id,
      ...(person.thread ? [person.thread] : []),
    ]),
  ];
}
export const clean = (t: string) =>
  t
    .replace(/(bearer\s+)[^\s"',]+/gi, "$1[redacted]")
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[redacted]@")
    .replace(
      /(bearer\s+|(?:api[_-]?key|password|token|secret|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s"',]+/gi,
      "$1[redacted]",
    )
    .replace(/(?:sk-|gh[pousr]_|github_pat_)[\w-]{10,}/g, "[redacted]")
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      "[redacted]",
    )
    .slice(-24000);
export function apply(s: OfficeState, u: Update) {
  let p = s.people.find((p) => p.id === u.id);
  if (!p && u.child?.parent && s.people.some((a) => a.id === u.child?.parent)) {
    p = {
      name: "Agent",
      role: "Subagent",
      status: "available",
      task: "",
      ...u.child,
      id: u.id,
      thread: u.id,
      kind: "native",
      started: Date.now(),
    };
    s.people.push(p);
  }
  if (!p) return;
  if (u.child) {
    if (p.kind !== "native" || p.id === "main") return;
    const { id, kind, parent, ...metadata } = u.child;
    Object.assign(p, metadata);
  }
  const j = s.jobs.find((j) => j.owner === u.id && running(j));
  if (u.turn && j && j.turn && u.turn !== j.turn) return;
  if (j && u.turn && u.type === "started") j.turn = u.turn;
  if (j && !j.turn && u.turn && ["completed", "interrupted"].includes(u.type))
    return;
  if (u.type === "collaboration" && u.item && u.meeting !== undefined) {
    const key = p.id + "/" + u.item;
    const partners = s.people.filter(
      (a) =>
        u.participants?.includes(a.id) &&
        !["offline", "error", "interrupted", "completed"].includes(a.status),
    );
    if (u.meeting && partners.length) {
      for (const a of [p, ...partners]) a.meeting = key;
    }
    if (!u.meeting)
      for (const a of s.people) if (a.meeting === key) delete a.meeting;
  }
  if (u.type === "started" && p.kind === "native") {
    p.started = Date.now();
    delete p.end;
  }
  if (u.model) p.model = u.model;
  if (u.effort) p.effort = u.effort;
  if (u.tokens != null) p.tokens = u.tokens;
  if (u.status) p.status = u.status;
  if (u.type === "resolved")
    s.pending = s.pending.filter((a) => a.key !== (u.approval?.key || u.item));
  else if (u.approval && !s.pending.some((a) => a.key === u.approval?.key))
    s.pending.push({ ...u.approval, id: u.id });
  if (["completed", "interrupted", "error"].includes(u.status || "")) {
    for (const a of s.people)
      if (a.id === p.id || a.meeting?.startsWith(p.id + "/")) delete a.meeting;
    p.end ??= Date.now();
    if (j) {
      j.end = p.end;
      j.stage =
        u.status === "completed"
          ? j.review
            ? "Review"
            : "Completed"
          : u.status === "error"
            ? "Failed"
            : "Blocked";
    }
    s.pending = s.pending.filter((a) => a.id !== u.id);
  }
  if (s.pending.some((a) => a.id === u.id)) p.status = "waiting for approval";
  const text = clean(u.text || "");
  if (
    u.type === "history" &&
    u.item &&
    s.events.some((e) => e.item === u.item && e.id === p.id)
  )
    return;
  const prev =
    u.item && ["delta", "message"].includes(u.type)
      ? s.events.findLast(
          (e) => e.id === u.id && e.item === u.item && e.type === "delta",
        )
      : s.events.at(-1);
  if (
    prev &&
    prev.id === u.id &&
    prev.item === u.item &&
    prev.type === "delta" &&
    ["delta", "message"].includes(u.type)
  ) {
    prev.text = clean(u.type === "delta" ? prev.text + text : text);
    prev.type = u.type;
    return;
  }
  if (
    u.item &&
    u.type !== "delta" &&
    u.type !== "output" &&
    s.events
      .slice(-100)
      .some(
        (e) =>
          e.id === u.id &&
          e.item === u.item &&
          e.type === u.type &&
          e.text === text &&
          e.status === u.status,
      )
  )
    return;
  s.events.push({
    id: p.id,
    type: u.type,
    status: u.status,
    item: u.item,
    exitCode: u.exitCode,
    aggregated: u.aggregated,
    turn: u.turn,
    text,
    job: j?.id,
    session: p.thread,
    seq: ++s.seq,
    time: Date.now(),
    project: s.cwd,
  });
  if (s.events.length > 600) s.events.shift();
}

export interface Checkout {
  cwd: string;
  root: string;
  files: string[];
  unmerged: string[];
}
export function conflicts(own: Checkout, all: Checkout[]) {
  const warnings = own.unmerged.map((file) => "Unmerged · " + file);
  const changed = new Set(own.files);
  for (const other of all) {
    if (!own.root || other.root !== own.root || other.cwd === own.cwd) continue;
    for (const file of other.files)
      if (changed.has(file))
        warnings.push("Also changed in " + other.cwd + " · " + file);
  }
  return warnings;
}
export const categories = [
  "Simple",
  "Implementation",
  "Architecture",
  "Security",
  "Debugging",
  "Research",
] as const;
