<template>
  <div class="section-review" aria-label="Section review">
    <header>
      <strong>{{ title }}</strong>
      <span v-if="conflictMessage" class="section-review-conflict">{{ conflictMessage }}</span>
    </header>
    <div ref="editorHost" class="section-review-editor"></div>
    <div class="section-review-actions">
      <button type="button" :disabled="conflictMessage !== ''" @click="apply">Apply</button>
      <button type="button" @click="discard">Discard</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { EditorView } from "@codemirror/view";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { unifiedMergeView } from "@codemirror/merge";
import type { Proposal } from "../../lib/ai/runTypes.js";

const props = defineProps<{
  proposal: Proposal;
  title: string;
}>();

const emit = defineEmits<{
  apply: [scratchText: string];
  discard: [];
}>();

const editorHost = ref<HTMLDivElement | null>(null);
let view: EditorView | null = null;
let originalDoc = "";
const conflictMessage = ref("");

const scratchText = computed(() => view?.state.doc.toString() ?? props.proposal.replacement);

function mount() {
  if (!editorHost.value) return;
  const state = EditorState.create({
    doc: props.proposal.replacement,
    extensions: [basicSetup, unifiedMergeView({ original: props.proposal.original, mergeControls: true, collapseUnchanged: {} })],
  });
  originalDoc = props.proposal.original;
  view = new EditorView({ state, parent: editorHost.value });
  conflictMessage.value = "";
}

watch(
  () => props.proposal.id,
  () => {
    if (view) view.destroy();
    mount();
  },
);

onMounted(mount);
onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});

function apply() {
  const liveTargetChanged = props.proposal.original !== originalDoc;
  if (liveTargetChanged) {
    conflictMessage.value = "Document changed since this suggestion was created. Regenerate.";
    return;
  }
  emit("apply", scratchText.value);
}

function discard() {
  emit("discard");
}
</script>

<style scoped>
.section-review-editor {
  min-height: 200px;
  border: 1px solid var(--border-color, #ddd);
}
.section-review {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.section-review-actions {
  display: flex;
  gap: 0.5rem;
}
.section-review-conflict {
  color: #b91c1c;
}
</style>
