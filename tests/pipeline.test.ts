import { expect, it } from "vitest";
import { apply, initial } from "../src/core";
import { pipeline } from "../src/Pipeline";

it("isolates the latest agent turn and merges command output and results", () => {
  const state = initial("/test");
  const id = "agent";
  apply(state, { id, type: "child", child: { parent: "main" } });
  apply(state, { id, type: "started", turn: "old" });
  apply(state, { id, type: "started", turn: "now" });
  apply(state, { id, type: "history", turn: "old", text: "unrelated" });
  apply(state, { id: "main", type: "message", text: "other agent" });
  const item = { id, turn: "now", item: "test" };
  apply(state, {
    ...item,
    type: "command",
    text: "npm test",
    status: "testing",
  });
  for (const text of ["a", "a"])
    apply(state, { ...item, type: "output", text });
  const read = () => pipeline(state.people[1], state.events);
  expect(read()[0].output).toBe("aa");
  apply(state, {
    ...item,
    type: "output",
    text: "aa complete",
    aggregated: true,
  });
  apply(state, { ...item, type: "test", text: "npm test", exitCode: 1 });
  apply(state, { id, type: "file", text: "parser.ts", item: "edit" });
  expect(read().map((step) => step.title)).toEqual([
    "Files changed",
    "Tests · exit 1",
    "Started",
  ]);
  expect(read()[1]).toMatchObject({ output: "aa complete", failed: true });
});
