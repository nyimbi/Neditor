<template>
  <section class="suggestion-bar" aria-label="Suggestions">
    <p v-if="suggestions.length === 0" class="suggestion-empty">No suggestions.</p>
    <ol v-else class="suggestion-items">
      <li v-for="suggestion in suggestions" :key="suggestion.id" :class="{ 'is-active': suggestion.id === activeId }">
        <button type="button" class="suggestion-select" @click="emit('select', suggestion.id)">
          {{ suggestion.kind === "delete" ? "Delete" : "Insert" }} · {{ suggestion.author }}
        </button>
        <button type="button" @click="emit('accept', suggestion.id)">Accept</button>
        <button type="button" @click="emit('reject', suggestion.id)">Reject</button>
      </li>
    </ol>
    <div class="suggestion-scope">
      <button type="button" @click="emit('acceptScope', 'section')">Accept section</button>
      <button type="button" @click="emit('rejectScope', 'section')">Reject section</button>
      <button type="button" @click="emit('acceptScope', 'all')">Accept all</button>
      <button type="button" @click="emit('rejectScope', 'all')">Reject all</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { Suggestion } from "../../lib/review/suggestions.js";

defineProps<{ suggestions: Suggestion[]; activeId: string | null }>();

const emit = defineEmits<{
  accept: [id: string];
  reject: [id: string];
  acceptScope: [scope: "section" | "all"];
  rejectScope: [scope: "section" | "all"];
  select: [id: string];
}>();
</script>
