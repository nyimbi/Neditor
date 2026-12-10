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
    <button type="button" @click="rerun">Run again</button>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { ContextPart, PartKind } from "../../lib/ai/context.js";

const props = defineProps<{
  parts: ContextPart[];
  hasText: boolean;
}>();

const emit = defineEmits<{
  rerun: [excluded: PartKind[]];
  close: [];
}>();

const excluded = ref<Set<PartKind>>(new Set());
void props;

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
