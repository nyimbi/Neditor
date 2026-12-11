<template>
  <section class="response-draft" aria-label="AI response draft">
    <label>
      Reply
      <textarea v-model="replyText" rows="3" aria-label="Draft reply" />
    </label>
    <p v-if="edit" class="response-edit">
      Edit: <del>{{ edit.before }}</del> <ins>{{ edit.after }}</ins>
    </p>
    <p v-if="unaddressed.length" class="response-unaddressed">
      Not addressed: {{ unaddressed.join("; ") }}
    </p>
    <p v-if="notice" class="response-notice">{{ notice }}</p>
    <p v-if="busy" class="response-busy" role="status">Drafting a response…</p>
    <div class="response-actions">
      <button type="button" :disabled="busy || !replyText.trim()" @click="emit('postReply', replyText)">
        Post reply
      </button>
      <button v-if="edit" type="button" :disabled="busy" @click="emit('applyEdit')">Apply edit</button>
      <button v-if="edit" type="button" :disabled="busy" @click="emit('applyAndResolve', replyText)">
        Apply and resolve
      </button>
      <button type="button" @click="emit('discard')">Discard</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{
  reply: string;
  edit: { before: string; after: string } | null;
  unaddressed: string[];
  notice: string | null;
  busy: boolean;
}>();

const emit = defineEmits<{
  postReply: [text: string];
  applyEdit: [];
  applyAndResolve: [text: string];
  discard: [];
}>();

const replyText = ref(props.reply);
watch(
  () => props.reply,
  (reply) => {
    replyText.value = reply;
  },
);
</script>
