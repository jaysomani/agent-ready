<script setup lang="ts">
const { data: board } = await useFetch('/api/leaderboard', { query: { limit: 200 } });
useSeoMeta({ title: 'Leaderboard: which websites can AI agents use?', description: 'Agent-Ready Scores for popular websites, from a real browser agent.' });
</script>

<template>
  <h1>Leaderboard</h1>
  <p class="muted">Latest score for every site we have tested. Click a site to see where the agent got stuck.</p>
  <table v-if="board?.length">
    <thead><tr><th>#</th><th>Site</th><th>Score</th><th>Tested</th></tr></thead>
    <tbody>
      <tr v-for="(row, i) in board" :key="row.id">
        <td class="muted">{{ i + 1 }}</td>
        <td><NuxtLink :to="`/r/${row.id}`">{{ row.host }}</NuxtLink></td>
        <td><ScorePill :score="row.score" /></td>
        <td class="muted">{{ new Date(row.finished_at as any).toLocaleDateString() }}</td>
      </tr>
    </tbody>
  </table>
  <p v-else class="muted">No sites tested yet.</p>
  <h2>Test your own site</h2>
  <ScanForm />
</template>
