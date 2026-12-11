<template>
  <section class="comment-list" aria-label="Comments">
    <div class="comment-filters" role="group" aria-label="Comment filters">
      <label v-for="option in FILTERS" :key="option.value">
        <input
          type="radio"
          name="comment-filter"
          :value="option.value"
          :checked="filter === option.value"
          @change="emit('update:filter', option.value)"
        />
        {{ option.label }}
      </label>
    </div>
    <p v-if="sorted.length === 0" class="comment-empty">No comments match this filter.</p>
    <ol class="comment-list-items">
      <li v-for="thread in sorted" :key="thread.id">
        <button
          type="button"
          class="comment-list-item"
          :class="{ 'is-selected': selectedId === thread.id }"
          @click="select(thread.id)"
        >
          <strong>{{ thread.messages[0]?.body || "Comment" }}</strong>
          <small>{{ thread.status }}{{ thread.assignee ? ` · ${thread.assignee}` : "" }}</small>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { Resolution } from "../../lib/review/anchors.js";
import type { Thread } from "../../lib/review/threads.js";

export type CommentFilter = "open" | "mine" | "unresolved" | "needsReanchor" | "resolved";

const FILTERS: { value: CommentFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "mine", label: "Mine" },
  { value: "unresolved", label: "Unresolved" },
  { value: "needsReanchor", label: "Needs reattach" },
  { value: "resolved", label: "Resolved" },
];

const props = defineProps<{
  threads: Thread[];
  resolutions: Record<string, Resolution>;
  filter: CommentFilter;
  me: string;
}>();

const emit = defineEmits<{
  "update:filter": [filter: CommentFilter];
  select: [id: string];
}>();

const selectedId = ref<string | null>(null);

function select(id: string) {
  selectedId.value = id;
  emit("select", id);
}

function matches(thread: Thread): boolean {
  const resolution = props.resolutions[thread.id];
  switch (props.filter) {
    case "open":
      return thread.status === "open" || thread.status === "inProgress";
    case "mine":
      return thread.assignee === props.me;
    case "unresolved":
      return thread.status !== "resolved";
    case "needsReanchor":
      return resolution?.status === "ambiguous" || resolution?.status === "orphaned";
    case "resolved":
      return thread.status === "resolved";
  }
}

const sorted = computed(() =>
  props.threads
    .filter(matches)
    .sort((a, b) => {
      const fromA = props.resolutions[a.id];
      const fromB = props.resolutions[b.id];
      const posA = fromA && "from" in fromA ? fromA.from : Number.MAX_SAFE_INTEGER;
      const posB = fromB && "from" in fromB ? fromB.from : Number.MAX_SAFE_INTEGER;
      return posA - posB;
    }),
);
</script>
