<template>
  <section class="style-inspector" role="dialog" aria-label="Style inspector">
    <header>
      <h2>Style inspector</h2>
      <button type="button" @click="emit('close')">Close</button>
    </header>
    <table class="style-leaves">
      <thead>
        <tr>
          <th scope="col">Leaf</th>
          <th scope="col">Value</th>
          <th scope="col">Source</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="leaf in leaves" :key="leaf.path.join('.')">
          <td>{{ leaf.label }}</td>
          <td>{{ String(leaf.value) }}</td>
          <td :data-source="leafSource(metadata, leaf.path)">{{ leafSource(metadata, leaf.path) }}</td>
          <td>
            <button type="button" @click="emit('resetOverride', leaf.path)">Reset override</button>
          </td>
        </tr>
      </tbody>
    </table>
    <form class="style-inspector-save" @submit.prevent="emit('saveAsProfile', slug)">
      <label>
        Profile slug
        <input v-model="slug" aria-label="Profile slug" placeholder="client" />
      </label>
      <button type="submit" :disabled="!slug.trim()">Save as profile</button>
    </form>
    <form class="style-inspector-apply" @submit.prevent="emit('applyProfile', applySlug)">
      <label>
        Apply profile
        <input v-model="applySlug" aria-label="Apply profile slug" placeholder="client" />
      </label>
      <button type="submit" :disabled="!applySlug.trim()">Apply profile</button>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { formatLeaves, leafSource, type FormatProfileJson } from "../lib/format/provenance.js";

const props = defineProps<{
  profile: FormatProfileJson;
  metadata: Record<string, unknown>;
}>();

const emit = defineEmits<{
  close: [];
  saveAsProfile: [slug: string];
  applyProfile: [slug: string];
  resetOverride: [path: string[]];
}>();

const leaves = computed(() => formatLeaves(props.profile));
const slug = ref("");
const applySlug = ref("");
</script>
