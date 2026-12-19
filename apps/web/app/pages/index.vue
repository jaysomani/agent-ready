<script setup lang="ts">
const { data: board } = await useFetch('/api/leaderboard', { query: { limit: 10 } });
useSeoMeta({
  title: 'Agent Ready: can AI agents use your website?',
  description: 'A real browser agent tries to sign up, find pricing and start a trial on your site, then gives you a score out of 100 with replays of every failure.',
  ogTitle: 'Can AI agents use your website?',
});
</script>

<template>
  <section>
    <h1>Can AI agents actually<br />use your website?</h1>
    <p class="muted" style="font-size: 19px; max-width: 640px">
      A real browser agent tries to sign up, find your pricing and start a trial. You get a score out of 100, the step where it got stuck,
      and a replay of every failure.
    </p>
    <ScanForm />
    <p class="muted" style="font-size: 14px">Free · takes 2–5 minutes · public report · sign-up forms are filled but never submitted</p>
  </section>

  <section v-if="board?.length">
    <h2>Leaderboard</h2>
    <table>
      <thead><tr><th>Site</th><th>Score</th></tr></thead>
      <tbody>
        <tr v-for="row in board" :key="row.id">
          <td><NuxtLink :to="`/r/${row.id}`">{{ row.host }}</NuxtLink></td>
          <td><ScorePill :score="row.score" /></td>
        </tr>
      </tbody>
    </table>
    <p><NuxtLink to="/leaderboard">See all</NuxtLink></p>
  </section>

  <section>
    <h2>Run it locally</h2>
    <p>The same checks are free and open source. Bring your own model key.</p>
    <p><code>npx agent-ready scan yoursite.com</code></p>
  </section>

  <WaitlistForm source="home" />
</template>
