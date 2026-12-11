<template>
  <section class="review-queue" aria-label="Review queue">
    <p v-if="items.length === 0" class="review-queue-empty">Nothing to review.</p>
    <ol v-else ref="scroller" class="review-queue-items" @scroll="onScroll">
      <li
        v-for="item in windowed"
        :key="item.id"
        class="review-queue-row"
        :class="{ 'is-active': item.id === activeId }"
      >
        <button type="button" class="review-queue-item" @click="emit('select', item.id)">
          <span class="review-severity" :data-severity="item.severity">{{ item.severity }}</span>
          <span class="review-title">{{ item.title }}</span>
          <span class="review-source">{{ item.source }}</span>
        </button>
        <span class="review-queue-actions">
          <button
            v-for="action in item.actions"
            :key="action"
            type="button"
            @click="emit('action', item.id, action)"
          >
            {{ action }}
          </button>
          <button type="button" @click="emit('acceptAndNext', item.id)">Accept and next</button>
        </span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { ReviewAction, ReviewItem } from "../../lib/review/queue.js";

const props = defineProps<{ items: ReviewItem[]; activeId: string | null }>();

const emit = defineEmits<{
  action: [itemId: string, action: ReviewAction];
  acceptAndNext: [itemId: string];
  select: [itemId: string];
}>();

// Above this many items only a window renders, with fixed 44 px rows.
const WINDOW = 200;
const SLACK = 10;
const firstVisible = ref(0);
const visibleCount = ref(50);
const scroller = ref<HTMLElement | null>(null);

const ROW_HEIGHT = 44;

function onScroll() {
  const element = scroller.value;
  if (!element) return;
  firstVisible.value = Math.floor(element.scrollTop / ROW_HEIGHT);
  visibleCount.value = Math.ceil(element.clientHeight / ROW_HEIGHT);
}

const windowed = computed(() => {
  if (props.items.length <= WINDOW) return props.items;
  const from = Math.max(0, firstVisible.value - SLACK);
  const to = Math.min(props.items.length, firstVisible.value + visibleCount.value + SLACK);
  return props.items.slice(from, to);
});
</script>

<style scoped>
.review-queue-row {
  align-items: center;
  display: flex;
  gap: 4px;
  height: 44px;
  overflow: hidden;
}
.review-queue-item {
  flex: 1;
  min-width: 0;
}
</style>
