import { it, expect } from "vitest";
import {
  ready,
  clean,
  apply,
  initial,
  restore,
  removeSession,
} from "../src/core";
it("serializes writers and gates on review", () => {
  const s = initial("/one");
  const task = {
    id: "a",
    text: "a",
    stage: "Review",
    role: "",
    deps: [],
    readOnly: false,
  };
  s.jobs.push(task, { ...task, id: "b", deps: ["a"], stage: "Ready" });
  expect(ready(s)).toBeUndefined();
  task.stage = "Completed";
  expect(ready(s)?.id).toBe("b");
  s.jobs.push({ ...task, id: "c", stage: "Assigned" });
  expect(ready(s)).toBeUndefined();
  s.jobs[1].readOnly = true;
  expect(ready(s)?.id).toBe("b");
  s.paused = true;
  expect(ready(s)).toBeUndefined();
});
it("isolates unknown events, reconciles deltas, terminal events and restart", () => {
  const s = initial("/one");
  apply(s, { id: "unknown", type: "delta", text: "secret" });
  expect(s.events).toHaveLength(0);
  s.jobs.push({
    id: "a",
    owner: "main",
    text: "do",
    stage: "In progress",
    role: "",
    deps: [],
    readOnly: false,
  });
  for (const text of ["a", "b"])
    apply(s, { id: "main", type: "delta", text, item: "1" });
  expect(s.events.at(-1)?.text).toBe("ab");
  apply(s, { id: "main", type: "message", text: "ab", item: "1" });
  expect(s.events).toHaveLength(1);
  apply(s, { id: "main", type: "done", status: "completed" });
  expect(s.jobs[0].stage).toBe("Completed");
  s.jobs[0].stage = "In progress";
  restore(s);
  expect(s.jobs[0].stage).toBe("Blocked");
});
it("masks common secrets", () =>
  expect(
    clean("Bearer abcdefghijklmnop API_KEY=bad sk-abcdefghijklmno"),
  ).not.toMatch(/abc|bad/));
it("does not bind a resumed job to earlier usage or replayed terminal notifications", () => {
  const s = initial("/one");
  s.jobs.push({
    id: "a",
    owner: "main",
    text: "next",
    stage: "In progress",
    role: "",
    deps: [],
    readOnly: false,
  });
  apply(s, { id: "main", type: "usage", turn: "old", tokens: 12 });
  apply(s, { id: "main", type: "started", turn: "new", status: "thinking" });
  apply(s, {
    id: "main",
    type: "interrupted",
    turn: "old",
    status: "interrupted",
  });
  expect(s.jobs[0].turn).toBe("new");
  expect(s.jobs[0].stage).toBe("In progress");
  apply(s, { id: "main", type: "completed", turn: "new", status: "completed" });
  expect(s.jobs[0].stage).toBe("Completed");
});

it("moves only active participants during observed planning collaboration", () => {
  const s = initial("/one");
  apply(s, {
    id: "sub",
    type: "child",
    child: { parent: "main", name: "Reviewer", status: "reviewing" },
  });
  apply(s, {
    id: "main",
    type: "collaboration",
    participants: ["sub"],
    meeting: true,
    item: "wait",
  });
  expect(s.people.every((p) => p.meeting)).toBe(true);
  apply(s, {
    id: "main",
    type: "collaboration",
    participants: [],
    meeting: false,
    item: "wait",
  });
  expect(s.people.every((p) => !p.meeting)).toBe(true);
});
it("does not bind a new job to an old completion", () => {
  const s = initial("/one");
  s.jobs.push({
    id: "a",
    owner: "main",
    text: "next",
    stage: "In progress",
    role: "",
    deps: [],
    readOnly: false,
  });
  apply(s, { id: "main", type: "completed", turn: "old", status: "completed" });
  expect(s.jobs[0].stage).toBe("In progress");
});
it("redacts credentials in templates and bearer headers", () => {
  expect(clean("Authorization: Bearer foo12345")).not.toContain("foo12345");
});

import { conflicts } from "../src/core";
it("reports unmerged files and collisions only across related Git worktrees", () => {
  const own = {
    root: "/repo/.git",
    cwd: "/repo",
    files: ["a", "b", "c"],
    unmerged: ["a"],
  };
  expect(
    conflicts(own, [
      own,
      { ...own, cwd: "/other", root: "/other/.git" },
      { ...own, cwd: "/wt", files: ["b"] },
    ]),
  ).toEqual(["Unmerged · a", "Also changed in /wt · b"]);
});

it("removes only inactive agent sessions without losing task history", () => {
  const s = initial("/one");
  s.people.push({
    id: "worker",
    name: "Tester",
    role: "Tester",
    kind: "worker",
    status: "thinking",
    task: "test",
  });
  expect(() => removeSession(s, "main")).toThrow();
  expect(() => removeSession(s, "worker")).toThrow(/tasks and approvals/);
  s.people[1].status = "completed";
  s.jobs.push({
    id: "job",
    owner: "worker",
    text: "test",
    stage: "Completed",
    role: "Tester",
    deps: [],
    readOnly: false,
  });
  removeSession(s, "worker");
  expect(s.people.map((p) => p.id)).toEqual(["main"]);
  expect(s.hiddenPeople).toContain("worker");
  expect(s.jobs[0].text).toBe("test");
});

it("repairs a managed thread overwritten by a child reporting /root", () => {
  const s = initial("/one");
  s.people[0].thread = "root-thread";
  apply(s, { id: "main", type: "user", text: "original task" });
  Object.assign(s.people[0], {
    id: "root-thread",
    name: "/root",
    kind: "native",
    parent: "child",
  });
  apply(s, { id: "child", type: "child", child: { parent: "root-thread" } });
  apply(s, { id: "root-thread", type: "message", text: "reply" });
  restore(s);
  restore(s);
  expect(s.people[0]).toMatchObject({
    id: "main",
    kind: "main",
    name: "Codex",
    role: "Orchestrator",
    thread: "root-thread",
  });
  expect(s.people[0].parent).toBeUndefined();
  expect(s.people[1].parent).toBe("main");
  expect(s.events.map((e) => e.id)).toEqual(["main", "child", "main"]);
  expect(() => removeSession(s, "main")).toThrow();
});
it("does not let child metadata overwrite managed identities or redirect parents", () => {
  const s = initial("/one");
  apply(s, { id: "sub", type: "child", child: { parent: "main" } });
  apply(s, {
    id: "main",
    type: "child",
    child: { id: "thread", kind: "native", parent: "sub", name: "/root" },
    status: "error",
  });
  apply(s, {
    id: "sub",
    type: "status",
    child: { id: "bad", parent: "sub", kind: "main", name: "Updated" },
  });
  expect(s.people[0]).toEqual(initial("/one").people[0]);
  expect(s.people[1]).toMatchObject({
    id: "sub",
    parent: "main",
    kind: "native",
    name: "Updated",
  });
});
it("always restores a missing main session and protects the reserved id", () => {
  const s = initial("/one");
  s.people[0].kind = "worker";
  expect(() => removeSession(s, "main")).toThrow();
  s.people = [];
  s.hiddenPeople = ["main"];
  restore(s);
  expect(s.people).toEqual(initial("/one").people);
  expect(s.hiddenPeople).not.toContain("main");
});
