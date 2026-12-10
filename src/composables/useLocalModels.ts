import { ref } from "vue";
import { Channel, invoke } from "@tauri-apps/api/core";
import type { LocalModel, LocalModelHealth, PullEvent, RecommendedModel, RuntimeInfo, RuntimeKind } from "../lib/ipc/localModels";
import { toIpcError } from "../lib/ipc/error";
import {
  eligible,
  resolveRole,
  type ModelRoles,
  type Role,
  type TracerProfile,
} from "../lib/ai/modelRoles";
import { useDocumentsStore } from "../stores/documents";

export const ROLE_NAMES: Role[] = [
  "writing",
  "fast",
  "ghost",
  "agent",
  "vision",
  "embedding",
  "assetEmbedding",
  "tracer",
];

const ROLE_LABELS: Record<Role, string> = {
  writing: "Writing",
  fast: "Fast",
  ghost: "Ghost",
  agent: "Agent",
  vision: "Vision",
  embedding: "Embedding",
  assetEmbedding: "Asset embedding",
  tracer: "Tracer",
};

interface ProbeHealth {
  ok: boolean;
  error: string | null;
  output: string | null;
}

export function useLocalModels() {
  const store = useDocumentsStore();
  const models = ref<LocalModel[]>([]);
  const loading = ref(false);
  const unavailable = ref(false);
  const probingName = ref<string | null>(null);
  const probeErrors = ref<Record<string, string>>({});
  const probeHealth = ref<Record<string, LocalModelHealth>>({});
  const systemMemory = ref<number | null>(null);
  const tracerProfile = ref<string>("");
  const roleErrors = ref<Partial<Record<Role, string>>>({});
  const runtimes = ref<RuntimeInfo[]>([]);
  const recommended = ref<RecommendedModel[]>([]);
  const pullProgress = ref<Record<string, PullEvent>>({});
  const activePull = ref<{ name: string; runId: string } | null>(null);
  const trustedLocalUrls = ref<string[]>([]);

  function endpointFor(model?: LocalModel): string | null {
    return model?.runtimeId || store.aiProviderDefaults.endpoint || null;
  }

  async function loadRecommended() {
    try {
      recommended.value =
        (await invoke<RecommendedModel[]>("ai_recommended_models")) ?? [];
    } catch {
      recommended.value = [];
    }
  }

  async function pullRecommended(entry: RecommendedModel) {
    const model: LocalModel = {
      runtimeId: endpointFor() ?? "",
      name: entry.name,
      digest: "",
      sizeBytes: entry.sizeBytes,
      capabilities: [],
      contextLength: null,
      embeddingLength: null,
      remoteHost: null,
      loaded: false,
      vramBytes: 0,
      health: "untested",
    };
    await pullModel(model);
  }

  async function loadSystemMemory() {
    try {
      systemMemory.value = await invoke<number>("ai_system_memory");
    } catch {
      systemMemory.value = null;
    }
  }

  async function detectRuntimes() {
    try {
      const userUrls = [store.aiProviderDefaults.endpoint].filter(
        (endpoint): endpoint is string => Boolean(endpoint),
      );
      runtimes.value =
        (await invoke<RuntimeInfo[]>("ai_detect_runtimes", {
          userUrls,
          workspaceRoot: store.workspaceRoot || null,
        })) ?? [];
    } catch {
      runtimes.value = [];
    }
  }

  async function loadTrustedLocalUrls() {
    try {
      const policy = await invoke<{ trustedLocalUrls?: string[] }>("ai_get_policy", {
        workspaceRoot: store.workspaceRoot || null,
      });
      trustedLocalUrls.value = policy?.trustedLocalUrls ?? [];
    } catch {
      trustedLocalUrls.value = [];
    }
  }

  function needsTrustTick(info: RuntimeInfo): boolean {
    return info.kind === "generic" || info.kind === "lmStudio";
  }

  function isTrustedLocal(info: RuntimeInfo): boolean {
    const base = info.base.replace(/\/$/, "");
    return trustedLocalUrls.value.some((url) => url.replace(/\/$/, "") === base);
  }

  async function toggleTrust(info: RuntimeInfo, trusted: boolean) {
    try {
      await invoke("ai_set_url_trust", { url: info.base, trusted });
      const base = info.base.replace(/\/$/, "");
      trustedLocalUrls.value = trusted
        ? [...new Set([...trustedLocalUrls.value, base])]
        : trustedLocalUrls.value.filter((url) => url.replace(/\/$/, "") !== base);
      store.statusMessage = trusted
        ? `Trusted ${info.base} as a local-only server`
        : `Removed local trust for ${info.base}`;
    } catch (error) {
      store.statusMessage = `Trust update failed: ${toIpcError(error).message}`;
      await loadTrustedLocalUrls();
    }
  }

  function isRuntimeEnabled(info: RuntimeInfo): boolean {
    return !store.disabledRuntimeIds.includes(info.id);
  }

  function toggleRuntime(info: RuntimeInfo, enabled: boolean) {
    store.setRuntimeDisabled(info.id, !enabled);
  }

  function runtimeKindLabel(kind: RuntimeKind): string {
    const labels: Record<RuntimeKind, string> = {
      ollama: "Ollama",
      omlx: "oMLX",
      unsloth: "Unsloth Studio",
      strata: "Strata",
      llamaCpp: "llama.cpp",
      vllm: "vLLM",
      lmStudio: "LM Studio",
      generic: "Generic",
    };
    return labels[kind];
  }

  async function load() {
    loading.value = true;
    unavailable.value = false;
    void loadSystemMemory();
    void loadRecommended();
    void loadTrustedLocalUrls();
    void detectRuntimes();
    try {
      const result = await invoke<LocalModel[]>("ai_local_models", {
        endpoint: endpointFor(),
        workspaceRoot: store.workspaceRoot || null,
      });
      models.value = result ?? [];
    } catch {
      unavailable.value = true;
      models.value = [];
    } finally {
      loading.value = false;
    }
  }

  async function probe(model: LocalModel, role: Role = "writing"): Promise<ProbeHealth> {
    probingName.value = model.name;
    try {
      const health = await invoke<ProbeHealth>("ai_probe_model", {
        endpoint: endpointFor(model),
        model: model.name,
        role,
        workspaceRoot: store.workspaceRoot || null,
      });
      if (health.ok) {
        probeHealth.value = { ...probeHealth.value, [model.name]: "ok" };
        const rest = { ...probeErrors.value };
        delete rest[model.name];
        probeErrors.value = rest;
        store.statusMessage = `Local model ${model.name} probe passed`;
      } else {
        const message = health.error || "Probe failed.";
        probeErrors.value = { ...probeErrors.value, [model.name]: message };
        probeHealth.value = { ...probeHealth.value, [model.name]: { error: message } };
        store.statusMessage = `Local model ${model.name} probe failed`;
      }
      return health;
    } catch (error) {
      const message = toIpcError(error).message;
      probeErrors.value = { ...probeErrors.value, [model.name]: message };
      probeHealth.value = { ...probeHealth.value, [model.name]: { error: message } };
      store.statusMessage = `Local model ${model.name} probe failed`;
      return { ok: false, error: message, output: null };
    } finally {
      probingName.value = null;
    }
  }

  function validateTracerOutput(output: string | null): string | null {
    if (!output) return "Tracer probe returned no output.";
    const start = output.indexOf("<svg");
    const end = output.lastIndexOf("</svg>");
    if (start < 0 || end < start) {
      return "Tracer output did not contain an SVG document.";
    }
    if (typeof DOMParser === "undefined") return null;
    const parsed = new DOMParser().parseFromString(output.slice(start, end + "</svg>".length), "image/svg+xml");
    return parsed.querySelector("parsererror")
      ? "Tracer output was not valid SVG."
      : null;
  }

  function roleLabel(role: Role): string {
    return ROLE_LABELS[role];
  }

  function optionsFor(role: Role) {
    return models.value.map((model) => ({ model, verdict: eligible(model, role) }));
  }

  function selectedModelFor(role: Role): string {
    const explicit = role === "tracer" ? store.modelRoles.tracer : store.modelRoles[role];
    if (explicit?.model) return explicit.model;
    const resolved =
      role === "tracer"
        ? resolveRole(store.modelRoles, "tracer", models.value)
        : resolveRole(store.modelRoles, role, models.value);
    return resolved?.model ?? "";
  }

  async function chooseRole(role: Role, modelName: string) {
    const roles: ModelRoles = { ...store.modelRoles };
    if (!modelName) {
      delete roles[role];
      roleErrors.value = { ...roleErrors.value, [role]: undefined };
      store.saveModelRoles(roles);
      return;
    }
    const model = models.value.find((candidate) => candidate.name === modelName);
    if (!model) return;
    if (role === "tracer" && !tracerProfile.value) {
      roleErrors.value = { ...roleErrors.value, tracer: "Choose a tracer profile first." };
      return;
    }
    const health = await probe(model, role);
    if (!health.ok) {
      roleErrors.value = { ...roleErrors.value, [role]: health.error || "Probe failed." };
      return;
    }
    if (role === "tracer") {
      const svgError = validateTracerOutput(health.output);
      if (svgError) {
        roleErrors.value = { ...roleErrors.value, tracer: svgError };
        return;
      }
    }
    const nextErrors = { ...roleErrors.value };
    delete nextErrors[role];
    roleErrors.value = nextErrors;
    if (role === "tracer") {
      roles.tracer = {
        provider: "ollama",
        endpoint: model.runtimeId,
        model: model.name,
        profile: tracerProfile.value as TracerProfile,
      };
    } else {
      roles[role] = { provider: "ollama", endpoint: model.runtimeId, model: model.name };
    }
    store.saveModelRoles(roles);
    store.statusMessage = `Assigned ${model.name} to the ${ROLE_LABELS[role]} role`;
  }

  function exceedsMemory(model: LocalModel): boolean {
    return systemMemory.value !== null && model.sizeBytes > systemMemory.value * 0.7;
  }

  function p50For(model: LocalModel): string {
    const samples = store.modelUsageSamples[model.name] ?? [];
    if (samples.length < 3) return "not measured";
    const sorted = [...samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    return `${median.toFixed(1)} tok/s`;
  }

  async function pullModel(model: LocalModel) {
    const runId = crypto.randomUUID();
    activePull.value = { name: model.name, runId };
    const channel = new Channel<PullEvent>();
    channel.onmessage = (event) => {
      pullProgress.value = { ...pullProgress.value, [model.name]: event };
    };
    try {
      await invoke("ai_pull_model", {
        endpoint: endpointFor(model),
        model: model.name,
        runId,
        onEvent: channel,
        workspaceRoot: store.workspaceRoot || null,
      });
      store.statusMessage = `Pulled ${model.name}`;
      await load();
    } catch (error) {
      store.statusMessage = `Pull failed: ${toIpcError(error).message}`;
    } finally {
      activePull.value = null;
    }
  }

  async function cancelPull() {
    const active = activePull.value;
    if (!active) return;
    try {
      await invoke("ai_cancel", { runId: active.runId });
    } catch {
      // The pull invoke surfaces the cancellation error itself.
    }
  }

  function pullAgain(model: LocalModel) {
    void pullModel(model);
  }

  async function deleteModel(model: LocalModel): Promise<boolean> {
    if (!confirm(`Delete ${model.name} (${formatSize(model.sizeBytes)})? This frees its disk space.`)) {
      return false;
    }
    try {
      await invoke("ai_delete_model", {
        endpoint: endpointFor(model),
        model: model.name,
        workspaceRoot: store.workspaceRoot || null,
      });
      store.statusMessage = `Deleted ${model.name}`;
      await load();
      return true;
    } catch (error) {
      store.statusMessage = `Delete failed: ${toIpcError(error).message}`;
      return false;
    }
  }

  function localityLabel(model: LocalModel): string {
    return model.remoteHost ? `Cloud, sends text to ${model.remoteHost}` : "Local";
  }

  function healthFor(model: LocalModel): LocalModelHealth {
    return probeHealth.value[model.name] ?? model.health;
  }

  function probeErrorFor(model: LocalModel): string | null {
    if (probeErrors.value[model.name]) return probeErrors.value[model.name];
    const health = healthFor(model);
    return typeof health === "object" ? health.error : null;
  }

  function healthLabel(model: LocalModel): string {
    const health = healthFor(model);
    if (health === "untested") return "Untested";
    if (health === "ok") return "OK";
    return "Failed";
  }

  function formatSize(bytes: number): string {
    if (!bytes) return "-";
    if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
    if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
    return `${bytes} B`;
  }

  function formatLength(value: number | null): string {
    return value === null ? "-" : value.toLocaleString("en-US");
  }

  return {
    models,
    loading,
    unavailable,
    probingName,
    probeErrors,
    probeHealth,
    systemMemory,
    tracerProfile,
    roleErrors,
    runtimes,
    trustedLocalUrls,
    loadTrustedLocalUrls,
    needsTrustTick,
    isTrustedLocal,
    toggleTrust,
    detectRuntimes,
    isRuntimeEnabled,
    toggleRuntime,
    runtimeKindLabel,
    roleNames: ROLE_NAMES,
    recommended,
    pullRecommended,
    pullProgress,
    activePull,
    load,
    probe,
    pullModel,
    cancelPull,
    deleteModel,
    chooseRole,
    roleLabel,
    optionsFor,
    selectedModelFor,
    exceedsMemory,
    p50For,
    pullAgain,
    localityLabel,
    healthFor,
    probeErrorFor,
    healthLabel,
    formatSize,
    formatLength,
  };
}
