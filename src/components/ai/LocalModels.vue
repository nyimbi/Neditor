<template>
  <section class="agent-provider-panel local-models-panel" aria-label="Local models">
    <header>
      <div>
        <strong>Local models</strong>
        <span>Installed Ollama models from the local registry. A model is selectable only after a successful probe.</span>
      </div>
      <button type="button" :disabled="loading" @click="load">{{ loading ? "Loading models..." : "Refresh" }}</button>
    </header>
    <p class="sidebar-hint local-models-cloud-help">
      To turn Ollama cloud features off, set <code>OLLAMA_NO_CLOUD=1</code> for the Ollama server, or set
      <code>disable_ollama_cloud</code> in <code>~/.ollama/server.json</code>. NEditor does not write either setting.
    </p>
    <p v-if="loading" class="sidebar-hint">Loading local models...</p>
    <p v-else-if="unavailable || !models.length" class="sidebar-hint local-models-empty">
      Local models are optional.
      <a href="docs/local-ai.md">Read the local AI setup guide</a>
    </p>
    <table v-else class="local-models-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Size</th>
          <th>Context</th>
          <th>Loaded</th>
          <th>Locality</th>
          <th>Health</th>
          <th>Probe</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="model in models" :key="`${model.runtimeId}|${model.name}`">
          <td>{{ model.name }}</td>
          <td>{{ formatSize(model.sizeBytes) }}</td>
          <td>{{ formatLength(model.contextLength) }}</td>
          <td>{{ model.loaded ? "Loaded" : "Not loaded" }}</td>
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
          </td>
        </tr>
      </tbody>
    </table>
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
  load,
  probe,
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
</style>
