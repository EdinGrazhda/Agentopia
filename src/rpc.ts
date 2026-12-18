import { categories, accessModes } from "./core";
import { z } from "zod";
const id = z.string().max(4096),
  text = z.string().min(1).max(32000),
  name = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/);
export const schema = z
  .discriminatedUnion("op", [
    z.object({
      op: z.enum([
        "init",
        "fullscreen",
        "open",
        "pause",
        "refresh",
        "diff",
        "reviewGit",
        "commits",
        "branches",
        "pushes",
        "startCli",
        "stopCli",
        "startShell",
        "stopShell",
      ]),
    }),
    z.object({ op: z.enum(["new", "worktree"]), name }),
    z.object({
      op: z.enum(["resume", "interrupt", "switch", "removeSession"]),
      id,
    }),
    z.object({
      op: z.literal("add"),
      id: id.min(1),
      access: z.enum(accessModes),
    }),
    z.object({
      op: z.literal("answer"),
      id,
      accept: z.boolean(),
      answers: z.record(id, text).optional(),
    }),
    z.object({
      op: z.literal("stage"),
      id,
      role: id.optional(),
      stage: z.enum(["Completed", "Ready", "Backlog"]),
    }),
    z.object({
      op: z.literal("limit"),
      limit: z.number().int().min(1).max(8),
      budget: z.number().int().nonnegative(),
    }),
    z.object({ op: z.literal("files"), query: z.string().max(200) }),
    z.object({
      op: z.literal("reviewDecision"),
      ids: z
        .array(z.string().regex(/^[a-f0-9]{64}-\d+$/))
        .min(1)
        .max(50000),
      accept: z.boolean(),
    }),
    z.object({ op: z.literal("autoAccept"), enabled: z.boolean() }),
    z.object({ op: z.literal("permissions"), fullAccess: z.boolean() }),
    z.object({ op: z.literal("repaint"), shell: z.boolean().optional() }),
    z.object({
      op: z.literal("key"),
      shell: z.boolean().optional(),
      input: z.string().max(131072),
    }),
    z.object({
      op: z.literal("resize"),
      shell: z.boolean().optional(),
      cols: z.number().int().min(2).max(1000),
      rows: z.number().int().min(2).max(500),
    }),
    z.object({ op: z.literal("template"), text }),
    z.object({
      op: z.literal("route"),
      category: z.enum(categories),
      model: id,
      effort: id,
    }),
    z.object({
      op: z.literal("send"),
      queue: z.boolean(),
      text: z.string().max(32000),
      images: z
        .array(
          z
            .string()
            .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
            .max(7000000),
        )
        .max(4)
        .optional(),
      id,
      role: id,
      access: z.enum(accessModes).optional(),
      review: z.boolean(),
      backlog: z.boolean(),
      deps: z.array(id).max(100),
      model: id,
      effort: id,
    }),
  ])
  .and(z.object({ cwd: id.optional() }));
export type Action = z.infer<typeof schema>;
