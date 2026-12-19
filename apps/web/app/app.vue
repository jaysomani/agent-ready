<template>
  <div class="shell">
    <header>
      <NuxtLink to="/" class="brand"><img src="/favicon.svg" alt="" width="22" height="22" /> Agent Ready</NuxtLink>
      <nav>
        <NuxtLink to="/leaderboard">Leaderboard</NuxtLink>
        <a v-if="repoUrl" :href="repoUrl" rel="noopener">CLI on GitHub</a>
      </nav>
    </header>
    <main><NuxtPage /></main>
    <footer>
      Scores come from a real browser agent attempting each task 3 times. Sign-up forms are never submitted.
      <NuxtLink to="/method">How scoring works</NuxtLink>
      <div v-if="hostedBy.name" class="hosted">Hosted on <a :href="hostedBy.url || undefined" rel="noopener" target="_blank">{{ hostedBy.name }}</a></div>
    </footer>
  </div>
</template>

<script setup lang="ts">
const { repoUrl, hostedByName, hostedByUrl } = useRuntimeConfig().public;
const hostedBy = { name: hostedByName, url: hostedByUrl };
</script>

<style>
:root { --fg: #18181b; --muted: #71717a; --line: #e4e4e7; --bg: #fff; --soft: #f4f4f5; --ok: #16a34a; --warn: #d97706; --bad: #dc2626; --accent: #18181b; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--fg); background: var(--bg); }
a { color: inherit; }
.shell { max-width: 980px; margin: 0 auto; padding: 0 20px; }
header { display: flex; justify-content: space-between; align-items: center; padding: 18px 0; }
header nav { display: flex; gap: 20px; font-size: 15px; }
header nav a { text-decoration: none; color: var(--muted); }
.brand { display: flex; gap: 8px; align-items: center; font-weight: 700; text-decoration: none; }
footer { color: var(--muted); font-size: 14px; border-top: 1px solid var(--line); margin-top: 64px; padding: 24px 0 40px; }
footer a { margin-left: 6px; }
footer .hosted { margin-top: 8px; }
footer .hosted a { margin-left: 0; }
h1 { font-size: 44px; line-height: 1.1; letter-spacing: -0.02em; margin: 48px 0 12px; }
h2 { font-size: 22px; margin: 40px 0 12px; }
.muted { color: var(--muted); }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
input[type=text], input[type=email], input[type=url] { flex: 1; min-width: 220px; font: inherit; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; }
button, .btn { font: inherit; font-weight: 600; padding: 12px 18px; border-radius: 10px; border: 0; background: var(--accent); color: #fff; cursor: pointer; text-decoration: none; display: inline-block; }
button:disabled { opacity: .6; cursor: default; }
.btn.light { background: var(--soft); color: var(--fg); }
.error { color: var(--bad); margin-top: 8px; }
table { width: 100%; border-collapse: collapse; }
td, th { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--line); }
th { color: var(--muted); font-weight: 500; font-size: 14px; }
.pill { display: inline-block; min-width: 46px; text-align: center; padding: 2px 10px; border-radius: 999px; color: #fff; font-weight: 700; font-size: 14px; }
.card { border: 1px solid var(--line); border-radius: 14px; padding: 18px 20px; margin: 14px 0; }
code { background: var(--soft); padding: 2px 6px; border-radius: 6px; font-size: 14px; }
</style>
