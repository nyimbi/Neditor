<template>
  <h2>Review</h2>
  <section v-if="activeAgentControlCenter" class="agent-control-center persistent-agent-control" :data-status="activeAgentControlCenter.status" aria-label="Persistent AI control center">
    <header>
      <div>
        <strong>AI Control Center</strong>
        <span>{{ activeAgentControlCenter.summary }}</span>
      </div>
      <small>{{ activeAgentControlCenter.readinessScore }}/100 readiness</small>
    </header>
    <section class="agent-control-grid">
      <article>
        <h3>Next actions</h3>
        <ul>
          <li v-for="action in activeAgentControlCenter.nextActions" :key="`persistent-${action.lane}-${action.label}`">
            <strong>{{ action.label }}</strong>
            <span>{{ action.lane }} | {{ action.status }}</span>
            <p>{{ action.detail }}</p>
            <div class="agent-lifecycle-actions">
              <button type="button" @click="runAgentControlAction(action)">Run action</button>
            </div>
          </li>
        </ul>
      </article>
      <article>
        <h3>Source grounding</h3>
        <ul>
          <li v-for="item in activeAgentControlCenter.sourceGrounding" :key="`persistent-source-${item.label}`" :data-status="item.status">
            <strong>{{ item.label }}</strong>
            <span>{{ item.status }}</span>
            <p>{{ item.detail }}</p>
          </li>
        </ul>
      </article>
      <article>
        <h3>Governance</h3>
        <ul>
          <li v-for="item in activeAgentControlCenter.governance" :key="`persistent-governance-${item.label}`" :data-status="item.status">
            <strong>{{ item.label }}</strong>
            <span>{{ item.status }}</span>
            <p>{{ item.detail }}</p>
          </li>
        </ul>
      </article>
      <article>
        <h3>Distribution state</h3>
        <ul>
          <li v-for="item in activeAgentControlCenter.distribution" :key="`persistent-distribution-${item.label}`" :data-status="item.status">
            <strong>{{ item.label }}</strong>
            <span>{{ item.status }}</span>
            <p>{{ item.detail }}</p>
          </li>
        </ul>
      </article>
    </section>
    <div class="agent-section-actions">
      <button type="button" @click="openAgentWorkspace()">Open agent workspace</button>
      <button type="button" @click="runAgentPlanReview">Review readiness</button>
      <button type="button" @click="runAgentPlanDistribution">Distribution prep</button>
    </div>
  </section>
  <h3>Summary</h3>
  <article class="snapshot-row">
    <p>{{ reviewSummary.status }} | {{ reviewSummary.unresolved }} unresolved | {{ reviewSummary.resolved }} resolved</p>
    <small>{{ reviewSummary.changeNotes }} change notes | {{ reviewSummary.aiPending }} AI review pending | {{ reviewSummary.aiReviewed }} AI reviewed</small>
  </article>
  <!-- Style guide findings -->
  <section class="style-guide-panel" aria-label="Style guide enforcement">
    <header>
      <h3>Style guide</h3>
      <label class="style-guide-toggle" :title="store.styleGuideEnabled ? 'Disable style guide' : 'Enable style guide'">
        <input type="checkbox" v-model="store.styleGuideEnabled" />
        {{ store.styleGuideEnabled ? 'On' : 'Off' }}
      </label>
    </header>
    <template v-if="store.styleGuideEnabled">
      <p v-if="!styleGuideFindings.length" class="sidebar-hint">No style issues found.</p>
      <article
        v-for="finding in styleGuideFindings.slice(0, 50)"
        :key="finding.ruleId + ':' + finding.line + ':' + finding.column"
        class="style-finding"
        :data-severity="finding.severity"
      >
        <div class="style-finding-header">
          <span class="style-badge" :class="finding.severity">{{ finding.severity }}</span>
          <small>line {{ finding.line }} · {{ finding.category }}</small>
        </div>
        <p>{{ finding.description }}: <em>"{{ finding.matchedText }}"</em></p>
        <small class="style-suggestion">{{ finding.suggestion }}</small>
      </article>
      <p v-if="styleGuideFindings.length > 50" class="sidebar-hint">{{ styleGuideFindings.length - 50 }} more findings not shown.</p>
    </template>
    <p v-else class="sidebar-hint">Enable the style guide to check for weak qualifiers, filler phrases, passive voice, and jargon.</p>
  </section>

  <section class="quality-recommendations" aria-label="Quality improvement recommendations">
    <header>
      <h3>Quality recommendations</h3>
      <span>{{ qualityRecommendationSummary }}</span>
    </header>
    <p>Deterministic QA scans surface evidence gaps, review risks, structure issues, and concrete quality-improvement actions before human review or export.</p>
    <div class="release-readiness-actions">
      <button type="button" @click="runQualityReview">Run QA review</button>
      <button type="button" @click="insertQualityImprovementReport">Insert QA report</button>
      <button type="button" @click="openQualityAgent">Improve with agent</button>
    </div>
    <article
      v-for="item in qualityImprovementRecommendations"
      :key="item.id"
      class="snapshot-row"
      :data-status="item.severity"
    >
      <strong>{{ item.label }}</strong>
      <p>{{ item.recommendation }}</p>
      <small>{{ item.action }}</small>
    </article>
    <section class="quality-step-assistance" aria-label="AI quality review assistance">
      <header>
        <h4>AI quality assistance</h4>
        <button type="button" @click="appendAllQualityStepAssistance">Use all</button>
      </header>
      <p>Context-aware suggestions turn the QA findings into triage, evidence, humanization, and handoff answers you can edit before inserting.</p>
      <article
        v-for="item in qualityStepAssistance"
        :key="item.id"
        class="snapshot-row"
        data-status="improve"
      >
        <strong>{{ item.label }}</strong>
        <p>{{ item.suggestedAnswer }}</p>
        <small>{{ item.rationale }}</small>
        <ul class="signal-list">
          <li v-for="signal in item.contextSignals" :key="`${item.id}-${signal}`">{{ signal }}</li>
        </ul>
        <button type="button" @click="appendQualityStepAssistance(item)">{{ item.actionLabel }}</button>
      </article>
      <label class="field">
        <span>Quality review notes</span>
        <textarea v-model="qualityReviewNotes" aria-label="Quality review notes" rows="6" placeholder="Accept guidance, add owner decisions, and record reviewer questions here."></textarea>
      </label>
      <button type="button" @click="insertQualityReviewNotes">Insert review notes</button>
    </section>
  </section>
  <section class="review-evidence-snapshot" aria-label="Document evidence and approval review">
    <header>
      <div>
        <h3>Evidence and approval review</h3>
        <span>{{ reviewEvidenceSnapshotSummary }}</span>
      </div>
      <button type="button" @click="refreshReviewEvidenceSnapshot">Refresh</button>
    </header>
    <p>Surface claims, missing citations, unresolved reviewer comments, approval metadata, and specialist reviewer actions before export.</p>
    <div class="release-readiness-actions">
      <button type="button" :disabled="!activeReviewEvidenceRun" @click="insertReviewEvidenceAudit">Insert evidence audit</button>
      <button type="button" :disabled="!activeReviewEvidenceRun" @click="insertClaimEvidenceMatrix">Insert claim-source matrix</button>
      <button type="button" @click="openAgentWorkspace('Review this document for claim inventory, citations, approval metadata, reviewer objections, and export release blockers.')">Open agent workspace</button>
    </div>
    <template v-if="activeReviewEvidenceRun">
      <section class="review-evidence-metrics" aria-label="Evidence review metrics">
        <span><strong>{{ activeReviewEvidenceRun.documentEvidence.claimInventory.length }}</strong> claims</span>
        <span><strong>{{ activeClaimSourceMatches.length }}</strong> source matches</span>
        <span><strong>{{ activeReviewEvidenceRun.documentEvidence.citationTodos.length }}</strong> citation TODOs</span>
        <span><strong>{{ activeReviewEvidenceRun.documentEvidence.reviewCommentResolutions.length }}</strong> comments</span>
        <span><strong>{{ activeReviewEvidenceRun.approvalGate.blockers.length }}</strong> approval blockers</span>
      </section>
      <details :open="Boolean(activeReviewEvidenceRun.documentEvidence.claimInventory.length)">
        <summary>Claim inventory</summary>
        <article
          v-for="claim in activeReviewEvidenceRun.documentEvidence.claimInventory.slice(0, 12)"
          :key="`${claim.sourceLine}-${claim.text}`"
          class="snapshot-row"
          :data-status="claim.kind"
        >
          <strong>Line {{ claim.sourceLine }} | {{ claim.kind }}</strong>
          <p>{{ claim.text }}</p>
          <small>{{ claim.reason }}</small>
          <small v-if="activeClaimSourceMatchByLine.get(claim.sourceLine)">
            Suggested source: @{{ activeClaimSourceMatchByLine.get(claim.sourceLine)?.source.citation_key }}
            | {{ activeClaimSourceMatchByLine.get(claim.sourceLine)?.reasons.join("; ") }}
          </small>
        </article>
        <p v-if="!activeReviewEvidenceRun.documentEvidence.claimInventory.length" class="sidebar-hint">No candidate claims detected in the current snapshot.</p>
      </details>
      <details :open="Boolean(activeReviewEvidenceRun.approvalGate.blockers.length)">
        <summary>Approval metadata gate</summary>
        <article v-for="field in activeReviewEvidenceRun.approvalGate.fields" :key="field.key" class="snapshot-row" :data-status="field.status">
          <strong>{{ field.label }}</strong>
          <p>{{ field.value || "Missing" }}</p>
          <small>{{ field.guidance }}</small>
        </article>
        <ul v-if="activeReviewEvidenceRun.approvalGate.blockers.length" class="signal-list">
          <li v-for="blocker in activeReviewEvidenceRun.approvalGate.blockers" :key="blocker">{{ blocker }}</li>
        </ul>
      </details>
      <details>
        <summary>Reviewer agents</summary>
        <article v-for="reviewer in activeReviewEvidenceRun.reviewerAgents" :key="reviewer.id" class="snapshot-row" :data-status="reviewer.status">
          <strong>{{ reviewer.label }}</strong>
          <p>{{ reviewer.mandate }}</p>
          <small>{{ reviewer.requiredActions.slice(0, 2).join(" | ") }}</small>
        </article>
      </details>
    </template>
    <p v-else class="sidebar-hint">Refresh to create an evidence review snapshot for the current document.</p>
  </section>
  <section class="release-evidence-dashboard" :data-status="releaseEvidenceDashboard.status" aria-label="Release evidence dashboard">
    <header>
      <h3>Release evidence</h3>
      <span>{{ releaseEvidenceDashboard.summary }}</span>
    </header>
    <p>Track complete, blocked, manual, credentialed, cross-platform, stale, and ready-to-send evidence before distribution.</p>
    <div class="release-evidence-metrics" aria-label="Release evidence lane counts">
      <span><strong>{{ releaseEvidenceDashboard.counts.complete }}</strong> complete</span>
      <span><strong>{{ releaseEvidenceDashboard.counts.blocked }}</strong> blocked</span>
      <span><strong>{{ releaseEvidenceDashboard.counts.manual }}</strong> manual</span>
      <span><strong>{{ releaseEvidenceDashboard.counts.credentialed }}</strong> credentialed</span>
      <span><strong>{{ releaseEvidenceDashboard.counts["cross-platform"] }}</strong> cross-platform</span>
      <span><strong>{{ releaseEvidenceDashboard.counts.stale }}</strong> stale</span>
      <span><strong>{{ releaseEvidenceDashboard.counts["ready-to-send"] }}</strong> ready</span>
    </div>
    <div class="release-readiness-actions">
      <button type="button" @click="openConfigurationSetup('release')">Setup release evidence</button>
      <button type="button" @click="insertReleaseEvidenceDashboard">Insert evidence dashboard</button>
      <button type="button" @click="insertProductionReadinessWorkOrders">Insert work orders</button>
    </div>
    <section class="production-readiness-work-orders" aria-label="Production readiness work orders">
      <header>
        <h4>Production readiness work orders</h4>
        <span>{{ productionReadinessWorkOrders.length }} open</span>
      </header>
      <article v-for="workOrder in productionReadinessWorkOrders.slice(0, 6)" :key="workOrder.id" class="snapshot-row" :data-status="workOrder.priority">
        <strong>{{ workOrder.title }}</strong>
        <p>{{ workOrder.owner }} | {{ workOrder.command }}</p>
        <small>{{ workOrder.priority }} | {{ workOrder.lane }} | {{ workOrder.acceptanceEvidence }}</small>
      </article>
      <p v-if="!productionReadinessWorkOrders.length" class="sidebar-hint">All production-readiness evidence lanes are closed or ready to send.</p>
    </section>
    <article
      v-for="item in releaseEvidenceDashboard.items"
      :key="item.id"
      class="snapshot-row"
      :data-status="item.lane"
    >
      <strong>{{ item.label }}</strong>
      <p>{{ item.detail }}</p>
      <small>{{ item.lane }} | {{ item.action }}</small>
    </article>
  </section>
  <section class="release-readiness-checklist" aria-label="Release readiness checklist">
    <header>
      <h3>Release readiness</h3>
      <span>{{ releaseChecklistSummary }}</span>
    </header>
    <p>{{ releaseChecklistHelp }}</p>
    <div class="release-readiness-actions">
      <button type="button" @click="applyReleaseMetadataScaffold">Prepare release metadata</button>
      <button type="button" @click="insertReleaseReadinessAudit">Insert release audit</button>
    </div>
    <article
      v-for="item in releaseReadinessChecklist"
      :key="item.id"
      class="snapshot-row"
      :data-status="item.status"
    >
      <strong>{{ item.label }}</strong>
      <p>{{ item.detail }}</p>
      <small>{{ item.action }}</small>
    </article>
  </section>
  <h3>Release</h3>
  <label>
    Status
    <select :value="String(active.compile?.semantic.status || 'draft')" @change="setDocumentStatus(inputValue($event))">
      <option v-for="status in releaseStatuses" :key="status" :value="status">{{ status }}</option>
    </select>
  </label>
  <label>
    Version
    <input :value="String(active.compile?.metadata.version || '')" @input="setFrontMatterField('version', inputValue($event))" @change="setFrontMatterField('version', inputValue($event))" />
  </label>
  <label>
    Document set
    <input :value="String(active.compile?.metadata.documentSet || '')" @input="setFrontMatterField('documentSet', inputValue($event))" @change="setFrontMatterField('documentSet', inputValue($event))" />
  </label>
  <label>
    Owner
    <input :value="String(active.compile?.metadata.owner || '')" @input="setFrontMatterField('owner', inputValue($event))" @change="setFrontMatterField('owner', inputValue($event))" />
  </label>
  <label>
    Release target
    <input :value="String(active.compile?.metadata.releaseTarget || '')" @input="setFrontMatterField('releaseTarget', inputValue($event))" @change="setFrontMatterField('releaseTarget', inputValue($event))" />
  </label>
  <label>
    Approved by
    <input :value="String(active.compile?.metadata.approvedBy || '')" @input="setFrontMatterField('approvedBy', inputValue($event))" @change="setFrontMatterField('approvedBy', inputValue($event))" />
  </label>
  <label>
    Approved at
    <input :value="String(active.compile?.metadata.approvedAt || '')" @input="setFrontMatterField('approvedAt', inputValue($event))" @change="setFrontMatterField('approvedAt', inputValue($event))" />
  </label>
  <label>
    Source confidence
    <input :value="String(active.compile?.metadata.sourceConfidence || active.compile?.metadata.source_confidence || '')" @input="setFrontMatterField('sourceConfidence', inputValue($event))" @change="setFrontMatterField('sourceConfidence', inputValue($event))" />
  </label>
  <button type="button" @click="setApprovalTimestampNow">Set approval time</button>
  <label>
    New comment
    <textarea v-model="reviewCommentText" rows="4" placeholder="Review note"></textarea>
  </label>
  <button type="button" @click="insertReviewComment">Add comment</button>
  <label>
    Change note
    <textarea v-model="changeNoteText" rows="3" placeholder="Change summary"></textarea>
  </label>
  <button type="button" @click="insertChangeNote">Add change note</button>
  <h3>Comments</h3>
  <article v-for="comment in active.compile?.semantic.comments || []" :key="String(comment.line)" class="snapshot-row">
    <p>{{ comment.text }}</p>
    <small>Line {{ comment.line }} | {{ comment.state }} | {{ comment.author || "local" }}{{ comment.created_at ? ` | ${comment.created_at}` : "" }}</small>
    <button v-if="comment.state !== 'resolved'" type="button" @click="store.resolveReviewComment(Number(comment.line))">Resolve</button>
  </article>
  <h3>Change notes</h3>
  <article v-for="note in active.compile?.semantic.change_notes || []" :key="`change-${note.line}`" class="snapshot-row">
    <p>{{ note.text }}</p>
    <small>Line {{ note.line }} | {{ note.author || "local" }}{{ note.created_at ? ` | ${note.created_at}` : "" }}</small>
  </article>
  <h3>AI provenance</h3>
  <article v-for="source in active.compile?.semantic.ai_sources || []" :key="`ai-source-${source.line}`" class="snapshot-row">
    <p>{{ source.provider || "unknown" }} / {{ source.model || "unknown" }}</p>
    <small>{{ source.status }} | {{ source.reviewed_by || "unreviewed" }}{{ source.reviewed_at ? ` | ${source.reviewed_at}` : "" }}{{ source.prompt_summary ? ` | ${source.prompt_summary}` : "" }}</small>
    <label>
      <input
        type="checkbox"
        :checked="source.status === 'human-reviewed'"
        @change="toggleAiSourceReview(Number(source.line), $event)"
      />
      Human reviewed
    </label>
  </article>
  <article v-for="section in active.compile?.semantic.ai_assisted_sections || []" :key="`ai-section-${section.line}`" class="snapshot-row">
    <p>{{ section.heading || "Document body" }}</p>
    <small>Line {{ section.line }} | {{ section.status }} | {{ section.reviewed_by || "unreviewed" }}{{ section.reviewed_at ? ` | ${section.reviewed_at}` : "" }}</small>
    <label>
      <input
        type="checkbox"
        :checked="section.status === 'human-reviewed'"
        @change="toggleAiSectionReview(Number(section.line), $event)"
      />
      Human reviewed
    </label>
  </article>
  <SuggestionBar
    :suggestions="documentSuggestions"
    :active-id="activeSuggestionId"
    @select="activeSuggestionId = $event"
    @accept="applySuggestions([$event], true)"
    @reject="applySuggestions([$event], false)"
    @accept-scope="applySuggestions('all', true, $event === 'section')"
    @reject-scope="applySuggestions('all', false, $event === 'section')"
  />
  <button type="button" :disabled="passesBusy" @click="runModelPasses">Run model review</button>
  <p v-if="passesError" class="review-pass-error">{{ passesError }}</p>
  <ReviewQueue
    :items="queueItems"
    :active-id="queueActiveId"
    @action="onQueueAction"
    @accept-and-next="onQueueAcceptAndNext"
    @select="queueActiveId = $event"
  />
  <section class="review-threads" aria-label="Review threads">
    <h3>Threads</h3>
    <label class="review-require-reason">
      <input v-model="reviewRequireReason" type="checkbox" /> Require a reason to resolve
    </label>
    <CommentList
      :threads="reviewThreads"
      :resolutions="reviewResolutions"
      :filter="reviewFilter"
      :me="reviewMe"
      @update:filter="reviewFilter = $event"
      @select="reviewSelectedId = $event"
    />
    <CommentThread
      v-if="reviewSelectedThread"
      :thread="reviewSelectedThread"
      :resolution="reviewResolutions[reviewSelectedThread.id] ?? { status: 'orphaned' }"
      :require-reason="reviewRequireReason"
      :active="true"
      @reply="onThreadReply"
      @resolve="onThreadResolve"
      @reopen="onThreadReopen"
      @defer="onThreadDefer"
      @assign="onThreadAssign"
      @jump="() => {}"
      @reattach="() => {}"
      @respond="onThreadRespond"
    />
    <ResponseDraft
      v-if="responseDraft"
      :reply="responseDraft.reply"
      :edit="responseDraft.edit"
      :unaddressed="responseDraft.unaddressed"
      :notice="responseDraft.notice"
      :busy="responseBusy"
      @post-reply="onPostReply"
      @apply-edit="onApplyEdit"
      @apply-and-resolve="onApplyAndResolve"
      @discard="discardResponse"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { useDocumentsStore } from '../../stores/documents';
