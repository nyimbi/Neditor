<template>
  <div class="issue-picker" aria-label="Issue picker">
    <h3>What should be fixed?</h3>
    <label v-for="issue in issues" :key="issue.id" class="issue-picker-row">
      <input
        type="checkbox"
        :checked="selected.has(issue.id)"
        @change="toggle(issue.id, ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ issue.sectionId }} · {{ issue.category }} · {{ issue.severity }}</span>
      <small>{{ issue.summary }}</small>
    </label>
    <div class="issue-picker-actions">
      <button type="button" :disabled="!hasSelection" @click="confirm">Rewrite selected</button>
      <button type="button" @click="emit('close')">Close</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

export interface Issue {
  id: string;
  sectionId: string;
  category: "clarity" | "structure" | "consistency" | "redundancy" | "tone";
  severity: "low" | "medium" | "high";
  summary: string;
}

const props = defineProps<{ issues: Issue[] }>();

const emit = defineEmits<{
  confirm: [categories: string[]];
  close: [];
}>();

const selected = ref<Set<string>>(new Set(props.issues.map((issue) => issue.id)));

function toggle(id: string, checked: boolean) {
  const next = new Set(selected.value);
  if (checked) next.add(id);
  else next.delete(id);
  selected.value = next;
}

const hasSelection = computed(() => selected.value.size > 0);

function confirm() {
  const selectedIssues = props.issues.filter((issue) => selected.value.has(issue.id));
  emit("confirm", selectedIssues.map((issue) => issue.category));
}
</script>

<style scoped>
.issue-picker {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem;
}
.issue-picker-row {
  display: flex;
  flex-direction: column;
}
.issue-picker-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
