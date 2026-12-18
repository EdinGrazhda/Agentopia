import { describe, it, expect } from "vitest";
import { frameDecoder, redact, runtimeStatus } from "../src/runtime";

describe("Codex transport", () => {
  it("decodes complete lines without splitting a JSON frame", () => {
    const decoder = frameDecoder();
    expect(decoder('{"id":')).toEqual([]);
    expect(decoder('1}\n{"id":2}\n')).toEqual(['{"id":1}', '{"id":2}']);
  });

  it("rejects an unterminated frame beyond its configured bound", () => {
    expect(() => frameDecoder(4)("12345")).toThrow(/frame/i);
  });

  it("redacts common credentials before publication", () => {
    expect(
      redact(
        "Authorization: Bearer test12345\nOPENAI_API_KEY=sk-private-secret",
      ),
    ).not.toMatch(/test12345|private-secret/);
  });

  it("maps actual terminal states independently of animation", () => {
    expect(runtimeStatus("failed")).toBe("error");
    expect(runtimeStatus("interrupted")).toBe("interrupted");
    expect(runtimeStatus("inProgress")).toBe("thinking");
  });
});

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { Runtime } from "../src/runtime";
import type { Update } from "../src/types";

// This executable is a wire-protocol fixture. The desktop app ships no fake server.
const fixture = `#!/usr/bin/env node
const {createInterface} = require('node:readline');
const readline = createInterface({input: process.stdin});
const send = frame => process.stdout.write(JSON.stringify(frame) + '\\n');
const event = (method, params) => send({method, params});
const parent = 'main-thread';
const child = 'child-thread';
const turn = 'turn-one';
readline.on('line', line => {
  const {method, id, params, result} = JSON.parse(line);
  const respond = result => send({id, result});
  switch (method) {
    case 'initialize': respond({}); break;
    case 'thread/resume':
    case 'thread/start':
      if (process.env.AGENTOPIA_CAPTURE_ROUTING) {
        require('node:fs').writeFileSync('routing.json', JSON.stringify(params));
      }
      respond({thread:{id:parent,status:{type:'idle'}}, sandbox:{type:'readOnly',networkAccess:false}, approvalPolicy:'on-request', model: JSON.stringify({sandbox: params.sandbox, approvalPolicy: params.approvalPolicy}), reasoningEffort:'medium'}); break;
    case 'thread/read':
      respond({thread:{id:params.threadId, cwd: params.threadId === 'foreign-thread' ? '/' : process.cwd(), source:'appServer'}});
      break;
    case 'turn/start':
      if (params.input[0].text.startsWith('Policy ')) {
        const expected = params.input[0].text.slice(7);
        const policy = params.sandboxPolicy;
        const ok = expected==='full' ? policy?.type==='dangerFullAccess' && params.approvalPolicy==='never'
          : expected==='restore' ? policy?.type==='readOnly' && policy.networkAccess===false && params.approvalPolicy==='on-request'
          : policy===undefined && params.approvalPolicy===undefined;
        if (!ok) send({id,error:{message:'Unexpected turn permissions for '+expected}});
        else respond({turn:{id:turn}});
        break;
      }
      if (params.input[0].text === 'Check image' && !params.input.some(item => item.type === 'localImage' && item.path === '/tmp/example.png')) { send({id,error:{message:'Missing image input'}}); break; }
      if (params.input[0].text === 'Disconnect fixture') { process.exit(9); }
      respond({turn:{id:turn}});
      event('turn/started', {threadId:parent, turn:{id:turn,status:'inProgress'}});
      if(params.input[0].text.startsWith('Patch ')){
        const path=params.input[0].text.slice(6);
        event('item/started',{threadId:parent,turnId:turn,item:{id:'edit',type:'fileChange',changes:[{path,kind:{type:'add'},diff:'hello'}]}});
        send({id:'server-approval',method:'item/fileChange/requestApproval',params:{threadId:parent,turnId:turn,itemId:'edit'}});
        break;
      }
      event('item/completed', {threadId:parent,turnId:turn,item:{
        id:'collab-tool',type:'collabAgentToolCall',tool:'spawnAgent',prompt:'Check test results',
        receiverThreadIds:[child],agentsStates:{[child]:{status:'running',message:null}}
      }});
      event('item/completed',{threadId:child,turnId:'child-turn',item:{id:'reverse',type:'subAgentActivity',agentThreadId:parent,agentPath:'/root',kind:'completed'}});
      event('item/agentMessage/delta', {threadId:child,turnId:'child-turn',itemId:'child-text',delta:'Child output'});
      send({id:'server-approval',method:'item/commandExecution/requestApproval',params:{
        kind:'command',cwd:'/sandbox',threadId:parent,turnId:turn,itemId:'command',command:'printf verified'
      }});
      break;
    case 'turn/steer':
      send({id,error:{message:'Steering is unavailable'}});
      break;
    case 'turn/interrupt':
      respond({});
      event('turn/completed', {threadId:parent,turn:{id:turn,status:'interrupted'}});
      break;
    case 'thread/items/list':
      respond({data:[]});
      break;
    default:
      if (id === 'server-approval' && result?.decision === 'accept') {
        event('serverRequest/resolved', {threadId:parent,requestId:id});
        event('turn/completed', {threadId:parent,turn:{id:turn,status:'completed'}});
      }
  }
});
`;

