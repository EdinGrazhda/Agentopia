import { expect, it, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewGit } from "../src/gitReview";
import { reviewLines } from "../src/reviewLines";

it("pairs changed lines, keeps line numbers, and handles raw new and deleted files", () => {
  const rows = reviewLines(
    "@@ -9,4 +12,4 @@\n same\n-before\n+after\n+extra\n same\n-removed\n",
  );
  expect(rows.map((r) => r.kind)).toEqual([
    "header",
    "same",
    "modified",
    "added",
    "same",
    "removed",
  ]);
  expect(rows[2]).toMatchObject({
    old: { number: 10, text: "before" },
    next: { number: 13, text: "after" },
  });
  expect(reviewLines("+hello\n", "add")[0].next?.text).toBe("+hello");
  expect(reviewLines("bye", "delete")[0].kind).toBe("removed");
});
let root: string;
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});
it.each([".", "nested"])(
  "stages individual blocks, rejects remaining edits, refuses stale IDs and handles bulk decisions in %s",
  async (sub) => {
    root = mkdtempSync(join(tmpdir(), "review-"));
    const cwd = join(root, sub);
    mkdirSync(cwd, { recursive: true });
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd, encoding: "utf8" });
    git("init", "-q");
    const path = join(cwd, "two blocks.txt");
    const original = Array.from(
      { length: 25 },
      (_, i) => "line " + i + "\n",
    ).join("");
    writeFileSync(path, original);
    git("add", ".");
    const edited = original
      .replace("line 1\n", "one\n")
      .replace("line 21", "twenty one");
    writeFileSync(path, edited);
    const read = async () => (await reviewGit(cwd)).blocks.map((b) => b.id);
    const ids = await read();
    expect(ids).toHaveLength(2);
    await reviewGit(cwd, { ids: [ids[0]], accept: true });
    expect(git("show", ":./two blocks.txt")).toBe(
      original.replace("line 1\n", "one\n"),
    );
    await expect(reviewGit(cwd, { ids, accept: false })).rejects.toThrow(
      /stale/,
    );
    expect(readFileSync(path, "utf8")).toBe(edited);
    await reviewGit(cwd, { ids: await read(), accept: false });
    expect(readFileSync(path, "utf8")).toBe(git("show", ":./two blocks.txt"));
    writeFileSync(path, original.replace("line 22", "last"));
    const all = await read();
    expect(all).toHaveLength(2);
    await reviewGit(cwd, { ids: all, accept: true });
    expect(await read()).toEqual([]);
    writeFileSync(path, edited);
    await reviewGit(cwd, { ids: await read(), accept: false });
    expect(await read()).toEqual([]);
  },
);
