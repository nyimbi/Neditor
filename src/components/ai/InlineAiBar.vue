<template>
  <div class="inline-ai-bar" @keydown="onKeydown">
    <div class="ai-announcer" aria-live="polite">{{ announcement }}</div>
    <template v-if="!configured">
      <p class="inline-ai-configure-copy">Configure an AI provider to run this action.</p>
      <div class="inline-ai-actions">
        <button type="button" @click="emit('openSettings')">Open settings</button>
        <button type="button" @click="emit('handoff')">Create handoff package</button>
      </div>
    </template>
    <template v-else>
      <div class="inline-ai-intents" role="group" aria-label="Intent">
        <button
          v-for="chip in INTENT_CHIPS"
          :key="chip.value"
          type="button"
          :aria-pressed="selectedIntent === chip.value"
          :class="{ selected: selectedIntent === chip.value }"
          @click="selectedIntent = chip.value"
        >
          {{ chip.label }}
        </button>
      </div>
      <div class="inline-ai-main">
        <input
          v-model="instruction"
          type="text"
          class="inline-ai-instruction"
          placeholder="Tell the model what to change"
          aria-label="Instruction"
          @keydown.enter.prevent="submitRun"
        />
        <button v-if="running" type="button" @click="emit('cancel')">Stop</button>
        <button v-else type="button" class="primary" @click="submitRun">Run</button>
      </div>
      <div class="inline-ai-meta">
        <label>
          Scope
          <select v-model="selectedScope" aria-label="Scope">
            <option value="cursor">Cursor</option>
            <option value="selection">Selection</option>
            <option value="block">Block</option>
            <option value="section">Section</option>
            <option value="document">Document</option>
          </select>
        </label>
        <span class="inline-ai-scope-label">{{ scopeLabel }}</span>
        <span class="inline-ai-model-label">{{ modelLabel }}</span>
        <label>
          Grounding
          <select
            :value="grounding"
            aria-label="Grounding"
            @change="emit('grounding', ($event.target as HTMLSelectElement).value as GroundingMode)"
          >
            <option value="free">Free</option>
            <option value="prefer">Prefer</option>
            <option value="strict">Strict</option>
          </select>
        </label>
        <label v-if="showIncludeRedacted">
          <input v-model="includeRedacted" type="checkbox" />
          Include redacted text
        </label>
      </div>
      <p v-if="streamedText" class="inline-ai-streamed">{{ streamedText }}</p>
      <div v-if="errorText" class="inline-ai-error" role="alert">
        <span>{{ errorText }}</span>
        <button v-if="retriable" type="button" @click="submitRun">Retry</button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { AiIntent, AiScope, RunState } from "../../lib/ai/runTypes.js";

type GroundingMode = "free" | "prefer" | "strict";

const props = defineProps<{
  intent: AiIntent;
  scope: AiScope;
  scopeLabel: string;
  modelLabel: string;
  state: RunState | null;
  streamedText: string;
  configured: boolean;
  showIncludeRedacted: boolean;
  grounding: GroundingMode;
}>();

const emit = defineEmits<{
  run: [payload: { intent: AiIntent; scope: AiScope; instruction: string; includeRedacted: boolean }];
  cancel: [];
  close: [];
  openSettings: [];
  handoff: [];
  grounding: [mode: GroundingMode];
}>();

const INTENT_CHIPS: { value: AiIntent; label: string }[] = [
  { value: "continue", label: "Continue" },
  { value: "rewrite", label: "Rewrite" },
  { value: "tighten", label: "Tighten" },
  { value: "expand", label: "Expand" },
  { value: "tone", label: "Tone" },
  { value: "summarize", label: "Summarise" },
  { value: "augment", label: "Improve" },
];

const selectedIntent = ref<AiIntent>(props.intent);
const selectedScope = ref<AiScope>(props.scope);
const instruction = ref("");
const includeRedacted = ref(false);

watch(
  () => props.intent,
  (value) => {
    selectedIntent.value = value;
  },
);
watch(
  () => props.scope,
  (value) => {
    selectedScope.value = value;
  },
);

const running = computed(
  () => props.state?.s === "preparing" || props.state?.s === "streaming",
);

const announcement = computed(() => {
  const state = props.state;
  if (!state) return "";
  if (state.s === "preparing" || state.s === "streaming") return "AI running";
  if (state.s === "review") {
    const pending = state.proposal.hunks.filter((hunk) => hunk.status === "pending").length;
    return `Suggestion ready, ${pending} change${pending === 1 ? "" : "s"}`;
  }
  if (state.s === "done") return "Applied";
  if (state.s === "cancelled") return "Cancelled";
  return "";
});

const retriable = computed(() => props.state?.s === "error" && props.state.retriable);

const errorText = computed(() => {
  if (props.state?.s !== "error") return "";
  if (props.state.code === "ai.targetTooLarge") {
    return "This selection is too large for the model. Run it section by section.";
  }
  if (props.state.code === "ai.redacted") {
    return "This text is inside a redaction and cannot be sent to a remote model.";
  }
  return props.state.message;
});

function submitRun() {
  if (running.value) return;
  emit("run", {
    intent: selectedIntent.value,
    scope: selectedScope.value,
    instruction: instruction.value,
    includeRedacted: includeRedacted.value,
  });
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    submitRun();
  }
}

function onWindowKeydown(event: KeyboardEvent) {
  // Focus can fall back to the document body while the bar is open (for
  // example when Run swaps to Stop), so Escape is handled at window level
  // for as long as the bar is mounted.
  if (event.key !== "Escape") return;
  event.preventDefault();
  if (running.value) {
    emit("cancel");
  } else {
    emit("close");
  }
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown, true);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown, true);
});
</script>

<style scoped>
.inline-ai-bar {
  min-width: 320px;
  max-width: 520px;
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.ai-announcer {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.inline-ai-intents {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.inline-ai-intents button.selected {
  font-weight: 700;
}
.inline-ai-main {
  display: flex;
  gap: 0.4rem;
}
.inline-ai-instruction {
  flex: 1;
}
.inline-ai-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.8rem;
  align-items: center;
}
.inline-ai-streamed {
  margin: 0;
  white-space: pre-wrap;
}
.inline-ai-error {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
</style>
