<template>
  <section class="sources-panel" aria-label="Sources">
    <header class="sources-header">
      <h2>Sources</h2>
      <span>{{ used.length }} used · {{ omitted.length }} omitted</span>
    </header>
    <p v-if="keywordOnly" class="sources-notice">
      Keyword search only
      <button type="button" @click="emit('setupEmbeddings')">Set up local embeddings</button>
    </p>

    <h3>Used</h3>
    <p v-if="used.length === 0" class="sources-empty">No sources yet. Run an AI action to retrieve them.</p>
    <ol class="sources-list">
      <li v-for="source in used" :key="source.hash" :data-source-kind="source.kind">
        <strong>{{ source.title }}</strong>
        <small>{{ source.kind }}<template v-if="source.locator.path"> · {{ source.locator.path }}</template></small>
        <div class="sources-actions">
          <button type="button" @click="emit('open', source.locator)">Open</button>
          <button v-if="isPinned(source)" type="button" @click="emit('unpin', source.hash)">Unpin</button>
          <button v-else type="button" @click="emit('pin', source.hash)">Pin</button>
          <button type="button" @click="emit('exclude', source.hash)">Exclude</button>
        </div>
      </li>
    </ol>

    <details v-if="omitted.length" class="sources-omitted">
      <summary>{{ omitted.length }} omitted by the budget</summary>
      <ul>
        <li v-for="source in omitted" :key="source.hash">{{ source.title }}</li>
      </ul>
    </details>

    <h3>Pinned</h3>
    <p v-if="pinned.length === 0" class="sources-empty">Nothing pinned for this document.</p>
    <ul class="sources-list">
      <li v-for="source in pinned" :key="`pinned-${source.hash}`">
        <strong>{{ source.title }}</strong>
        <button type="button" @click="emit('unpin', source.hash)">Unpin</button>
      </li>
    </ul>

    <div class="sources-add">
      <button type="button" @click="emit('addNote')">Add note</button>
      <button type="button" @click="emit('addFile')">Add file</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Source, SourceLocator } from "../../lib/grounding/sources.js";
import type { IndexStatus } from "../../lib/ipc/index.js";

const props = defineProps<{
  used: Source[];
  omitted: Source[];
  pinned: Source[];
  status: IndexStatus | null;
}>();

const emit = defineEmits<{
  pin: [id: string];
  unpin: [id: string];
  exclude: [id: string];
  open: [locator: SourceLocator];
  addNote: [];
  addFile: [];
  setupEmbeddings: [];
}>();

const keywordOnly = computed(() => !props.status || props.status.embeddingModel === null);

function isPinned(source: Source): boolean {
  return props.pinned.some((pinned) => pinned.hash === source.hash);
}
</script>
