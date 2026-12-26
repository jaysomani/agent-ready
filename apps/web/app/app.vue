<template>
  <div class="shell">
    <header>
      <NuxtLink to="/" class="brand"><img src="/favicon.svg" alt="" width="26" height="26" /> Agent Ready</NuxtLink>
      <nav>
        <NuxtLink to="/leaderboard">Leaderboard</NuxtLink>
        <a v-if="repoUrl" :href="repoUrl" rel="noopener">CLI on GitHub</a>
      </nav>
    </header>
    <main><NuxtPage /></main>
    <footer>
      <p>Scores come from a real browser agent attempting each task 3 times. Sign-up forms are never submitted. Independent project, not connected to the companies tested. <NuxtLink to="/method">How scoring works</NuxtLink></p>
      <HostedBadge />
    </footer>
  </div>
</template>

<script setup lang="ts">
const { repoUrl } = useRuntimeConfig().public;
</script>

<style>
:root {
  color-scheme: dark;
  --bg: #0b0d11; --panel: #13161c; --soft: #1b1f27; --line: #272c36; --fg: #f1f3f6; --muted: #9aa3b2;
  --ok: #3fd98b; --warn: #ff9f43; --bad: #ff6464; --agent: #ffe14d; --accent: #ffe14d;
  --mono: ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, monospace;
}
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--fg); background: var(--bg); -webkit-font-smoothing: antialiased; }
a { color: inherit; }
:focus-visible { outline: 2px solid var(--agent); outline-offset: 3px; }
.shell { max-width: 1280px; margin: 0 auto; padding: 0 24px; }
header { position: sticky; top: 0; z-index: 10; background: var(--bg); display: flex; justify-content: space-between; align-items: center; padding: 14px 0; }
header nav { display: flex; gap: 22px; font-size: 15px; }
header nav a { text-decoration: none; color: var(--muted); }
header nav a:hover, header nav a.router-link-active { color: var(--fg); }
.brand { display: flex; gap: 8px; align-items: center; font-weight: 700; text-decoration: none; white-space: nowrap; }
footer { color: var(--muted); font-size: 14px; border-top: 1px solid var(--line); margin-top: 110px; padding: 24px 0 40px; }
footer { display: flex; justify-content: space-between; align-items: center; gap: 16px 32px; flex-wrap: wrap; }
footer p { margin: 0; flex: 1 1 420px; }
h1 { font-size: clamp(36px, 4.6vw, 60px); line-height: 1.04; letter-spacing: -0.035em; margin: 40px 0 14px; text-wrap: balance; }
h2 { font-size: 26px; letter-spacing: -0.02em; margin: 40px 0 12px; }
.lede { color: var(--muted); font-size: 19px; max-width: 58ch; margin: 0; }
.muted { color: var(--muted); }
.reading { max-width: 860px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
input[type=text], input[type=email], input[type=url] { flex: 1; min-width: 200px; font: inherit; color: var(--fg); background: var(--panel); padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; }
input::placeholder { color: var(--muted); }
button, .btn { font: inherit; font-weight: 600; padding: 12px 18px; border-radius: 10px; border: 0; background: var(--accent); color: var(--bg); cursor: pointer; text-decoration: none; display: inline-block; }
button:hover, .btn:hover { filter: brightness(.9); }
button:disabled { opacity: .6; cursor: default; }
.btn.light { background: var(--soft); color: var(--fg); }
.btn.light:hover { filter: brightness(1.25); }
.error { color: var(--bad); margin: 8px 0 0; }
.pill { display: inline-block; min-width: 46px; text-align: center; padding: 2px 10px; border-radius: 999px; color: var(--bg); font-weight: 700; font-size: 14px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 18px 20px; margin: 14px 0; }
code { font-family: var(--mono); background: var(--soft); padding: 2px 6px; border-radius: 6px; font-size: 14px; }
@media (max-width: 600px) { .shell { padding: 0 16px; } header nav { gap: 14px; font-size: 14px; } }
</style>
