<template>
  <section class="compare-view" role="dialog" aria-label="Compare versions">
    <header>
      <h2>Compare versions</h2>
      <button type="button" @click="emit('close')">Close</button>
    </header>
    <div class="compare-sides">
      <label v-for="side in SIDES" :key="side">
        {{ side === "left" ? "Left" : "Right" }}
        <select
          :aria-label="`${side} version`"
          :value="selected[side]"
          @change="choose(side, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Choose a version…</option>
          <option v-for="choice in choices" :key="choice.id" :value="choice.id">
            {{ choice.label }}
          </option>
        </select>
        <small>{{ side === "left" ? left.label : right.label }}</small>
      </label>
    </div>
    <form class="compare-release" @submit.prevent="emit('createRelease', releaseName, releaseKind)">
      <label>
        Release name
        <input v-model="releaseName" aria-label="Release name" />
      </label>
      <label>
        Kind
        <select v-model="releaseKind" aria-label="Release kind">
          <option value="draft">Draft</option>
          <option value="review">Review</option>
          <option value="final">Final</option>
          <option value="sent">Sent</option>
          <option value="published">Published</option>
        </select>
      </label>
      <button type="submit">Create release</button>
    </form>
    <ol class="compare-blocks" aria-label="Differences">
      <li v-for="(entry, index) in changed" :key="index" :class="`compare-${entry.kind}`">
        <h3>{{ entry.section || "(preamble)" }}</h3>
        <pre v-if="entry.before" class="compare-before">{{ entry.before }}</pre>
        <pre v-if="entry.after" class="compare-after">{{ entry.after }}</pre>
      </li>
    </ol>
    <p v-if="changed.length === 0" class="compare-empty">No differences yet.</p>
    <footer>
      <button type="button" @click="emit('export', 'md')">Export Markdown</button>
      <button type="button" @click="emit('export', 'html')">Export HTML</button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { BlockDiff } from "../../lib/share/blockCompare.js";
import type { CompareChoice, CompareSide } from "../../composables/useCompare.js";

const SIDES = ["left", "right"] as const;

const props = defineProps<{
  left: CompareSide;
  right: CompareSide;
  choices: CompareChoice[];
  differences: BlockDiff[];
  busy: boolean;
}>();

const emit = defineEmits<{
  select: [side: "left" | "right", id: string];
  export: [format: "md" | "html"];
  close: [];
  createRelease: [name: string, kind: string];
}>();

const selected = ref<Record<"left" | "right", string>>({ left: "", right: "" });
const releaseName = ref("");
const releaseKind = ref("final");
const changed = computed(() => props.differences.filter((entry) => entry.kind !== "equal"));

function choose(side: "left" | "right", id: string) {
  selected.value = { ...selected.value, [side]: id };
  emit("select", side, id);
}
</script>
