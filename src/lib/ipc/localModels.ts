import type { Role } from "./ai.js";

export type { Role };

export interface RecommendedModel {
  name: string;
  role: Role;
  sizeBytes: number;
  licence: string;
  checkedOn: string;
}

export type LocalModelCapability =
  | "completion"
  | "vision"
  | "embedding"
  | "tools"
  | "thinking"
  | "insert";

export type LocalModelHealth = "untested" | "ok" | { error: string };

export type RuntimeKind =
  | "ollama"
  | "omlx"
  | "unsloth"
  | "strata"
  | "llamaCpp"
  | "vllm"
  | "lmStudio"
  | "generic";

export interface RuntimeInfo {
  id: string;
  kind: RuntimeKind;
  base: string;
  version: string | null;
  enabled: boolean;
}

export interface PullEvent {
  status: string;
  total: number | null;
  completed: number | null;
}

export interface LocalModel {
  runtimeId: string;
  name: string;
  digest: string;
  sizeBytes: number;
  capabilities: LocalModelCapability[];
  contextLength: number | null;
  embeddingLength: number | null;
  remoteHost: string | null;
  loaded: boolean;
  vramBytes: number;
  health: LocalModelHealth;
}