describe("Codex stdio runtime", () => {
  let directory: string;
  let runtime: Runtime;
  let events: Update[];

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "agentopia-runtime-"));
    const path = join(directory, "codex-fixture");
    await writeFile(path, fixture, { mode: 0o700 });
    vi.stubEnv("AGENTOPIA_CODEX_BIN", path);
    vi.stubEnv("CODEX_HOME", directory);
    events = [];
    runtime = new Runtime(directory, (update) => events.push(update));
  });

  afterEach(async () => {
    runtime.close();
    vi.unstubAllEnvs();
    await rm(directory, { force: true, recursive: true });
  });

  it.each([false, true])(
    "routes only the main session to the installed coordinator (resume=%s)",
    async (resume) => {
      vi.stubEnv("AGENTOPIA_CAPTURE_ROUTING", "1");
      const { readFile } = await import("node:fs/promises");
      const start = async (role?: string) => {
        await runtime.start({
          role,
          resume: resume ? "main-thread" : undefined,
        });
        return JSON.parse(
          await readFile(join(directory, "routing.json"), "utf8"),
        );
      };
      expect((await start()).developerInstructions).toContain(
        "main project orchestrator",
      );
      await mkdir(join(directory, "agents"));
      await writeFile(
        join(directory, "agents", "master-orchestrator.toml"),
        'name="master-orchestrator"\ndescription="Coordinator"\ndeveloper_instructions="USE QUEUE"\nmodel="unexpected"\nsandbox_mode="read-only"',
      );
      await writeFile(
        join(directory, "agents", "worker.toml"),
        'name="worker"\ndescription="Worker"\ndeveloper_instructions="WORK ONLY"',
      );
      const main = await start();
      expect(main.developerInstructions).toContain("USE QUEUE");
      expect(main.model).toBeUndefined();
      expect(main.sandbox).toBeUndefined();
      expect((await start("worker")).developerInstructions).toBe(
        resume ? undefined : "WORK ONLY",
      );
      if (resume)
        expect(
          (await start("Resumed session")).developerInstructions,
        ).toBeUndefined();
    },
  );
  it.each([false, true])(
    "updates permissions on an attached session (resume=%s)",
    async (resume) => {
      const id = await runtime.start(resume ? { resume: "main-thread" } : {});
      await runtime.send(id, "Policy default");
      await runtime.send(id, "Policy full", undefined, undefined, [], true);
      await runtime.send(id, "Policy full", undefined, undefined, [], true);
      await runtime.send(id, "Policy restore");
      await runtime.send(id, "Policy default");
    },
  );
  it.each([
    ["workspace-write", false, "workspace-write"],
    ["workspace-write", true, "read-only"],
    ["read-only", false, "read-only"],
  ] as const)(
    "respects role %s and session readOnly=%s",
    async (mode, readOnly, sandbox) => {
      await mkdir(join(directory, "agents"));
      await writeFile(
        join(directory, "agents", "frontend.toml"),
        `name = "frontend"\ndescription = "Frontend"\nsandbox_mode = "${mode}"`,
      );
      await runtime.start({ role: "frontend", readOnly });
      await vi.waitFor(() =>
        expect(
          events.some((e) => e.model === JSON.stringify({ sandbox })),
        ).toBe(true),
      );
    },
  );
  it.each([
    ["read-only", "workspace-write", "read-only", true, "default"],
    ["workspace-write", "read-only", "workspace-write", true, "default"],
    ["full", "read-only", "workspace-write", false, "full"],
  ] as const)(
    "pins %s independently of role and project on start and resume",
    async (access, mode, sandbox, projectFull, policy) => {
      await mkdir(join(directory, "agents"));
      await writeFile(
        join(directory, "agents", "worker.toml"),
        `name = "worker"\ndescription = "Worker"\nsandbox_mode = "${mode}"`,
      );
      for (const resume of [undefined, "main-thread"]) {
        events.length = 0;
        const id = await runtime.start({ role: "worker", access, resume });
        await vi.waitFor(() =>
          expect(
            events.some((e) => e.model === JSON.stringify({ sandbox })),
          ).toBe(true),
        );
        await runtime.send(
          id,
          "Policy " + policy,
          undefined,
          undefined,
          [],
          projectFull,
        );
      }
    },
  );
  it("keeps read-only workers restricted with full access selected", async () => {
    const id = await runtime.start({ readOnly: true });
    await runtime.send(id, "Policy default", undefined, undefined, [], true);
    await vi.waitFor(() =>
      expect(
        events.some(
          (e) => e.model === JSON.stringify({ sandbox: "read-only" }),
        ),
      ).toBe(true),
    );
  });
  it("auto-accepts a complete local patch only when enabled", async () => {
    const thread = await runtime.start();
    expect(runtime.autoAccept).toBe(false);
    runtime.autoAccept = true;
    await runtime.send(thread, "Patch example.ts");
    await vi.waitFor(() =>
      expect(events.some((e) => e.type === "completed")).toBe(true),
    );
    expect(events.find((e) => e.approval)?.approval?.files?.[0].diff).toBe(
      "hello",
    );
  });
  it.each([
    ["Patch ../outside.ts", false, true],
    ["Patch local.ts", true, true],
    ["Patch local.ts", false, false],
    ["Run command", false, true],
  ] as const)(
    "keeps %s manual (readOnly=%s auto=%s)",
    async (prompt, readOnly, auto) => {
      const thread = await runtime.start({ readOnly });
      runtime.autoAccept = auto;
      await runtime.send(thread, prompt);
      const key = await vi.waitFor(() => {
        const request = events.find((e) => e.approval);
        expect(request).toBeDefined();
        return request!.approval!.key;
      });
      await runtime.answer(key, false);
      expect(events.some((e) => e.type === "completed")).toBe(false);
    },
  );

  it("streams native child output and handles one-time approvals", async () => {
    const thread = await runtime.start();
    await runtime.send(thread, "Run a fixture");
    const observed = await vi.waitFor(() => {
      const approval = events.find(
        (event) => event.type === "approval",
      )?.approval;
      expect(approval?.action).toContain("printf verified");
      expect(approval?.action).toContain("/sandbox");
      return approval!;
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        id: "child-thread",
        type: "child",
        child: expect.objectContaining({ parent: thread }),
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        id: "child-thread",
        type: "delta",
        text: "Child output",
      }),
    );
    expect(events.some((e) => e.id === thread && e.child)).toBe(false);
    await expect(runtime.send("child-thread", "Follow-up")).rejects.toThrow(
      /read-only/,
    );
    await runtime.answer(observed.key, true);
    await vi.waitFor(() =>
      expect(events.some((event) => event.status === "completed")).toBe(true),
    );
    await expect(runtime.answer(observed.key, true)).rejects.toThrow(
      /already closed/,
    );
  });

  it("sends pasted images as local image inputs", async () => {
    const thread = await runtime.start();
    await expect(
      runtime.send(thread, "Check image", undefined, undefined, [
        "/tmp/example.png",
      ]),
    ).resolves.toBeUndefined();
  });

  it("rejects cross-project resume before loading a thread", async () => {
    await expect(runtime.start({ resume: "foreign-thread" })).rejects.toThrow(
      /another project/,
    );
  });

  it("reports a disconnected process and leaves sessions eligible for an explicit resume", async () => {
    const thread = await runtime.start();
    await expect(runtime.send(thread, "Disconnect fixture")).rejects.toThrow(
      /exited/,
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        id: thread,
        type: "disconnected",
        status: "error",
      }),
    );
    await expect(runtime.send(thread, "Follow-up")).rejects.toThrow(/Resume/);
    runtime.close();
  });

  it("surfaces RPC errors and can interrupt the active turn afterwards", async () => {
    const thread = await runtime.start();
    await runtime.send(thread, "Run a fixture");
    await vi.waitFor(() =>
      expect(events.some((event) => event.type === "started")).toBe(true),
    );
    await expect(runtime.send(thread, "Steer the active turn")).rejects.toThrow(
      "Steering is unavailable",
    );
    await runtime.interrupt(thread);
    await vi.waitFor(() =>
      expect(events.some((event) => event.status === "interrupted")).toBe(true),
    );
    const observedCount = events.length;
    runtime.close();
    await expect(runtime.start()).rejects.toThrow("closed");
    expect(events).toHaveLength(observedCount);
  });
});
