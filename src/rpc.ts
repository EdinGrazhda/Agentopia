import { categories } from "./core";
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
        "startCli",
        "stopCli",
        "repaint",
      ]),
    }),
    z.object({ op: z.enum(["new", "worktree"]), name }),
    z.object({ op: z.enum(["resume", "interrupt", "switch"]), id }),
    z.object({ op: z.literal("add"), id: id.min(1), readOnly: z.boolean() }),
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
    z.object({ op: z.literal("key"), input: z.string().max(131072) }),
    z.object({
      op: z.literal("resize"),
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
      text,
      id,
      role: id,
      readOnly: z.boolean(),
      review: z.boolean(),
      backlog: z.boolean(),
      deps: z.array(id).max(100),
      model: id,
      effort: id,
    }),
  ])
  .and(z.object({ cwd: id.optional() }));
export type Action = z.infer<typeof schema>;
