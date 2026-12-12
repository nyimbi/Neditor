<template>
  <section class="asset-list" aria-label="Assets">
    <section aria-label="Missing assets">
      <h4>Missing ({{ missing.length }})</h4>
      <p v-if="missing.length === 0" class="asset-empty">Every linked image exists.</p>
      <button
        v-for="item in missing"
        :key="`${item.document}:${item.line}:${item.link}`"
        type="button"
        @click="emit('open', item.document, item.line)"
      >
        {{ item.document }}:{{ item.line }} {{ item.link }}
      </button>
    </section>
    <section aria-label="Unused assets">
      <h4>Unused ({{ unused.length }})</h4>
      <p v-if="unused.length === 0" class="asset-empty">Every asset is referenced.</p>
      <article v-for="item in unused" :key="item.path" class="asset-row">
        <span>{{ item.path }} ({{ item.bytes }} bytes)</span>
        <button type="button" @click="moveToTrash(item.path)">Move to Trash</button>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import type { MissingAsset, UnusedAsset } from "../../lib/ipc/assets.js";

const props = defineProps<{
  missing: MissingAsset[];
  unused: UnusedAsset[];
  workspaceRoot: string | null;
}>();

const emit = defineEmits<{ open: [document: string, line: number]; refresh: [] }>();

async function moveToTrash(path: string) {
  if (!props.workspaceRoot) return;
  const name = path.split("/").pop() ?? path;
  if (!window.confirm(`Move "${name}" to the Trash?`)) return;
  await invoke("trash_asset", { workspaceRoot: props.workspaceRoot, relativePath: path });
  emit("refresh");
}
</script>
