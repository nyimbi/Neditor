<template>
  <article
    class="comment-thread"
    :class="{ 'is-active': active }"
    :aria-current="active ? 'true' : undefined"
    :data-thread-id="thread.id"
  >
    <header class="comment-thread-header">
      <strong>{{ thread.messages[0]?.author.name || "local" }}</strong>
      <span class="comment-status">{{ thread.status }}</span>
      <span v-if="thread.assignee" class="comment-assignee">{{ thread.assignee }}</span>
    </header>
    <p v-if="anchorState" class="comment-anchor-state">{{ anchorState }}</p>
    <ol class="comment-messages">
      <li v-for="message in thread.messages" :key="message.id">
        <small>{{ message.author.name }} · {{ message.at }}</small>
        <p>{{ message.body }}</p>
      </li>
    </ol>
    <div class="comment-actions">
      <button type="button" @click="emit('jump')">Jump</button>
      <button type="button" @click="replying = !replying">Reply</button>
      <button v-if="thread.status !== 'resolved'" type="button" @click="resolving = !resolving">Resolve</button>
      <button v-else type="button" @click="emit('reopen')">Reopen</button>
      <button v-if="thread.status !== 'deferred'" type="button" @click="emit('defer')">Defer</button>
      <button type="button" @click="emit('reattach')">Reattach</button>
      <button type="button" @click="emit('respond')">Respond with AI</button>
      <label class="comment-assign">
        Assignee
        <input
          :value="thread.assignee ?? ''"
          aria-label="Assignee"
          @change="emit('assign', ($event.target as HTMLInputElement).value)"
        />
      </label>
    </div>
    <form v-if="replying" class="comment-reply" @submit.prevent="sendReply">
      <textarea v-model="replyText" aria-label="Reply" rows="2" />
      <button type="submit" :disabled="!replyText.trim()">Send</button>
    </form>
    <form v-if="resolving" class="comment-resolve" @submit.prevent="confirmResolve">
      <label>
        Reason
        <input v-model="reason" aria-label="Resolve reason" />
      </label>
      <button type="submit" :disabled="requireReason && !reason.trim()">Confirm</button>
    </form>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { Resolution } from "../../lib/review/anchors.js";
import type { Thread } from "../../lib/review/threads.js";

const props = defineProps<{
  thread: Thread;
  resolution: Resolution;
  requireReason: boolean;
  active: boolean;
}>();

const emit = defineEmits<{
  reply: [body: string];
  resolve: [reason: string | null];
  reopen: [];
  defer: [];
  assign: [label: string];
  jump: [];
  reattach: [];
  respond: [];
}>();

const replying = ref(false);
const resolving = ref(false);
const replyText = ref("");
const reason = ref("");

const anchorState = computed(() => {
  if (props.resolution.status === "ambiguous") return "Needs reattach";
  if (props.resolution.status === "orphaned") return "Orphaned";
  return "";
});

function sendReply() {
  if (!replyText.value.trim()) return;
  emit("reply", replyText.value);
  replyText.value = "";
  replying.value = false;
}

function confirmResolve() {
  if (props.requireReason && !reason.value.trim()) return;
  emit("resolve", reason.value.trim() || null);
  reason.value = "";
  resolving.value = false;
}
</script>
