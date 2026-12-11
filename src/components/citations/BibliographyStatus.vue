<template>
  <section class="bibliography-status" aria-label="Bibliography status">
    <h3>Bibliography</h3>
    <div class="bibliography-group">
      <h4>Cited ({{ cited.length }})</h4>
      <p v-if="cited.length === 0" class="bibliography-empty">No cited entries.</p>
      <ul>
        <li v-for="key in cited" :key="`cited-${key}`">
          <button type="button" @click="emit('jump', key)">{{ key }}</button>
        </li>
      </ul>
    </div>
    <div class="bibliography-group">
      <h4>Uncited ({{ uncited.length }})</h4>
      <p v-if="uncited.length === 0" class="bibliography-empty">Every entry is cited.</p>
      <ul>
        <li v-for="key in uncited" :key="`uncited-${key}`">
          <button type="button" @click="emit('jump', key)">{{ key }}</button>
        </li>
      </ul>
    </div>
    <div class="bibliography-group">
      <h4>Missing ({{ missing.length }})</h4>
      <p v-if="missing.length === 0" class="bibliography-empty">No missing entries.</p>
      <ul>
        <li v-for="key in missing" :key="`missing-${key}`">
          <span>{{ key }}</span>
          <button type="button" @click="emit('search', key)">Search sources</button>
        </li>
      </ul>
      <button v-if="missing.length" type="button" @click="emit('addStubs', missing)">
        Add stubs
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
defineProps<{ cited: string[]; uncited: string[]; missing: string[] }>();

const emit = defineEmits<{
  jump: [key: string];
  search: [key: string];
  addStubs: [keys: string[]];
}>();
</script>
