import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import type { LocalModel, LocalModelHealth } from "../lib/ipc/localModels";
import { toIpcError } from "../lib/ipc/error";
import { useDocumentsStore } from "../stores/documents";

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

  function endpointFor(model?: LocalModel): string | null {
    return model?.runtimeId || store.aiProviderDefaults.endpoint || null;
  }

  async function load() {
    loading.value = true;
    unavailable.value = false;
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

  async function probe(model: LocalModel) {
    probingName.value = model.name;
    try {
      const health = await invoke<ProbeHealth>("ai_probe_model", {
        endpoint: endpointFor(model),
        model: model.name,
        role: "writing",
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
    } catch (error) {
      const message = toIpcError(error).message;
      probeErrors.value = { ...probeErrors.value, [model.name]: message };
      probeHealth.value = { ...probeHealth.value, [model.name]: { error: message } };
      store.statusMessage = `Local model ${model.name} probe failed`;
    } finally {
      probingName.value = null;
    }
  }

  function pullAgain(model: LocalModel) {
    store.statusMessage = `Pull again for ${model.name} arrives with model management (L05.1)`;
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
    load,
    probe,
    pullAgain,
    localityLabel,
    healthFor,
    probeErrorFor,
    healthLabel,
    formatSize,
    formatLength,
  };
}
