import { Runtime } from "../src/runtime";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
async function run() {
  const dir = mkdtempSync(join(tmpdir(), "agentopia-live-"));
  let id = "",
    child = false;
  let done!: () => void;
  const complete = new Promise<void>((r) => (done = r));
  const r = new Runtime(dir, (u) => {
    if (u.child) child = true;
    if (u.type !== "delta")
      console.log(
        u.id === id ? "main" : "other",
        u.type,
        u.status || "",
        u.type === "error"
          ? u.text?.slice(0, 240)
          : u.type === "message" && u.text?.includes("ORBIT")
            ? "ORBIT"
            : "",
      );
    if (u.approval) void r.answer(u.approval.key, false);
    if (
      id === u.id &&
      ["error", "completed", "interrupted"].includes(u.status || "")
    )
      done();
  });
  try {
    const c = await r.catalog();
    console.log(
      "counts",
      c.agents.length,
      c.models.length,
      c.skills.length,
      c.servers.length,
    );
    id = await r.start({ readOnly: true });
    await r.send(
      id,
      "This is a read-only integration test. Please use one native explorer subagent to respond with the word ORBIT, wait for its reply and then repeat it. Do not use shell, web, files or external services. No changes.",
    );
    await complete;
    console.log("observed child", child);
  } finally {
    r.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
