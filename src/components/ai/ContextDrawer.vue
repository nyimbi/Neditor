<template>
  <aside class="context-drawer" aria-label="Context used">
    <header>
      <strong>Context used</strong>
      <button type="button" @click="emit('close')">Close</button>
    </header>
    <div v-if="hasText" class="context-drawer-parts">
      <div v-for="part in parts" :key="part.kind" class="context-drawer-row">
        <span>{{ partName(part.kind) }}</span>
        <span>{{ part.tokens }} tokens</span>
        <span v-if="part.truncated" class="badge">truncated</span>
        <span v-if="part.omitted" class="badge">omitted</span>
        <label v-if="part.kind !== 'instruction' && part.kind !== 'target'">
          <input
            type="checkbox"
            :checked="!excluded.has(part.kind)"
            @change="toggle(part.kind, ($event.target as HTMLInputElement).checked)"
          />
          include
        </label>
      </div>
    </div>
    <div v-if="canGiveFeedback" class="context-drawer-feedback">
      <button type="button" @click="sendFeedback('up')">Helpful</button>
      <button type="button" @click="sendFeedback('down')">Not helpful</button>
    </div>
    <button type="button" @click="rerun">Run again</button>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import type { ContextPart, PartKind } from "../../lib/ai/context.js";
import type { RunRecord } from "../../lib/ai/runRecord.js";

const props = defineProps<{
  parts: ContextPart[];
  hasText: boolean;
  /** The finished run, when one is known. */
  record?: RunRecord | null;
}>();

const emit = defineEmits<{
  rerun: [excluded: PartKind[]];
  close: [];
  feedback: [value: "up" | "down"];
}>();

const excluded = ref<Set<PartKind>>(new Set());

const canGiveFeedback = computed(() => {
  const outcome = props.record?.outcome;
  return Boolean(outcome) && outcome !== "cancelled" && outcome !== "error";
});

async function sendFeedback(value: "up" | "down") {
  emit("feedback", value);
  if (!props.record) return;
  try {
    await invoke("ai_record_run", {
      record: { ...props.record, feedback: value },
      docPath: null,
    });
  } catch {
    // No backend: the emitted event still lets the parent react.
  }
}

function partName(kind: PartKind): string {
  const names: Record<PartKind, string> = {
    instruction: "Instruction",
    target: "Target",
    thread: "Thread",
    before: "Before",
    after: "After",
    rules: "Rules",
    frontMatter: "Front matter",
    section: "Section",
    outline: "Outline",
    sources: "Sources",
    others: "Other sections",
  };
  return names[kind];
}

function toggle(kind: PartKind, included: boolean) {
  const next = new Set(excluded.value);
  if (included) next.delete(kind);
  else next.add(kind);
  excluded.value = next;
}

const excludedList = computed(() => [...excluded.value]);

function rerun() {
  emit("rerun", excludedList.value);
}
</script>

<style scoped>
.context-drawer {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem;
}
.context-drawer-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.badge {
  font-size: 0.75rem;
}
</style>
