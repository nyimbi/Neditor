<template>
  <section class="agent-provider-panel local-models-panel" aria-label="Local models">
    <header>
      <div>
        <strong>Local models</strong>
        <span>Installed Ollama models from the local registry. A model is selectable only after a successful probe.</span>
      </div>
      <button type="button" :disabled="loading" @click="load">{{ loading ? "Scanning..." : "Rescan" }}</button>
    </header>
    <div v-if="runtimes.length" class="detected-runtimes" aria-label="Detected runtimes">
      <div v-for="runtime in runtimes" :key="runtime.id" class="detected-runtime-row">
        <span>
          {{ runtimeKindLabel(runtime.kind) }} {{ runtime.base }}
          <span v-if="runtime.version">({{ runtime.version }})</span>
          <span v-if="runtime.kind !== 'ollama'" class="runtime-tested-label">community tested</span>
          <span v-if="needsTrustTick(runtime)">{{ isTrustedLocal(runtime) ? "Local" : "Remote" }}</span>
        </span>
        <label v-if="needsTrustTick(runtime)">
          <input
            type="checkbox"
            :checked="isTrustedLocal(runtime)"
            :aria-label="`This server keeps data on this device: ${runtime.base}`"
            @change="toggleTrust(runtime, ($event.target as HTMLInputElement).checked)"
          />
          This server keeps data on this device
        </label>
        <label>
          <input
            type="checkbox"
            :checked="isRuntimeEnabled(runtime)"
            :aria-label="`Enable ${runtime.base}`"
            @change="toggleRuntime(runtime, ($event.target as HTMLInputElement).checked)"
          />
          Enabled
        </label>
      </div>
    </div>
    <p class="sidebar-hint local-models-cloud-help">
      To turn Ollama cloud features off, set <code>OLLAMA_NO_CLOUD=1</code> for the Ollama server, or set
      <code>disable_ollama_cloud</code> in <code>~/.ollama/server.json</code>. NEditor does not write either setting.
    </p>
    <p v-if="loading" class="sidebar-hint">Loading local models...</p>
    <p v-else-if="unavailable || !models.length" class="sidebar-hint local-models-empty">
      Local models are optional.
      <a href="docs/local-ai.md">Read the local AI setup guide</a>
    </p>
    <template v-else>
    <table class="local-models-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Size</th>
          <th>Context</th>
          <th>Loaded</th>
          <th>Speed</th>
          <th>Locality</th>
          <th>Health</th>
          <th>Probe</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="model in models" :key="`${model.runtimeId}|${model.name}`">
          <td>{{ model.name }}</td>
          <td>
            {{ formatSize(model.sizeBytes) }}
            <span v-if="exceedsMemory(model)" class="local-model-memory-warning">Larger than 70% of system memory</span>
          </td>
          <td>{{ formatLength(model.contextLength) }}</td>
          <td>{{ model.loaded ? "Loaded" : "Not loaded" }}</td>
          <td>{{ p50For(model) }}</td>
          <td>{{ localityLabel(model) }}</td>
          <td>
            <span>{{ healthLabel(model) }}</span>
            <span v-if="probeErrorFor(model)" class="local-model-probe-error">{{ probeErrorFor(model) }}</span>
            <button
              v-if="probeErrorFor(model)"
              type="button"
              class="local-model-pull-again"
              @click="pullAgain(model)"
            >
              Pull again
            </button>
          </td>
          <td>
            <button type="button" :disabled="probingName === model.name" @click="probe(model)">
              {{ probingName === model.name ? "Probing..." : "Probe" }}
            </button>
            <button type="button" @click="deleteModel(model)">Delete</button>
            <span v-if="pullProgress[model.name]" class="local-model-pull-progress">
              {{ pullProgress[model.name].status }}
              <template v-if="pullProgress[model.name].completed !== null">
                {{ pullProgress[model.name].completed }}<template v-if="pullProgress[model.name].total !== null">/{{ pullProgress[model.name].total }}</template>
              </template>
            </span>
            <button
              v-if="activePull?.name === model.name"
              type="button"
              class="local-model-cancel-pull"
              @click="cancelPull"
            >
              Cancel pull
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="role-picker" aria-label="Model roles">
      <h4>Model roles</h4>
      <div v-for="role in roleNames" :key="role" class="role-picker-row">
        <label>
          {{ roleLabel(role) }}
          <select
            :aria-label="`${roleLabel(role)} model`"
            :value="selectedModelFor(role)"
            @change="chooseRole(role, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">No model</option>
            <option
              v-for="option in optionsFor(role)"
              :key="option.model.name"
              :value="option.model.name"
              :disabled="!option.verdict.ok"
            >
              {{ option.model.name }}<template v-if="!option.verdict.ok"> ({{ option.verdict.reason }})</template>
            </option>
          </select>
        </label>
        <label v-if="role === 'tracer'">
          Profile
          <select v-model="tracerProfile" required aria-label="Tracer profile">
            <option value="" disabled>Choose a profile</option>
            <option value="llamacppPatched">llama.cpp patched</option>
            <option value="llamacppStock">llama.cpp stock</option>
            <option value="ollama">Ollama</option>
            <option value="vllm">vLLM</option>
          </select>
        </label>
        <span v-if="roleErrors[role]" class="local-model-probe-error role-picker-error">{{ roleErrors[role] }}</span>
      </div>
    </div>
    </template>
    <div v-if="recommended.length" class="recommended-models" aria-label="Recommended models">
      <h4>Recommended models</h4>
      <p class="sidebar-hint">Nothing downloads without a click. Sizes are approximate and licences are re-verified each release.</p>
      <div v-for="entry in recommended" :key="entry.name" class="recommended-model-row">
        <span>
          {{ entry.name }} · {{ roleLabel(entry.role) }} · {{ formatSize(entry.sizeBytes) }} ·
          {{ entry.licence }} · checked {{ entry.checkedOn }}
        </span>
        <button
          type="button"
          :disabled="activePull?.name === entry.name"
          :aria-label="`Pull ${entry.name}`"
          @click="pullRecommended(entry)"
        >
          Pull
        </button>
        <span v-if="pullProgress[entry.name]" class="local-model-pull-progress">
          {{ pullProgress[entry.name].status }}
          <template v-if="pullProgress[entry.name].completed !== null">
            {{ pullProgress[entry.name].completed }}<template v-if="pullProgress[entry.name].total !== null">/{{ pullProgress[entry.name].total }}</template>
          </template>
        </span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { watch } from "vue";
