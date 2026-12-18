import { _electron as electron } from "playwright";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "agentopia-e2e-")),
  profile = mkdtempSync(join(tmpdir(), "agentopia-profile-"));
const live = process.argv.includes("--live");
let app, page;
async function launch() {
  app = await electron.launch({
    executablePath: process.env.AGENTOPIA_PACKAGE,
    args: [
      ...(process.env.AGENTOPIA_PACKAGE ? [] : ["."]),
      dir,
      "--user-data-dir=" + profile,
    ],
    chromiumSandbox: true,
    timeout: 20000,
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => console.error("UI", e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 140));
  });
  page.setDefaultTimeout(15000);
  await page.locator(".agentopia-floor canvas").first().waitFor();
  await until((x) => x.catalog);
}
const snap = () => page.evaluate(() => window.office.call({ op: "init" }));
async function until(check) {
  for (let i = 0; i < 500; i++) {
    const x = await snap();
    if (check(x)) return;
    if (i % 50 === 0)
      console.log(
        "waiting",
        x.info,
        x.state.jobs.map((j) => j.stage),
        await page.locator(".alert").allTextContents(),
      );
    await new Promise((r) => setTimeout(r, 300));
  }
  throw Error("Condition timed out");
}
async function send(prompt) {
  await page.getByLabel("Prompt", { exact: true }).fill(prompt);
  await page.getByTitle("Send", { exact: true }).click();
}
async function waitJobs(count) {
  await until(
    ({ state: s }) =>
      s.jobs.length >= count &&
      s.jobs.every((j) => ["Completed", "Failed", "Blocked"].includes(j.stage)),
  );
  const s = (await snap()).state;
  console.log(
    "jobs",
    s.jobs.map((j) => j.stage),
    "people",
    s.people.map((p) => [p.kind, p.status]),
    "types",
    [...new Set(s.events.map((e) => e.type))],
  );
  for (const e of s.events.filter((e) => e.type === "error"))
    console.log(e.text?.slice(0, 200));
  assert(s.jobs.every((j) => j.stage === "Completed"));
  return s;
}
try {
  writeFileSync(join(dir, "welcome.tsx"), "export default 1;");
  await launch();
  const first = await snap();
  assert.equal(first.state.cwd, dir);
  console.log(
    "agents",
    first.catalog.agents.length,
    "skills",
    first.catalog.skills.length,
  );
  assert(
    await page.evaluate(
      () =>
        typeof window.require === "undefined" &&
        typeof window.process === "undefined",
    ),
  );
  const prompt = page.getByLabel("Prompt", { exact: true });
  await prompt.fill("Please inspect @wel");
  await page.getByRole("option", { name: "welcome.tsx" }).click();
  assert.equal(await prompt.inputValue(), "Please inspect @welcome.tsx ");
  await prompt.evaluate((el) => {
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    const data = new DataTransfer();
    data.items.add(new File([bytes], "clip.png", { type: "image/png" }));
    el.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  });
  await page.getByAltText("Pasted image 1").waitFor();
  await page.getByLabel("Remove image 1").click();
  await prompt.fill("");
  await page.screenshot({ path: "/tmp/agentopia-start.png" });
  await page.locator("nav").getByText("Agents", { exact: true }).click();
  await page.locator(".row").first().waitFor();
  const agents = page.locator("nav").getByText("Agents", { exact: true });
  const role =
    first.catalog.agents.find((a) => a.sandbox === "read-only") ??
    first.catalog.agents[0];
  const permissions = page.getByLabel("Permissions for " + role.name, {
    exact: true,
  });
  const row = page.locator(".row").filter({ has: permissions });
  const remove = async (count) => {
    await page.getByRole("button", { name: "Remove session" }).click();
    await until(({ state }) => state.people.length === count);
  };
  for (const agent of first.catalog.agents) {
    const picker = page.getByLabel("Permissions for " + agent.name, {
      exact: true,
    });
    assert.equal(await picker.inputValue(), agent.sandbox ?? "read-only");
    assert.equal(await picker.locator("option").count(), 3);
  }
  const checkDescription = async (mode, pattern) => {
    await permissions.selectOption(mode);
    const description = page.locator(
      "#" + (await permissions.getAttribute("aria-describedby")),
    );
    assert(await description.isVisible());
    assert.match(await description.innerText(), pattern);
  };
  await checkDescription("workspace-write", /edit project files/);
  await checkDescription("read-only", /cannot change files/);
  await row.getByText("Add agent").click();
  await prompt.fill("Draft edit");
  await page.getByText("New editable session").click();
  await page.getByText("Independent · workspace edits").waitFor();
  assert.equal(await prompt.inputValue(), "Draft edit");
  const { state } = await snap();
  assert.equal(state.jobs.length, 0);
  assert.equal(state.people[1].readOnly, true);
  assert.equal(state.people[2].readOnly, false);
  assert.equal(state.people[2].access, "workspace-write");
  assert.equal(state.people[1].role, state.people[2].role);
  await remove(2);
  await page.getByLabel("Focus office agent").selectOption(state.people[1].id);
  await remove(1);
  await agents.click();
  await checkDescription("full", /outside this project/);
  await row.getByText("Add agent").click();
  await page.getByText("Independent · full access").waitFor();
  assert.equal((await snap()).state.people[1].access, "full");
  assert(!(await snap()).state.fullAccess);
  await remove(1);
  await page.locator("nav").getByText("Office", { exact: true }).click();
  if (live) {
    await send(
      "Read-only integration test. Delegate to one native explorer subagent, ask it to reply only ORBIT, wait for it and repeat its answer. Do not run commands, use files, web or other services.",
    );
    const sprite = page.locator(".agent-hit[data-kind=native]").first();
    await page
      .locator(".agent-hit[data-kind=native][data-pose=walking]")
      .first()
      .waitFor({ state: "attached", timeout: 90000 });
    const start = await sprite.boundingBox();
    await page.waitForFunction((start) => {
      const box = document
        .querySelector(".agent-hit[data-kind=native]")
        .getBoundingClientRect();
      return Math.hypot(box.x - start.x, box.y - start.y) > 18;
    }, start);
    await page.screenshot({ path: "/tmp/agentopia-moving.png" });
    console.log("Observed moving native sprite");
    const s = await waitJobs(1);
    const sub = s.people.find((p) => p.kind === "native");
    assert(
      sub && s.events.some((e) => e.id === sub.id && e.text?.includes("ORBIT")),
    );
    await sprite.click({ timeout: 30000 });
    await until((asyncState) =>
      asyncState.state.people.some((a) => a.id === sub.id),
    );
    assert.equal(
      await page.getByLabel("Focus office agent").inputValue(),
      sub.id,
    );
    await page.locator(".log").getByText(/ORBIT/).first().waitFor();
    await page.screenshot({ path: "/tmp/agentopia-native.png" });
    await send("Reply with just LUNAR. No tools, web, files or delegation.");
    const relay = await waitJobs(2);
    await until((x) =>
      x.state.events.some(
        (e) =>
          e.id === sub.id && e.type === "message" && e.text.includes("LUNAR"),
      ),
    );
    for (const role of ["frontend-developer", "backend-developer"]) {
      await page.locator("nav").getByText("Workflows").click();
      await page.getByLabel("Assignee").selectOption(role);
      await page
        .getByLabel("Permissions for " + role)
        .selectOption("read-only");
      await page
        .getByLabel("Prompt", { exact: true })
        .fill(
          "Read-only test. Reply only with READY. Do not run tools or delegate.",
        );
      await page.getByText("Queue task", { exact: true }).click();
      await page.locator(".board").waitFor();
    }
    await page.locator("nav").getByText("Office", { exact: true }).click();
    await page.screenshot({ path: "/tmp/agentopia-parallel.png" });
    const finish = await waitJobs(4);
    const workers = finish.people.filter((p) => p.kind === "worker");
    assert.equal(workers.length, 2);
    assert(
      Math.max(...workers.map((p) => p.started)) <
        Math.min(...workers.map((p) => p.end)),
    );
  } else {
    await agents.click();
    assert.equal(await permissions.inputValue(), role.sandbox ?? "read-only");
    await permissions.selectOption("full");
    await row.getByText("Assign").click();
    assert.equal(await permissions.inputValue(), "full");
    await page.getByLabel("Assignee").selectOption("");
    await page.getByLabel("Assignee").selectOption(role.name);
    assert.equal(await permissions.inputValue(), role.sandbox ?? "read-only");
    await checkDescription("read-only", /cannot change files/);
    await checkDescription("full", /outside this project/);
    await checkDescription("workspace-write", /edit project files/);
    await prompt.fill("Backlog persistence check");
    await page.getByText("Backlog", { exact: true }).click();
    await page.locator(".card").waitFor();
  }
  await app.close();
  await launch();
  assert.equal((await snap()).state.jobs.length, live ? 4 : 1);
  if (!live) {
    const job = (await snap()).state.jobs[0];
    assert.equal(job.access, "workspace-write");
    assert.equal(job.readOnly, false);
  }
  if (live) {
    await send("Reply only RESUMED. No tools or delegation.");
    const final = await waitJobs(5);
    assert(
      final.events.some(
        (e) => e.type === "message" && e.text?.includes("RESUMED"),
      ),
    );
  }
  console.log("Restart verified");
  if (process.argv.includes("--approval")) {
    await send(
      'Integration test for showing the approval dialog. Please request explicit sandbox escalation for exactly the command pwd with justification "Test approval for pwd" using require_escalated, once. If not supported report that. Do not run other commands, change files, or delegate.',
    );
    await until((x) => x.state.pending.length || x.state.jobs[5]?.end);
    const x = await snap();
    if (x.state.pending.length) {
      await page.locator("nav").getByText("Approvals").click();
      await page.screenshot({ path: "/tmp/agentopia-approval.png" });
      await page.getByText("Decline", { exact: true }).first().click();
      await until((x) => x.state.pending.length === 0);
      console.log("Live request declined");
    } else throw Error("No live request emitted");
    await waitJobs(6);
  }
} finally {
  await app?.close();
}
