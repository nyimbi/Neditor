export type LocalModelCapability =
  | "completion"
  | "vision"
  | "embedding"
  | "tools"
  | "thinking"
  | "insert";

export type LocalModelHealth = "untested" | "ok" | { error: string };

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
