<script setup lang="ts">
const { data: board } = await useFetch('/api/leaderboard', { query: { limit: 200 } });
const FILTERS = { all: 'All', stuck: 'Got stuck', passed: 'Finished everything' };
const filter = ref<keyof typeof FILTERS>('all');
const worstFirst = ref(false);
const sites = computed(() => {
  const rows = (board.value ?? []).filter((s) => {
    const passed = s.tasks.every((t) => t.passed === t.attempts);
    return filter.value === 'all' || (filter.value === 'passed') === passed;
  });
  return worstFirst.value ? rows.reverse() : rows;
});
useSeoMeta({ title: 'Leaderboard: which websites can AI agents use?', description: 'Agent-Ready Scores for popular websites, from a real browser agent.' });
</script>

<template>
  <h1>Which websites can AI use?</h1>
  <p class="lede">The same AI agent tried the same three tasks on every site, three times each. Point at a site to watch, or open it for the full report.</p>

  <template v-if="board?.length">
    <div class="controls">
      <button v-for="(label, key) in FILTERS" :key="key" type="button" :aria-pressed="filter === key" @click="filter = key">{{ label }}</button>
      <button type="button" class="sort" @click="worstFirst = !worstFirst">{{ worstFirst ? 'Lowest score first' : 'Highest score first' }}</button>
    </div>
    <div class="tiles"><SiteTile v-for="s in sites" :key="s.id" :site="s" /></div>
  </template>
  <p v-else class="muted">No sites tested yet.</p>

  <section class="own"><h2>How does your site do?</h2><ScanForm /></section>
</template>

<style scoped>
.controls { display: flex; flex-wrap: wrap; gap: 6px; margin: 32px 0 20px; }
.controls button { background: none; color: var(--muted); border: 1px solid var(--line); font-size: 14px; font-weight: 500; padding: 8px 14px; }
.controls button:hover { color: var(--fg); filter: none; }
.controls button[aria-pressed=true] { background: var(--soft); color: var(--fg); }
.controls .sort { margin-left: auto; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 20px; }
.own { max-width: 620px; margin-top: 72px; }
@media (max-width: 600px) { .controls .sort { margin-left: 0; } }
</style>
