<script setup lang="ts">
const { repoUrl } = useRuntimeConfig().public;
const { data: board } = await useFetch('/api/leaderboard', { query: { limit: 200 } });
const withReplay = computed(() => (board.value ?? []).filter((s) => s.replay?.frames.length));

// Only reports that recorded what the agent saw can be shown through the lens. Canva goes first: a clear, real block.
const FEATURED = ['canva.com', 'slack.com', 'hubspot.com', 'clickup.com'];
const lensSites = computed(() => {
  const rank = (host: string) => (FEATURED.indexOf(host) + 1 || 99);
  return withReplay.value.filter((s) => s.replay!.frames.every((f) => f.seen.length)).sort((a, b) => rank(a.host) - rank(b.host)).slice(0, 4);
});
const runs = computed<Run[]>(() =>
  lensSites.value.map((s) => ({ key: s.id, label: s.host, task: s.replay!.task, success: s.replay!.success, reason: s.replay!.reason, frames: s.replay!.frames, score: s.score, href: `/r/${s.id}` })),
);
// Three of the best and three of the worst.
const preview = computed(() => (withReplay.value.length > 6 ? [...withReplay.value.slice(0, 3), ...withReplay.value.slice(-3)] : withReplay.value));

useSeoMeta({
  title: 'Agent Ready: see your website the way AI does',
  description: 'A real AI agent tries to find pricing, sign up and start a trial on your site. See where it gets stuck and get a score out of 100.',
  ogTitle: 'See your website the way AI does',
});
</script>

<template>
  <section class="intro">
    <div>
      <h1>See your website <mark>the way AI does</mark></h1>
      <p class="lede">Our AI agent doesn't see your design. It gets a list of labels, and sometimes it gets stuck. Move over the page to look through its eyes.</p>
    </div>
    <ScanForm />
  </section>

  <LensStage v-if="runs.length" :runs="runs" />

  <BeTheAgent v-if="runs.length" :sites="lensSites" />

  <section v-if="preview.length" class="board">
    <div class="title"><h2>How popular websites did</h2><NuxtLink to="/leaderboard">See all {{ board?.length }} sites</NuxtLink></div>
    <div class="tiles"><SiteTile v-for="s in preview" :key="s.id" :site="s" /></div>
  </section>

  <section class="close">
    <h2>What does AI see on <mark>your</mark> website?</h2>
    <ScanForm />
    <p v-if="repoUrl" class="muted">Or run the same test on your own computer. It is free and <a :href="repoUrl" rel="noopener">open source on GitHub</a>.</p>
  </section>
</template>

<style scoped>
.intro { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 40px; align-items: end; margin: 16px 0 26px; }
.intro h1 { margin-top: 0; line-height: 1.16; font-size: clamp(36px, 4vw, 52px); }
mark { background: var(--agent); color: var(--bg); padding: 0 .14em; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.board { margin-top: 72px; }
.title { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
.title h2 { margin: 0; }
.title a { color: var(--muted); }
.title a:hover { color: var(--fg); }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 20px; }
.close { margin-top: 110px; display: grid; justify-items: center; text-align: center; gap: 26px; }
.close h2 { font-size: clamp(34px, 5.4vw, 72px); line-height: 1.12; letter-spacing: -0.04em; margin: 0; max-width: 15ch; text-wrap: balance; }
.close > div { width: min(100%, 520px); }
.close p { margin: 0; font-size: 15px; }
@media (max-width: 860px) { .intro { grid-template-columns: minmax(0, 1fr); gap: 24px; } }
</style>
