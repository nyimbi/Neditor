<template>
  <section class="ai-usage" aria-label="AI usage">
    <h3>AI usage</h3>
    <p class="ai-usage-note">Computed on this device. Nothing is sent anywhere.</p>
    <dl class="ai-usage-grid">
      <div><dt>Runs</dt><dd>{{ summary.runs }}</dd></div>
      <div><dt>Accepted</dt><dd>{{ formatPercent(summary.acceptRate) }}</dd></div>
      <div><dt>Partially accepted</dt><dd>{{ formatPercent(summary.partialRate) }}</dd></div>
      <div><dt>Undone within 60 s</dt><dd>{{ formatPercent(summary.undoneWithin60sRate) }}</dd></div>
      <div><dt>With conflicts</dt><dd>{{ formatPercent(summary.conflictRate) }}</dd></div>
      <div><dt>First token (p50)</dt><dd>{{ formatMs(summary.p50FirstTokenMs) }}</dd></div>
      <div><dt>Truncated</dt><dd>{{ formatPercent(summary.truncationRate) }}</dd></div>
      <div><dt>Helpful</dt><dd>{{ summary.thumbsUp }}</dd></div>
      <div><dt>Not helpful</dt><dd>{{ summary.thumbsDown }}</dd></div>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import type { RunRecord } from "../../lib/ai/runRecord.js";
import { formatMs, formatPercent, summarise, type UsageSummary } from "../../lib/ai/usage.js";

const summary = ref<UsageSummary>(summarise([]));

onMounted(async () => {
  try {
    const records = await invoke<RunRecord[]>("ai_list_runs", { limit: 2000 });
    summary.value = summarise(records);
  } catch {
    // No backend (preview or browser tests): keep the empty summary.
  }
});
</script>

<style scoped>
.ai-usage {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.ai-usage-note {
  margin: 0;
  color: #475569;
  font-size: 0.85rem;
}
.ai-usage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 0.4rem;
  margin: 0;
}
.ai-usage-grid div {
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  padding: 0.35rem 0.5rem;
}
.ai-usage-grid dt {
  color: #475569;
  font-size: 0.75rem;
}
.ai-usage-grid dd {
  margin: 0;
  font-weight: 600;
}
</style>
