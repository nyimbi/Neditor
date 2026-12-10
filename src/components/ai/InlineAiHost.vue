<template>
  <Teleport v-if="barTargetElement" :to="barTargetElement">
    <InlineAiBar
      :intent="intent"
      :scope="scope"
      :scope-label="currentScopeLabel"
      :model-label="modelLabel"
      :state="runState"
      :streamed-text="streamedText"
      :configured="configured"
      :show-include-redacted="showIncludeRedacted"
      @run="onRun"
      @cancel="onCancel"
      @close="closeBar"
      @open-settings="onOpenSettings"
      @handoff="onHandoff"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { EditorSession } from "../../lib/editor/session.js";
import { providerProfileById } from "../../lib/aiProviderPackages.js";
import { defaultScope, resolveTarget, scopeLabel } from "../../lib/ai/scope.js";
import type { AiIntent, AiScope } from "../../lib/ai/runTypes.js";
import { useAiRun } from "../../composables/useAiRun.js";
import { useAiStore } from "../../stores/ai.js";
import { useDocumentsStore } from "../../stores/documents.js";
import { barTargetElement, setBarOpen } from "./barExtension.js";
import InlineAiBar from "./InlineAiBar.vue";

const props = defineProps<{
  session: EditorSession;
  onOpenSettings?: () => void;
  onHandoff?: () => void;
}>();

const store = useDocumentsStore();
const aiStore = useAiStore();
const aiRun = useAiRun(props.session);

const intent = ref<AiIntent>("continue");
const scope = ref<AiScope>("cursor");
const showIncludeRedacted = ref(false);
const scopeLabelText = ref("Cursor");

function isLoopbackEndpoint(endpoint: string | null | undefined): boolean {
  if (!endpoint) return false;
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === "localhost" || host === "::1" || host.startsWith("127.");
  } catch {
    return false;
  }
}

watch(barTargetElement, (target, previous) => {
  if (!target || previous) return;
  const snapshot = props.session.snapshot();
  const selectionEmpty = snapshot.selection.from === snapshot.selection.to;
  intent.value = selectionEmpty ? "continue" : "rewrite";
  scope.value = defaultScope(intent.value, selectionEmpty);
  const text = snapshot.state.doc.toString();
  const targetRange = resolveTarget(snapshot.state, scope.value);
  scopeLabelText.value = scopeLabel(scope.value, text.slice(targetRange.from, targetRange.to));
  showIncludeRedacted.value =
    isLoopbackEndpoint(store.aiProviderDefaults.endpoint) && text.includes("<!-- redact:");
});

const configured = computed(
  () =>
    store.aiProviderDefaults.profileId !== "manual-review" &&
    store.aiProviderDefaults.model.trim().length > 0,
);

const modelLabel = computed(() => {
  const profile = providerProfileById(store.aiProviderDefaults.profileId);
  const model = store.aiProviderDefaults.model.trim() || profile.model;
  return `${profile.label} · ${model}`;
});

const activeRecord = computed(() => {
  const records = Object.values(aiStore.runs).filter(
    (record) => record.docId === store.activeId,
  );
  return records[records.length - 1] ?? null;
});

const runState = computed(() => activeRecord.value?.state ?? null);

const streamedText = computed(() =>
  runState.value?.s === "streaming" ? runState.value.text : "",
);

const currentScopeLabel = computed(() => scopeLabelText.value);

function onRun(payload: {
  intent: AiIntent;
  scope: AiScope;
  instruction: string;
  includeRedacted: boolean;
}) {
  intent.value = payload.intent;
  scope.value = payload.scope;
  void aiRun.start(payload);
}

function onCancel() {
  const record = activeRecord.value;
  if (record) void aiRun.cancel(record.runId);
}

function closeBar() {
  props.session.apply({
    changes: [],
    userEvent: "input.ai",
    effects: [setBarOpen.of(false)],
  });
  document.querySelector<HTMLElement>(".cm-content")?.focus();
}

function onOpenSettings() {
  closeBar();
  props.onOpenSettings?.();
}

function onHandoff() {
  props.onHandoff?.();
}
</script>
