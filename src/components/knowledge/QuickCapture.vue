<template>
  <section class="modal-backdrop" role="dialog" aria-label="Quick capture">
    <div class="modal">
      <header>
        <h2>Quick capture</h2>
        <button type="button" @click="emit('close')">Cancel</button>
      </header>
      <label>
        Quick note
        <textarea
          ref="textareaEl"
          v-model="text"
          rows="4"
          aria-label="Quick note"
          @keydown.meta.enter.prevent="save"
          @keydown.ctrl.enter.prevent="save"
        />
      </label>
      <button type="button" :disabled="!text.trim() || busy" @click="save">Save</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

const props = defineProps<{ workspaceRoot: string | null; source: string }>();
const emit = defineEmits<{ close: []; saved: [] }>();

const text = ref("");
const busy = ref(false);
const textareaEl = ref<HTMLTextAreaElement | null>(null);

onMounted(() => {
  void nextTick(() => textareaEl.value?.focus());
});

async function save() {
  if (!props.workspaceRoot || !text.value.trim() || busy.value) return;
  busy.value = true;
  try {
    await invoke("capture_note", {
      workspaceRoot: props.workspaceRoot,
      text: text.value,
      source: props.source,
    });
    emit("saved");
    emit("close");
  } finally {
    busy.value = false;
  }
}
</script>
