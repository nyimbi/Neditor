<template>
  <section class="compliance-matrix" aria-label="Compliance matrix">
    <h3>Compliance</h3>
    <p v-if="rows.length === 0" class="compliance-empty">No requirements checked.</p>
    <table v-else>
      <thead>
        <tr>
          <th scope="col">Requirement</th>
          <th scope="col">Covered</th>
          <th scope="col">Gap</th>
          <th scope="col">Section</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.requirement.id" :data-covered="row.covered">
          <td>{{ row.requirement.text }}</td>
          <td>{{ row.covered }}</td>
          <td>{{ row.gap }}</td>
          <td>
            <button
              v-if="row.sectionId"
              type="button"
              @click="emit('jump', row.sectionId)"
            >
              Jump
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import type { MatrixRow } from "../../lib/review/compliance.js";

defineProps<{ rows: MatrixRow[] }>();
const emit = defineEmits<{ jump: [sectionId: string] }>();
</script>
