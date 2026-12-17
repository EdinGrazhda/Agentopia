import { expect, it } from "vitest";
import { schema } from "../src/rpc";
it("rejects traversal, CLI command selection and invalid limits", () => {
  for (const name of [
    "..",
    "-b",
    "foo/bar",
    "../outside",
    "/tmp/abs",
    "\n",
    "topic; echo x",
  ]) {
    expect(schema.safeParse({ op: "worktree", name }).success).toBe(false);
    expect(schema.safeParse({ op: "new", name }).success).toBe(false);
  }
  expect(
    schema.parse({ op: "startCli", command: "arbitrary command" }),
  ).toEqual({ op: "startCli" });
  expect(schema.safeParse({ op: "limit", limit: 9, budget: 0 }).success).toBe(
    false,
  );
  expect(
    schema.safeParse({ op: "answer", id: "arbitrary", accept: "false" })
      .success,
  ).toBe(false);
});
it("limits terminal messages and validates terminal dimensions", () => {
  expect(
    schema.safeParse({ op: "key", input: "a".repeat(131073) }).success,
  ).toBe(false);
  expect(schema.safeParse({ op: "resize", cols: -1, rows: 5000 }).success).toBe(
    false,
  );
});
