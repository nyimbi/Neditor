<template>
  <IssuePicker
    v-if="aiRun.issues.value.pending"
    :issues="aiRun.issues.value.issues as any"
    @confirm="onConfirmIssues"
    @close="aiRun.closeIssues()"
  />
  <SectionReview
    v-else-if="sectionReviewProposal"
    :proposal="sectionReviewProposal"
    title="Section review"
    @apply="onSectionApply"
    @discard="onSectionDiscard"
  />
  <p v-if="ghostNotice" class="ai-ghost-notice" role="status">{{ ghostNotice }}</p>
  <div
    v-if="showReviewPanel || panelAnnouncement"
    class="ai-review-panel"
    aria-label="Suggestion review"
  >
    <p v-if="panelAnnouncement" class="ai-review-announcement" aria-live="polite">
      {{ panelAnnouncement }}
    </p>
    <ul v-if="reviewProposal && reviewProposal.warnings.length" class="ai-review-warnings">
      <li v-for="(warning, index) in reviewProposal.warnings" :key="index">{{ warning.detail }}</li>
    </ul>
    <template v-if="reviewProposal">
      <p v-if="anyConflicted" class="ai-review-conflict">
        Document changed since this suggestion was created. Regenerate.
      </p>
      <div class="ai-review-actions">
        <button type="button" :disabled="anyConflicted" @click="acceptAllPending">Accept all</button>
        <button type="button" @click="rejectAllPending">Reject all</button>
        <button type="button" :disabled="anyConflicted" @click="keepAllAsSuggestions">Keep as suggestion</button>
        <button type="button" @click="regenerateRun">Regenerate</button>
      </div>
    </template>
  </div>
  <GroundingReport
    v-if="reviewProposal"
    :mode="store.ai.grounding"
    :issues="groundingIssues"
    :sources="(sourcesStore.lastSearch?.used ?? []).map((source) => ({ id: source.id, title: source.title }))"
    @open="openGroundingSource"
    @mark-todo="markGroundingTodo"
  />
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
      :grounding="store.ai.grounding"
      @run="onRun"
      @cancel="onCancel"
      @close="closeBar"
      @open-settings="onOpenSettings"
      @handoff="onHandoff"
      @grounding="store.ai = { ...store.ai, grounding: $event }"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { EditorSession } from "../../lib/editor/session.js";
import { providerProfileById } from "../../lib/aiProviderPackages.js";
import { defaultScope, resolveTarget, scopeLabel } from "../../lib/ai/scope.js";
import type { AiIntent, AiScope } from "../../lib/ai/runTypes.js";
import { useAiRun } from "../../composables/useAiRun.js";
import { useAiStore } from "../../stores/ai.js";
import { useDocumentsStore } from "../../stores/documents.js";
import { barTargetElement, setBarOpen } from "./barExtension.js";
import { reviewActions, setReviewRun } from "./reviewExtension.js";
import { ghostNotice } from "./ghostExtension.js";
import InlineAiBar from "./InlineAiBar.vue";
import IssuePicker from "./IssuePicker.vue";
import GroundingReport from "../sources/GroundingReport.vue";
import { useSourcesStore } from "../../stores/sources.js";

const props = defineProps<{
  session: EditorSession;
  onOpenSettings?: () => void;
  onHandoff?: () => void;
}>();

const store = useDocumentsStore();
const aiStore = useAiStore();
const aiRun = useAiRun(props.session);
const sourcesStore = useSourcesStore();
const groundingIssues = computed(() =>
  (reviewProposal.value?.warnings ?? [])
    .filter((warning) => warning.code === "grounding")
    .map((warning) => ({
      severity: warning.blocked ? ("blocker" as const) : ("warning" as const),
      kind: warning.detail.split(":")[0] ?? "grounding",
      detail: warning.detail,
    })),
);
function openGroundingSource(id: string) {
  const source = sourcesStore.lastSearch?.used.find((entry) => entry.id === id);
  if (source?.locator.path) void store.openPath(source.locator.path);
}
function markGroundingTodo(_sentence: string) {
  store.statusMessage = "Mark the sentence with {{todo: source needed}}.";
}
const intent = ref<AiIntent>("continue");
const scope = ref<AiScope>("cursor");
const lastScope = ref<AiScope>("cursor");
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

