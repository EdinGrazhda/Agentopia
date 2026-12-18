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
      const togglePipeline = pipeline.getByRole("button", {
        name: "Work pipeline",
      });
      assert.equal(await togglePipeline.getAttribute("aria-expanded"), "false");
      assert.equal(await pipeline.locator("ol").isVisible(), false);
      await togglePipeline.click();
      await pipeline.getByText("npm test", { exact: true }).first().waitFor();
      await togglePipeline.click();
      await pipeline.locator("ol").waitFor({ state: "hidden" });
      event("output", "Parser failed", { item: "cmd" });
      event("test", "npm test · failed · exit 1", { item: "cmd", exitCode: 1 });
      agent.status = "error";
      event("error", "Check failed");
      await replay();
      await page
        .locator("aside .warn")
        .filter({ hasText: "error" })
        .first()
        .waitFor();
      assert.equal(await togglePipeline.getAttribute("aria-expanded"), "false");
      await togglePipeline.press("Enter");
      await pipeline
        .locator("summary")
        .filter({ hasText: "Tests · exit 1" })
        .click();
      await pipeline
        .locator("pre")
        .filter({ hasText: "Parser failed" })
        .waitFor();
      await togglePipeline.click();
      await togglePipeline.click();
      assert(
        await pipeline
          .locator("pre")
          .filter({ hasText: "Parser failed" })
          .isVisible(),
      );
      await page.getByLabel("Focus office agent").selectOption("main");
      await pipeline.waitFor({ state: "hidden" });
      console.log("Sprite selection and live pipeline replay verified");
      const roles = [
        "api-designer",
        "backend-developer",
        "code-reviewer",
        "database-optimizer",
        "debugger",
        "devops-engineer",
        "docker-expert",
        "frontend-developer",
        "fullstack-developer",
        "anti-ui-slop-reviewer",
        "javascript-pro",
        "laravel-specialist",
        "node-specialist",
        "performance-engineer",
        "php-pro",
        "python-pro",
        "react-specialist",
        "refactoring-specialist",
        "security-auditor",
        "sql-pro",
        "test-automator",
        "typescript-pro",
        "ui-designer",
      ];
      fixture.state.people = [
        fixture.state.people[0],
        ...roles.map((role) => ({
          id: role,
          name: role,
          kind: "worker",
          role,
          status: "available",
          task: "",
        })),
      ];
      await replay();
      const floor = page.getByLabel("Office floor");
      await floor.waitFor();
      assert.equal(await floor.locator("option").count(), 2);
      const all = new Set();
      for (const level of ["0", "1"]) {
        await floor.selectOption(level);
        await page.locator(".agent-hit[data-pose]").first().waitFor();
        for (const name of await page
          .locator(".agent-hit")
          .evaluateAll((nodes) =>
            nodes.map((n) => n.getAttribute("aria-label")),
          ))
          all.add(name);
      }
      assert.equal(all.size, 24);
      await page.screenshot({ path: "/tmp/agentopia-floor2.png" });
      await page.getByLabel("Focus office agent").selectOption("main");
      await page.locator(".agent-hit[data-kind=main]").waitFor();
      assert.equal(await floor.inputValue(), "0");
      await page.getByLabel("Focus office agent").selectOption("python-pro");
      await page
        .locator('.agent-hit[aria-label="Select python-pro"]')
        .waitFor();
      assert.equal(await floor.inputValue(), "1");
      fixture.state.people = fixture.state.people.slice(0, 2);
      await replay();
      await floor.waitFor({ state: "hidden" });
      console.log(
        "24 seats, floor switching, agent focus and floor removal verified",
      );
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
    writeFileSync(join(cwd, "index.html"), "<p>Shell server online</p>");
    await button("Terminal").click();
    const shell = page.locator(".xterm-rows");
    await shell.waitFor();
    await page.locator(".xterm-helper-textarea").focus();
    await page.keyboard.type(
      "printf 'project=%s\\n' $PWD; python3 -u -m http.server 0 --bind 127.0.0.1",
    );
    await page.keyboard.press("Enter");
    await shell
      .getByText(/Serving HTTP on/)
      .first()
      .waitFor();
    assert((await shell.textContent()).includes("project=" + cwd));
    const port = (await shell.textContent()).match(/port (\d+)/)[1];
    await page.getByLabel("Preview address").waitFor();
    assert.equal(
      await page.getByLabel("Preview address").inputValue(),
      "http://127.0.0.1:" + port,
    );
    await page
      .frameLocator(".preview-frame")
      .getByText("Shell server online")
      .waitFor();
    await button("Terminal").click();
    await page.locator(".xterm-helper-textarea").focus();
    await page.keyboard.press("Control+c");
    await shell
      .getByText(/Keyboard interrupt/)
      .first()
      .waitFor();
    await button("End terminal").click();
    await button("Open terminal").waitFor();
    console.log("Project terminal, server preview and Ctrl+C verified");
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
      await frame
        .locator("body")
        .evaluate((el) => (el.dataset.keep = "loaded"));
      const size = async (width, height) => {
        await app.evaluate(
          ({ BrowserWindow }, bounds) =>
            BrowserWindow.getAllWindows()[0].setContentSize(...bounds),
          [width, height],
        );
        await page.waitForFunction((w) => innerWidth === w, width);
        const office = await page.locator(".center").boundingBox();
        const website = await page.locator(".preview-frame").boundingBox();
        assert(office.width >= 440 && office.height >= 350);
        assert(
          website.x >= office.x + office.width - 1 &&
            website.height >= height - 110,
        );
        assert(
          await page
            .locator(".preview-bar")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        );
        return website.width;
      };
      await button("Conversation").click();
      const wide = await size(1920, 960);
      await page.screenshot({ path: "/tmp/agentopia-wide.png" });
      const handle = page.getByRole("separator", {
        name: "Resize office and preview",
      });
      await handle.press("ArrowLeft");
      assert((await page.locator(".preview-frame").boundingBox()).width > wide);
      await handle.dblclick();
      await size(1024, 690);
      await page.screenshot({ path: "/tmp/agentopia-narrow.png" });
      await page.getByTitle("Expand preview").click();
      assert(
        (await page.locator(".preview-frame").boundingBox()).width >= 1020,
      );
      await page.getByTitle("Restore split view").click();
      await page.getByTitle("Toggle inspector").click();
      await page.locator("aside").waitFor();
      await page.getByTitle("Close inspector").click();
      assert.equal(
        await frame.locator("body").getAttribute("data-keep"),
        "loaded",
      );
      await size(1500, 970);
      message = "Preview refreshed";
      await page.getByTitle("Reload preview").click();
      await frame.getByText(message).waitFor();
      assert(await frame.locator("body").evaluate(() => !window.office));
    } finally {
      server.close();
    }
    await page.getByTitle("Close preview").click();
    await page.locator("aside").waitFor();
    console.log("Live Git and split preview verified");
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