import { useReviewStore } from '../../stores/review';
import CommentList, { type CommentFilter } from '../../components/review/CommentList.vue';
import CommentThread from '../../components/review/CommentThread.vue';
import SuggestionBar from '../../components/review/SuggestionBar.vue';
import ReviewQueue from '../../components/review/ReviewQueue.vue';
import { collectReviewItems } from '../../lib/review/queue.js';
import { visibleFindings } from '../../lib/review/passes.js';
import ResponseDraft from '../../components/review/ResponseDraft.vue';
import { useCommentResponse } from '../../composables/useCommentResponse.js';
import { useReviewPass } from '../../composables/useReviewPass.js';
import { aiStream } from '../../composables/useAiStream.js';
import { setReviewCommentState } from '../../lib/reviewMarkers.js';
import { parseSuggestions, resolveChanges } from '../../lib/review/suggestions.js';
import { outline, sectionAt } from '../../lib/editor/structure.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';

const store = useDocumentsStore();
const review = useReviewStore();
const reviewFilter = ref<CommentFilter>('open');
const reviewSelectedId = ref<string | null>(null);
const reviewRequireReason = ref(localStorage.getItem('neditor.review.requireResolveReason') === 'true');
const reviewMe = 'local';
const reviewDocId = computed(() => String(store.activeId));
const reviewThreads = computed(() => review.byDoc[reviewDocId.value]?.file.threads ?? []);
const reviewResolutions = computed(() => review.byDoc[reviewDocId.value]?.resolutions ?? {});
const reviewSelectedThread = computed(
  () => reviewThreads.value.find((thread) => thread.id === reviewSelectedId.value) ?? null,
);
watch(reviewRequireReason, (value) => {
  localStorage.setItem('neditor.review.requireResolveReason', String(value));
});
function onThreadReply(body: string) {
  if (reviewSelectedId.value) review.reply(reviewDocId.value, reviewSelectedId.value, body);
}
function onThreadResolve(reason: string | null) {
  const id = reviewSelectedId.value;
  if (!id) return;
  review.setStatus(reviewDocId.value, id, 'resolved');
  if (reason) review.reply(reviewDocId.value, id, `Resolved: ${reason}`);
}
function onThreadReopen() {
  if (reviewSelectedId.value) review.setStatus(reviewDocId.value, reviewSelectedId.value, 'open');
}
function onThreadDefer() {
  if (reviewSelectedId.value) review.setStatus(reviewDocId.value, reviewSelectedId.value, 'deferred');
}
function onThreadAssign(label: string) {
  if (reviewSelectedId.value) review.setAssignee(reviewDocId.value, reviewSelectedId.value, label);
}
const suggestionText = computed(() => store.activeDocument?.text ?? '');
const activeSections = computed(() =>
  outline(EditorState.create({ doc: suggestionText.value, extensions: [markdown()] })),
);
const queueItems = computed(() =>
  collectReviewItems({
    doc: suggestionText.value,
    sections: activeSections.value,
    threads: reviewThreads.value,
    resolutions: new Map(Object.entries(reviewResolutions.value)),
    hunks: [],
    suggestions: documentSuggestions.value,
    diagnostics: (active.value?.compile?.diagnostics ?? []) as any,
    aiFindings: visibleFindings(modelFindings.value, review.dismissedHashes(reviewDocId.value)).map((finding) => ({
        id: finding.hash,
        severity: finding.severity,
        title: finding.problem,
        from: finding.from,
        to: finding.to,
      })),
    dismissed: review.dismissedHashes(reviewDocId.value),
  }),
);
const queueActiveId = ref<string | null>(null);
const {
  findings: modelFindings,
  busy: passesBusy,
  error: passesError,
  run: runPasses,
} = useReviewPass();
async function runModelPasses() {
  const text = suggestionText.value;
  const sections = activeSections.value;
  await runPasses(['evidence'], text, sections, {
    async generate({ system, userText, jsonSchema, signal }) {
      const request = {
        runId: crypto.randomUUID(),
        provider: 'ollama',
        endpoint: store.aiProviderDefaults.endpoint ?? null,
        workspaceRoot: store.workspaceRoot || null,
        model: store.aiProviderDefaults.model || 'provider-default',
        system,
        user: [{ type: 'text', text: userText }],
        history: [],
        maxOutputTokens: 1024,
        contextTokens: null,
        effort: 'low',
        temperature: null,
        raw: false,
        jsonSchema,
        tools: [],
        timeoutIdleSecs: 120,
        role: null,
      };
      let output = '';
      const handle = aiStream(request as never, (event) => {
        if (event.type === 'text') output += event.delta;
      });
      const onAbort = () => void handle.cancel();
      signal.addEventListener('abort', onAbort, { once: true });
      try {
        await handle.done;
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
      return output;
    },
  });
}
const {
  busy: responseBusy,
  draft: responseDraft,
  respond: respondToThread,
  discard: discardResponse,
} = useCommentResponse();
function onThreadRespond() {
  const thread = reviewSelectedThread.value;
  if (!thread) return;
  const resolution = reviewResolutions.value[thread.id];
  const from = resolution && 'from' in resolution ? resolution.from : thread.anchor.start;
  void respondToThread(thread, suggestionText.value, { from, to: from });
}
function onPostReply(text: string) {
  if (reviewSelectedId.value) review.reply(reviewDocId.value, reviewSelectedId.value, text, 'ai');
  discardResponse();
}
function onApplyEdit() {
  const edit = responseDraft.value?.edit;
  if (!edit) return;
  const text = suggestionText.value;
  const index = text.indexOf(edit.before);
  if (index < 0 || text.indexOf(edit.before, index + 1) >= 0) {
    store.statusMessage = 'The suggested edit no longer matches exactly once.';
    return;
  }
  store.updateText(
    store.activeId,
    text.slice(0, index) + edit.after + text.slice(index + edit.before.length),
  );
}
function onApplyAndResolve(_text: string) {
  const edit = responseDraft.value?.edit;
  const threadId = reviewSelectedId.value;
  onApplyEdit();
  if (!threadId) return;
  if (edit) review.reply(reviewDocId.value, threadId, `Resolution: ${edit.before} -> ${edit.after}`, 'ai');
  review.setStatus(reviewDocId.value, threadId, 'resolved');
  const marked = setReviewCommentState(suggestionText.value, threadId, 'resolved');
  if (marked) store.updateText(store.activeId, marked);
  discardResponse();
}
function onQueueAction(itemId: string, action: string) {
  const item = queueItems.value.find((entry) => entry.id === itemId);
  if (!item) return;
  if ((action === 'accept' || action === 'reject') && item.source === 'suggestion') {
    applySuggestions([itemId.replace('suggestion:', '')], action === 'accept');
  } else if (action === 'resolve' && item.source === 'comment') {
    review.setStatus(reviewDocId.value, itemId.replace('comment:', ''), 'resolved');
  } else if (action === 'reply' && item.source === 'comment') {
    reviewSelectedId.value = itemId.replace('comment:', '');
  } else if (action === 'jump' && item.source === 'comment') {
    reviewSelectedId.value = itemId.replace('comment:', '');
  } else if (action === 'dismiss' && item.source === 'aiPass') {
    review.dismiss(reviewDocId.value, itemId.replace('aiPass:', ''));
  }
  queueActiveId.value = itemId;
}
function onQueueAcceptAndNext(itemId: string) {
  // Pick the next item before accepting: the queue recomputes afterwards.
  const index = queueItems.value.findIndex((entry) => entry.id === itemId);
  const next =
    queueItems.value.slice(index + 1).find((entry) => entry.status === 'open') ??
    queueItems.value.slice(0, index).find((entry) => entry.status === 'open');
  onQueueAction(itemId, 'accept');
  queueActiveId.value = next?.id ?? null;
}
const documentSuggestions = computed(() => parseSuggestions(suggestionText.value));
const activeSuggestionId = ref<string | null>(null);
function applySuggestions(ids: string[] | 'all', accept: boolean, sectionOnly = false) {
  let chosen: string[] | 'all' = ids;
  if (sectionOnly && ids !== 'all') {
    const state = EditorState.create({ doc: suggestionText.value, extensions: [markdown()] });
    const first = documentSuggestions.value.find((suggestion) => suggestion.id === ids[0]);
    const section = first ? sectionAt(state, first.from) : null;
    chosen = section
      ? documentSuggestions.value
          .filter((suggestion) => suggestion.from >= section.from && suggestion.to <= section.to)
          .map((suggestion) => suggestion.id)
      : ids;
  }
  let next = suggestionText.value;
  for (const change of resolveChanges(suggestionText.value, chosen, accept)) {
    next = next.slice(0, change.from) + change.insert + next.slice(change.to);
  }
  store.updateText(store.activeId, next);
  activeSuggestionId.value = null;
  void outline; // imported for the section helper's state type
}
const _ctx = inject('sidebarCtx') as Record<string, any>;
const {
  active,
  activeAgentControlCenter,
  activeClaimSourceMatchByLine,
  activeClaimSourceMatches,
  activeReviewEvidenceRun,
  appendAllQualityStepAssistance,
  appendQualityStepAssistance,
  applyReleaseMetadataScaffold,
  changeNoteText,
  inputValue,
  insertChangeNote,
  insertClaimEvidenceMatrix,
  insertProductionReadinessWorkOrders,
  insertQualityImprovementReport,
  insertQualityReviewNotes,
  insertReleaseEvidenceDashboard,
  insertReleaseReadinessAudit,
  insertReviewComment,
  insertReviewEvidenceAudit,
  openAgentWorkspace,
  openConfigurationSetup,
  openQualityAgent,
  productionReadinessWorkOrders,
  qualityImprovementRecommendations,
  qualityRecommendationSummary,
  qualityReviewNotes,
  qualityStepAssistance,
  refreshReviewEvidenceSnapshot,
  releaseChecklistHelp,
  releaseChecklistSummary,
  releaseEvidenceDashboard,
  releaseReadinessChecklist,
  releaseStatuses,
  reviewCommentText,
  reviewEvidenceSnapshotSummary,
  reviewSummary,
  runAgentControlAction,
  runAgentPlanDistribution,
  runAgentPlanReview,
  runQualityReview,
  setApprovalTimestampNow,
  setDocumentStatus,
  setFrontMatterField,
  styleGuideFindings,
  toggleAiSectionReview,
  toggleAiSourceReview,
} = _ctx;
</script>
