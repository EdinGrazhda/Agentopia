import { createServer } from "node:http";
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
      // Replay two snapshots via the normal renderer channel without a paid turn.
      const fixture = await snap();
      const agent = {
        id: "child",
        kind: "native",
        parent: "main",
        name: "Scout",
        role: "Explorer",
        task: "Check parser",
        status: "testing",
      };
      fixture.state.people.push(agent);
      const event = (type, text, extra = {}) =>
        fixture.state.events.push({
          id: agent.id,
          seq: ++fixture.state.seq,
          time: Date.now(),
          project: cwd,
          turn: "current",
          type,
          text,
          ...extra,
        });
      event("started", "");
      event("command", "npm test", { item: "cmd", status: "testing" });
      const replay = () =>
        app.evaluate(
          ({ BrowserWindow }, value) =>
            BrowserWindow.getAllWindows()[0].webContents.send(
              "snapshot",
              value,
            ),
          fixture,
        );
      await replay();
      await page.locator(".agent-hit[data-kind=native]").click();
      const pipeline = page.getByRole("region", { name: "Work pipeline" });
      await pipeline.getByText("npm test", { exact: true }).first().waitFor();
      event("output", "Parser failed", { item: "cmd" });
      event("test", "npm test · failed · exit 1", { item: "cmd", exitCode: 1 });
      agent.status = "error";
      event("error", "Check failed");
      await replay();
      await pipeline
        .locator("summary")
        .filter({ hasText: "Tests · exit 1" })
        .click();
      await pipeline
        .locator("pre")
        .filter({ hasText: "Parser failed" })
        .waitFor();
      await page.getByLabel("Focus office agent").selectOption("main");
      await pipeline.waitFor({ state: "hidden" });
      console.log("Sprite selection and live pipeline replay verified");
      continue;
    }
    await button("Code Review").click();
    const toggle = page.getByRole("switch", { name: "Auto-Accept" });
    assert.equal(await toggle.isChecked(), false);
    await toggle.click();
    await page.locator(".review input:checked").waitFor();
    await toggle.click();
    await page.locator(".review input:not(:checked)").waitFor();
    const changed = page.locator(".compare .modified");
    await changed
      .locator("td:first-child")
      .getByText("Only perform read-only checks.")
      .waitFor();
    await changed
      .locator("td:last-child")
      .getByText("Preserve this modification.")
      .waitFor();
    await button("Accept").click();
    await page.getByText("No reviewable unstaged text changes.").waitFor();
    assert.equal(
      git("show", ":AGENTS.md").toString(),
      "Preserve this modification.",
    );
    writeFileSync(join(cwd, "AGENTS.md"), "Temporary change");
    await button("Refresh diff").click();
    await button("Reject").click();
    await page.getByText("No reviewable unstaged text changes.").waitFor();
    assert.equal(
      readFileSync(join(cwd, "AGENTS.md"), "utf8"),
      "Preserve this modification.",
    );
    git("restore", "--staged", "AGENTS.md");
    await button("Office").click();
    console.log(
      "Side-by-side Git review, decisions and Auto-Accept switch verified",
    );
    await button("Git").click();
    await page
      .locator(".log")
      .getByText(/Preserve this modification/)
      .waitFor();
    writeFileSync(join(cwd, "AGENTS.md"), "Updated while watching");
    await page
      .locator(".patch .added")
      .filter({ hasText: "Updated while watching" })
      .waitFor();
    writeFileSync(join(cwd, "AGENTS.md"), "Preserve this modification.");
    await button("Commits").click();
    const entries = page.locator(".git-entry");
    await entries
      .filter({ hasText: "initial" })
      .filter({ hasText: "Fixture" })
      .waitFor();
    await button("Pushes").click();
    await page.getByText("No pushes recorded in this checkout.").waitFor();
    const remote = temp();
    git("init", "--bare", "-q", remote);
    git("remote", "add", "origin", remote);
    git("push", "-q", "-u", "origin", "main");
    await entries
      .filter({ hasText: "origin/main" })
      .filter({ hasText: "initial" })
      .waitFor();
    git("branch", "feature/check");
    await button("Branches").click();
    await entries
      .filter({ hasText: "Current" })
      .filter({ hasText: "origin/main" })
      .waitFor();
    await entries.filter({ hasText: "feature/check" }).waitFor();
    await entries
      .filter({ hasText: "Remote" })
      .filter({ hasText: "origin/main" })
      .waitFor();
    await button("Changes").click();
    await page
      .locator(".patch .added")
      .filter({ hasText: "Preserve this modification" })
      .waitFor();
    console.log("Commits, live local push history and branches verified");
    await button("Preview").click();
    const address = page.getByLabel("Preview address");
    await address.fill("https://example.com");
    await button("Open preview").click();
    await page.getByText(/Enter a local HTTP/).waitFor();
    let message = "Preview ready";
    const server = createServer((_req, res) => res.end(message));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      await address.fill("127.0.0.1:" + server.address().port);
      await button("Open preview").click();
      const frame = page.frameLocator(".preview-frame");
      await frame.getByText(message).waitFor();
      message = "Preview refreshed";
      await page.getByTitle("Reload preview").click();
      await frame.getByText(message).waitFor();
      assert(await frame.locator("body").evaluate(() => !window.office));
    } finally {
      server.close();
    }
    console.log("Live Git and local preview verified");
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