const sectionReviewProposal = ref<any>(null);
const streamedText = computed(() =>
  runState.value?.s === "streaming" ? runState.value.text : "",
);

const INLINE_REVIEW_SCOPES: AiScope[] = ["cursor", "selection", "block"];

const reviewProposal = computed(() =>
  runState.value?.s === "review" ? runState.value.proposal : null,
);

const showReviewPanel = computed(
  () => reviewProposal.value !== null && INLINE_REVIEW_SCOPES.includes(lastScope.value),
);

const anyConflicted = computed(() =>
  reviewProposal.value?.hunks.some((hunk) => hunk.status === "conflicted") ?? false,
);

const panelAnnouncement = computed(() => {
  if (barTargetElement.value) return "";
  if (reviewProposal.value) {
    const pending = reviewProposal.value.hunks.filter((hunk) => hunk.status === "pending").length;
    return `Suggestion ready, ${pending} change${pending === 1 ? "" : "s"}`;
  }
  const state = activeRecord.value?.state;
  if (state?.s === "done") return "Applied";
  if (state?.s === "cancelled") return "Cancelled";
  return "";
});

function pendingIds(): string[] {
  return (
    reviewProposal.value?.hunks
      .filter((hunk) => hunk.status === "pending")
      .map((hunk) => hunk.id) ?? []
  );
}

function acceptAllPending() {
  const record = activeRecord.value;
  if (record) void aiRun.accept(record.runId, pendingIds());
}

function keepAllAsSuggestions() {
  const record = activeRecord.value;
  if (record) void aiRun.keepAsSuggestion(record.runId, pendingIds());
}

function rejectAllPending() {
  const record = activeRecord.value;
  if (record) aiRun.reject(record.runId, pendingIds());
}

function regenerateRun() {
  const record = activeRecord.value;
  if (record) void aiRun.regenerate(record.runId);
}

watch(
  () => [activeRecord.value?.runId ?? null, runState.value?.s ?? null] as const,
  ([runId, status]) => {
    const inReview = status === "review" && runId !== null && INLINE_REVIEW_SCOPES.includes(lastScope.value);
    if (inReview) closeBar();
    props.session.apply({
      changes: [],
      userEvent: "input.ai",
      effects: [setReviewRun.of(inReview ? runId : null)],
    });
  },
);

onMounted(() => {
  reviewActions.accept = (runId, hunkId) => {
    void aiRun.accept(runId, [hunkId]);
  };
  reviewActions.reject = (runId, hunkId) => {
    aiRun.reject(runId, [hunkId]);
  };
  reviewActions.acceptAll = () => {
    acceptAllPending();
  };
});
onBeforeUnmount(() => {
  reviewActions.accept = null;
  reviewActions.reject = null;
  reviewActions.acceptAll = null;
});

const currentScopeLabel = computed(() => scopeLabelText.value);

function onRun(payload: {
  intent: AiIntent;
  scope: AiScope;
  instruction: string;
  includeRedacted: boolean;
}) {
  intent.value = payload.intent;
  scope.value = payload.scope;
  lastScope.value = payload.scope;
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

function onConfirmIssues(categories: string[]) {
  aiRun.confirmIssues(categories);
  // Stage two: one section rewrite per affected section, one at a time.
  const first = aiRun.issues.value.issues[0];
  if (first) {
    const record = activeRecord.value;
    if (record) {
      const proposal = record.state.s === "review" ? record.state.proposal : null;
      if (proposal) sectionReviewProposal.value = proposal;
    }
  }
}

function onSectionApply(_text: string) {
  const record = activeRecord.value;
  if (record) void aiRun.accept(record.runId, []);
  sectionReviewProposal.value = null;
}

function onSectionDiscard() {
  sectionReviewProposal.value = null;
}
</script>

<style scoped>
.ai-review-panel {
  position: fixed;
  bottom: 2.5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.5rem 0.75rem;
  max-width: min(560px, calc(100vw - 2rem));
}
.ai-review-warnings {
  margin: 0;
  padding-left: 1.1rem;
}
.ai-review-conflict {
  margin: 0;
}
.ai-review-actions {
  display: flex;
  gap: 0.5rem;
}
</style>
