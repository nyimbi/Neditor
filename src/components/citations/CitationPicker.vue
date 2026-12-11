<template>
  <div class="citation-picker" role="dialog" aria-label="Insert citation">
    <label>
      Filter
      <input
        ref="filterInput"
        v-model="filter"
        aria-label="Filter citations"
        @keydown.esc="emit('close')"
      />
    </label>
    <ul v-if="ranked.length" class="citation-list" role="listbox" aria-label="Citations">
      <li
        v-for="entry in ranked"
        :key="entry.key"
        role="option"
        :aria-selected="selected === entry.key"
        :class="{ 'is-selected': selected === entry.key }"
        @click="selected = entry.key"
      >
        <strong>@{{ entry.key }}</strong>
        <small>{{ previews[entry.key] ?? entry.title }}</small>
      </li>
    </ul>
    <p v-else class="citation-empty">No matching citation.</p>
    <label>
      Locator
      <input v-model="locator" aria-label="Locator" placeholder="p. 12" />
    </label>
    <div class="citation-actions">
      <button type="button" :disabled="!selected" @click="insert">Insert</button>
      <button type="button" @click="emit('close')">Cancel</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { rankEntries, type CitationEntry } from "../../lib/citations/rank.js";

const props = defineProps<{
  entries: CitationEntry[];
  previews: Record<string, string>;
}>();

const emit = defineEmits<{ insert: [key: string, locator: string]; close: [] }>();

const filter = ref("");
const locator = ref("");
const selected = ref<string | null>(null);
const filterInput = ref<HTMLInputElement | null>(null);
const ranked = computed(() => rankEntries(filter.value, props.entries));

onMounted(() => filterInput.value?.focus());

function insert() {
  if (selected.value) emit("insert", selected.value, locator.value.trim());
}
</script>
