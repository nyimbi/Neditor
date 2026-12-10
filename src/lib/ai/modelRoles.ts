import type { ProviderKind } from "../ipc/ai.js";
import type { LocalModel, LocalModelCapability } from "../ipc/localModels.js";

export type Role =
  | "writing"
  | "fast"
  | "ghost"
  | "agent"
  | "vision"
  | "embedding"
  | "assetEmbedding"
  | "tracer";

export interface RoleChoice {
  provider: ProviderKind;
  endpoint: string | null;
  model: string;
}

export type TracerProfile = "llamacppPatched" | "llamacppStock" | "ollama" | "vllm";

export interface TracerChoice extends RoleChoice {
  profile: TracerProfile;
}

export type ModelRoles = Partial<Record<Exclude<Role, "tracer">, RoleChoice>> & {
  tracer?: TracerChoice;
};

const ROLE_NAMES: Role[] = [
  "writing",
  "fast",
  "ghost",
  "agent",
  "vision",
  "embedding",
  "assetEmbedding",
  "tracer",
];

const PROVIDER_KINDS: ProviderKind[] = ["anthropic", "openai", "openaiCompatible", "gemini", "ollama"];

const TRACER_PROFILES: TracerProfile[] = ["llamacppPatched", "llamacppStock", "ollama", "vllm"];

const LOCAL_ONLY_ROLES: ReadonlySet<Role> = new Set(["ghost", "embedding", "assetEmbedding"]);

const REQUIRED_CAPABILITIES: Record<Role, LocalModelCapability[]> = {
  writing: ["completion"],
  fast: ["completion"],
  ghost: ["completion"],
  agent: ["completion", "tools"],
  vision: ["completion", "vision"],
  embedding: ["embedding"],
  assetEmbedding: ["embedding"],
  tracer: ["vision"],
};

const NAMED_DEFAULTS: Partial<Record<Role, string>> = {
  embedding: "embeddinggemma-2:270m",
  assetEmbedding: "embeddinggemma-2:440m",
};

export function isLocalOnlyRole(role: Role): boolean {
  return LOCAL_ONLY_ROLES.has(role);
}

export function eligible(
  model: LocalModel,
  role: Role,
): { ok: true } | { ok: false; reason: string } {
  for (const capability of REQUIRED_CAPABILITIES[role]) {
    if (!model.capabilities.includes(capability)) {
      return {
        ok: false,
        reason: `Model lacks the ${capability} capability required for the ${role} role.`,
      };
    }
  }
  if (model.health !== "ok") {
    return {
      ok: false,
      reason:
        typeof model.health === "object"
          ? `Model probe failed: ${model.health.error}`
          : `Model health is ${model.health}; probe it before assigning the ${role} role.`,
    };
  }
  if (LOCAL_ONLY_ROLES.has(role) && model.remoteHost !== null) {
    return {
      ok: false,
      reason: `Cloud model sends text to ${model.remoteHost}; the ${role} role must be local.`,
    };
  }
  return { ok: true };
}

function isLoopbackEndpoint(endpoint: string | null): boolean {
  if (!endpoint) return false;
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === "localhost" || host === "::1" || host.startsWith("127.");
  } catch {
    return false;
  }
}

function findModel(
  models: LocalModel[],
  choice: RoleChoice,
): LocalModel | undefined {
  const candidates = models.filter((model) => model.name === choice.model);
  if (choice.endpoint) {
    return candidates.find((model) => model.runtimeId === choice.endpoint) ?? candidates[0];
  }
  return candidates[0];
}

function resolveExplicit(
  choice: RoleChoice,
  role: Role,
  models: LocalModel[],
): RoleChoice | null {
  const model = findModel(models, choice);
  if (model) {
    if (!eligible(model, role).ok) return null;
    return { ...choice, endpoint: choice.endpoint ?? model.runtimeId };
  }
  if (choice.provider !== "ollama") {
    if (LOCAL_ONLY_ROLES.has(role) && !isLoopbackEndpoint(choice.endpoint)) return null;
    return { ...choice };
  }
  return null;
}

export function resolveRole(
  roles: ModelRoles,
  role: "tracer",
  models: LocalModel[],
): TracerChoice | null;
export function resolveRole(
  roles: ModelRoles,
  role: Exclude<Role, "tracer">,
  models: LocalModel[],
): RoleChoice | null;
export function resolveRole(
  roles: ModelRoles,
  role: Role,
  models: LocalModel[],
): RoleChoice | null {
  const explicit = roles[role];
  if (explicit) {
    const resolved = resolveExplicit(explicit, role, models);
    if (resolved) {
      return role === "tracer"
        ? { ...resolved, ...(explicit as TracerChoice) }
        : resolved;
    }
  }
  if (role === "fast" && roles.writing) {
    const resolved = resolveExplicit(roles.writing, "fast", models);
    if (resolved) return resolved;
  }
  const defaultName = NAMED_DEFAULTS[role];
  if (defaultName) {
    const model = models.find((candidate) => candidate.name === defaultName);
    if (model && eligible(model, role).ok) {
      return { provider: "ollama", endpoint: model.runtimeId, model: model.name };
    }
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeChoice(value: unknown): RoleChoice | null {
  if (!isRecord(value)) return null;
  const provider = value.provider;
  if (typeof provider !== "string" || !(PROVIDER_KINDS as string[]).includes(provider)) {
    return null;
  }
  const model = typeof value.model === "string" ? value.model.trim() : "";
  if (!model) return null;
  let endpoint: string | null = null;
  if (value.endpoint !== undefined && value.endpoint !== null) {
    if (typeof value.endpoint !== "string") return null;
    endpoint = value.endpoint.trim() || null;
  }
  return { provider: provider as ProviderKind, endpoint, model };
}

export function normalizeModelRoles(value: unknown): ModelRoles {
  if (!isRecord(value)) return {};
  const roles: ModelRoles = {};
  for (const role of ROLE_NAMES) {
    if (!(role in value)) continue;
    const choice = normalizeChoice(value[role]);
    if (!choice) continue;
    if (role === "tracer") {
      const profile = isRecord(value[role]) ? value[role].profile : undefined;
      if (typeof profile !== "string" || !(TRACER_PROFILES as string[]).includes(profile)) {
        continue;
      }
      roles.tracer = { ...choice, profile: profile as TracerProfile };
    } else {
      roles[role] = choice;
    }
  }
  return roles;
}
