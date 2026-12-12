<template>
  <section class="modal-backdrop" role="dialog" aria-label="Mail merge">
    <div class="modal-panel">
      <header class="merge-header">
        <h2>Mail merge</h2>
        <button type="button" @click="emit('close')">Close</button>
      </header>
      <label>
        Data file (CSV, TSV or JSON)
        <input v-model="dataFile" aria-label="Data file" placeholder="/data/recipients.csv" />
      </label>
      <label>
        Output folder
        <input v-model="outputFolder" aria-label="Output folder" placeholder="/letters" />
      </label>
      <label>
        File name column
        <input v-model="filenameField" aria-label="File name column" placeholder="name" />
      </label>
      <button type="button" :disabled="busy || !templatePath" @click="preview">
        {{ busy ? "Previewing…" : "Preview" }}
      </button>
      <section v-if="result" class="merge-preview" aria-label="Merge preview">
        <p>{{ result.total }} records</p>
        <p v-if="result.unresolved.length" class="merge-warning">
          No column for: {{ result.unresolved.join(", ") }}
        </p>
        <p v-if="result.duplicates.length" class="merge-warning">
          Duplicate names: {{ result.duplicates.join(", ") }}
        </p>
        <article v-for="record in result.records" :key="record.filename">
          <strong>{{ record.filename }}</strong>
          <pre>{{ record.text }}</pre>
        </article>
        <button type="button" :disabled="result.total === 0" @click="create">
          Create {{ result.total }} files
        </button>
      </section>
      <p v-if="error" class="merge-error" role="alert">{{ error }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

const props = defineProps<{ templatePath: string | null; workspaceRoot: string | null }>();
const emit = defineEmits<{ close: [] }>();

interface Preview {
  total: number;
  records: { filename: string; text: string }[];
  unresolved: string[];
  duplicates: string[];
}

const dataFile = ref("");
const outputFolder = ref("");
const filenameField = ref("name");
const result = ref<Preview | null>(null);
const busy = ref(false);
const error = ref("");

function request() {
  return {
    templatePath: props.templatePath,
    dataPath: dataFile.value,
    outputDir: outputFolder.value,
    filenameField: filenameField.value,
    workspaceRoot: props.workspaceRoot,
  };
}

async function preview() {
  busy.value = true;
  error.value = "";
  try {
    result.value = await invoke<Preview>("preview_mail_merge", { request: request() });
  } catch (caught) {
    error.value = String((caught as { message?: string })?.message ?? caught);
  } finally {
    busy.value = false;
  }
}

async function create() {
  try {
    await invoke("run_mail_merge", { request: request() });
    emit("close");
  } catch (caught) {
    error.value = String((caught as { message?: string })?.message ?? caught);
  }
}
</script>
