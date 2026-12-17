import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { redact } from "./runtime";

export type ReviewBlock = { id: string; path: string; diff: string };
export type ReviewList = { blocks: ReviewBlock[]; skipped: number };

function git(cwd: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "/usr/bin/git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd, timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (error, out) => {
        if (error)
          reject(
            Error(
              input
                ? "Git could not apply the reviewed change. Refresh and review it again."
                : "Cannot load Git changes. Open a repository with a diff under 4 MB.",
            ),
          );
        else resolve(out);
      },
    );
    child.stdin?.on("error", () => {}).end(input);
  });
}

// The renderer chooses IDs only. Always rebuild the patch from the current repository.
export async function reviewGit(
  cwd: string,
  decision?: { ids: string[]; accept: boolean },
): Promise<ReviewList> {
  const prefix = (await git(cwd, ["rev-parse", "--show-prefix"])).replace(
    /\n$/,
    "",
  );
  const raw = await git(cwd, [
    "diff",
    "--relative",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--no-renames",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    "--full-index",
    "--unified=3",
    "--",
    ".",
  ]);
  const blocks: ReviewBlock[] = [];
  const selection = new Set(decision?.ids);
  let skipped = 0,
    patch = "";
  for (const file of raw.split(/(?=^diff --git )/m).filter(Boolean)) {
    const [header, ...hunks] = file.split(/(?=^@@ -\d)/m);
    const path = header.match(/^--- a\/(.+)$/m)?.[1]?.trimEnd();
    if (
      !path ||
      !hunks.length ||
      /^(old mode|new mode|index .* (120000|160000)$)/m.test(header) ||
      file.includes("\uFFFD") ||
      redact(file) !== file
    ) {
      skipped++;
      continue;
    }
    const hash = createHash("sha256").update(file).digest("hex");
    let included = false;
    hunks.forEach((diff, i) => {
      const id = hash + "-" + i;
      blocks.push({ id, path, diff });
      if (selection.delete(id)) {
        patch += (included ? "" : header) + diff;
        included = true;
      }
    });
  }
  if (decision) {
    if (selection.size || !patch)
      throw Error("The selected changes are stale. Refresh and review again.");
    await git(
      cwd,
      [
        "apply",
        "--whitespace=nowarn",
        ...(prefix ? ["--directory=" + prefix] : []),
        decision.accept ? "--cached" : "--reverse",
        "-",
      ],
      patch,
    );
  }
  return { blocks, skipped };
}
