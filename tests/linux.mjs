import { _electron as electron } from "playwright";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const temp = () => mkdtempSync(join(tmpdir(), "agentopia-linux-"));
const cwd = temp();
const git = (...args) => execFileSync("git", args, { cwd });
git("init", "-q", "-b", "main");
writeFileSync(join(cwd, "AGENTS.md"), "Only perform read-only checks.");
git("add", "AGENTS.md");
git(
  "-c",
  "user.email=fixture@example.invalid",
  "-c",
  "user.name=Fixture",
  "commit",
  "-qm",
  "initial",
);
writeFileSync(join(cwd, "AGENTS.md"), "Preserve this modification.");
for (const missing of [false, true]) {
  const executablePath = process.env.AGENTOPIA_PACKAGE;
  const app = await electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ["."]), cwd, "--user-data-dir=" + temp()],
    chromiumSandbox: true,
    env: {
      ...process.env,
      ...(missing
        ? { AGENTOPIA_CODEX_BIN: "/missing/agentopia-test-codex" }
        : {}),
    },
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(18000);
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    page.on("pageerror", (e) => console.log("error", e.message));
    await page.locator(".agentopia-floor canvas").first().waitFor();
    const snap = () => page.evaluate(() => window.office.call({ op: "init" }));
    assert.equal((await snap()).state.cwd, cwd);
    if (missing) {
      await page
        .getByLabel("Prompt", { exact: true })
        .fill("Launch failure check");
      await page.getByTitle("Send", { exact: true }).click();
      await page.locator(".log .warn").first().waitFor();
      assert.equal((await snap()).state.jobs[0].stage, "Failed");
      console.log("Actual launch failure visible");
      continue;
    }
    await button("Git").click();
    await page
      .locator(".log")
      .getByText(/Preserve this modification/)
      .waitFor();
    await button("CLI").click();
    await button("Launch Codex CLI").click();
    await page
      .locator(".xterm-rows")
      .getByText(/Codex|trust|directory|folder/i)
      .first()
      .waitFor();
    await page.screenshot({ path: "/tmp/agentopia-cli.png" });
    assert.equal((await snap()).cli, true);
    await button("End CLI session").click();
    await button("Launch Codex CLI").waitFor();
    console.log("PTY startup and cleanup verified");
    await page.locator("nav").getByText("Settings").click();
    await page.getByPlaceholder("Folder or branch name").fill("parallel");
    await button("Create worktree").click();
    await page
      .locator("header")
      .getByText(/agentopia\/parallel/)
      .waitFor();
    const second = await snap();
    assert.notEqual(second.state.cwd, cwd);
    assert.equal(
      readFileSync(join(second.state.cwd, "AGENTS.md"), "utf8"),
      "Only perform read-only checks.",
    );
    assert.equal(
      readFileSync(join(cwd, "AGENTS.md"), "utf8"),
      "Preserve this modification.",
    );
    assert(
      await page.evaluate(
        async (cwd) =>
          window.office.call({ op: "pause", cwd }).then(
            () => false,
            () => true,
          ),
        cwd,
      ),
    );
    console.log(
      "Git diff, branch isolation, stale project IPC refusal verified",
    );
  } finally {
    await app.close();
  }
}