import { useLocalModels } from "../../composables/useLocalModels";

const props = defineProps<{ active?: boolean }>();

const {
  models,
  loading,
  unavailable,
  probingName,
  tracerProfile,
  roleErrors,
  runtimes,
  needsTrustTick,
  isTrustedLocal,
  toggleTrust,
  isRuntimeEnabled,
  toggleRuntime,
  runtimeKindLabel,
  recommended,
  pullRecommended,
  pullProgress,
  activePull,
  roleNames,
  load,
  probe,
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
  probeErrorFor,
  healthLabel,
  formatSize,
  formatLength,
} = useLocalModels();

let loadedOnce = false;
watch(
  () => props.active,
  (active) => {
    if (active && !loadedOnce) {
      loadedOnce = true;
      void load();
    }
  },
  { immediate: true },
);
</script>

<style scoped>
.local-models-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}
.local-models-table th,
.local-models-table td {
  padding: 0.35rem 0.5rem;
  text-align: left;
  vertical-align: top;
  border-bottom: 1px solid var(--border-color, #ddd);
}
.local-model-probe-error {
  display: block;
  margin-top: 0.2rem;
}
.local-model-pull-again {
  display: block;
  margin-top: 0.25rem;
}
.local-model-memory-warning {
  display: block;
  margin-top: 0.2rem;
}
.role-picker {
  margin-top: 0.75rem;
}
.role-picker-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  margin-top: 0.4rem;
}
.role-picker-error {
  margin-top: 0;
}
.recommended-model-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  margin-top: 0.35rem;
}
.detected-runtime-row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 0.35rem;
}
</style>
