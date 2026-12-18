export type Person = {
  coffee?: boolean;
  meeting?: string;
  id: string;
  name: string;
  role: string;
  status: string;
  task: string;
  parent?: string;
  kind: "main" | "native" | "worker";
  model?: string;
  effort?: string;
  tokens?: number;
  started?: number;
};
export type Definition = {
  sandbox?: "read-only" | "workspace-write";
  name: string;
  description: string;
  model?: string;
  effort?: string;
};
export type Update = {
  meeting?: boolean;
  participants?: string[];
  id: string;
  type: string;
  text?: string;
  status?: string;
  turn?: string;
  item?: string;
  exitCode?: number;
  aggregated?: boolean;
  child?: Partial<Person>;
  model?: string;
  effort?: string;
  tokens?: number;
  approval?: Approval;
};
export type Approval = {
  key: string;
  action: string;
  files?: import("../protocol/v2/FileUpdateChange").FileUpdateChange[];
  canAccept?: boolean;
  questions?: { id: string; question: string; options?: string[] }[];
};
export type Catalog = {
  agents: Definition[];
  skills: { name: string; description: string; enabled: boolean }[];
  servers: { name: string; status: string; tools: string[] }[];
  models: { name: string; efforts: string[] }[];
  history: { id: string; title: string }[];
};
