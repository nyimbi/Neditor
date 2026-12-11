<template>
  <section class="grounding-report" aria-label="Grounding report">
    <p class="grounding-mode">Mode: {{ mode }} · Sources attached</p>
    <ul v-if="issues.length" class="grounding-issues">
      <li v-for="(issue, index) in issues" :key="index" :data-severity="issue.severity">
        <strong>{{ issue.kind }}</strong> {{ issue.detail }}
        <button v-if="issue.sentence" type="button" @click="emit('markTodo', issue.sentence)">
          Mark source needed
        </button>
        <button v-if="issue.sourceId" type="button" @click="emit('open', issue.sourceId)">
          Open source
        </button>
      </li>
    </ul>
    <p v-else class="grounding-clean">No grounding issues.</p>
  </section>
</template>

<script setup lang="ts">
export interface GroundingIssue {
  severity: "blocker" | "warning";
  kind: string;
  detail: string;
  sentence?: string;
  sourceId?: string;
}

defineProps<{
  mode: "free" | "prefer" | "strict";
  issues: GroundingIssue[];
  sources: { id: string; title: string }[];
}>();

const emit = defineEmits<{ open: [sourceId: string]; markTodo: [sentence: string] }>();
</script>
