<script setup lang="ts">
import type { ScanReport } from '@agentready/core';

interface Scan {
  id: string; url: string; host: string; status: 'queued' | 'running' | 'done' | 'failed'; score: number | null;
  report: ScanReport | null; progress: { task?: string; attempt?: number; steps?: number; message?: string } | null;
  error: string | null; queuePosition: number | null;
}

const route = useRoute();
const config = useRuntimeConfig();
const id = String(route.params.id);
const { data: scan, refresh, error } = await useFetch<Scan>(`/api/scans/${id}`);
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Report not found', fatal: true });

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  timer = setInterval(async () => {
    if (scan.value && (scan.value.status === 'done' || scan.value.status === 'failed')) return clearInterval(timer);
    await refresh();
  }, 2000);
});
onBeforeUnmount(() => clearInterval(timer));

const TITLES: Record<string, string> = { 'find-pricing': 'Find pricing', 'sign-up': 'Sign up', 'add-to-cart': 'Add to cart / start trial' };
const REASONS: Record<string, string> = {
  captcha: 'Blocked by a captcha', 'cookie-banner': 'Stuck behind a cookie banner', 'modal-trap': 'Trapped by a pop-up',
  'element-not-found': 'Could not click what it needed', loop: 'Went in circles', timeout: 'Ran out of steps or time',
  'gave-up': 'Gave up', 'navigation-error': 'Page failed to load', 'provider-error': 'Model error (not the site\'s fault)',
  'not-verified': 'Thought it was done, but was not',
};

const pageUrl = computed(() => `${config.public.siteUrl}/r/${id}`);
const shareText = computed(() => `Can AI agents use ${scan.value?.host}? It scored ${scan.value?.score}/100 on the Agent-Ready test.`);
const badgeMd = computed(() => `[![Agent-Ready Score](${config.public.siteUrl}/badge/${scan.value?.host}.svg)](${config.public.siteUrl}/site/${scan.value?.host})`);
const copied = ref(false);
async function copyBadge() {
  await navigator.clipboard.writeText(badgeMd.value);
  copied.value = true;
}

useSeoMeta({
  title: () => (scan.value?.status === 'done' ? `${scan.value.host} scores ${scan.value.score}/100 on Agent Ready` : `Testing ${scan.value?.host ?? 'site'}…`),
  description: () => `Can AI agents sign up, find pricing and start a trial on ${scan.value?.host}? See the score and replays of every failure.`,
  ogImage: () => (scan.value?.status === 'done' ? `${config.public.siteUrl}/og/${id}.png` : undefined),
  ogImageWidth: 1200,
  ogImageHeight: 630,
  twitterCard: 'summary_large_image',
});
</script>

<template>
  <div v-if="scan">
    <p class="muted" style="margin-top: 40px">Agent-Ready Score for</p>
    <h1 style="margin-top: 0">{{ scan.host }}</h1>

    <div v-if="scan.status === 'queued' || scan.status === 'running'" class="card">
      <b>{{ scan.status === 'queued' ? 'Waiting in line' : 'Agent is testing the site' }}</b>
      <p v-if="scan.status === 'queued'" class="muted">{{ scan.queuePosition ? `${scan.queuePosition} scan(s) ahead of you.` : 'Starting soon.' }}</p>
      <p v-else class="muted">
        {{ scan.progress?.task ?? 'Opening the site' }}<span v-if="scan.progress?.attempt">, attempt {{ scan.progress.attempt }} of 3</span>
        <span v-if="scan.progress?.steps"> · {{ scan.progress.steps }} steps so far</span>
      </p>
      <p class="muted" style="font-size: 14px">This page updates by itself. It usually takes 2–5 minutes.</p>
    </div>

    <div v-else-if="scan.status === 'failed'" class="card">
      <b>{{ scan.error }}</b>
      <p><NuxtLink :to="`/?url=${encodeURIComponent(scan.host)}`">Try again</NuxtLink></p>
    </div>

    <template v-else-if="scan.report">
      <div class="row" style="align-items: center; gap: 24px">
        <div style="font-size: 88px; font-weight: 800; line-height: 1"><ScorePill :score="scan.score" style="font-size: 64px; padding: 8px 24px" /></div>
        <div class="muted">
          Completion {{ scan.report.score.completion }}/60<br />
          Efficiency {{ scan.report.score.efficiency }}/20<br />
          Blockers {{ scan.report.score.blockers }}/20
        </div>
      </div>

      <section v-if="scan.report.blockers.length">
        <h2>What gets in an agent's way</h2>
        <ul>
          <li v-for="b in scan.report.blockers" :key="b.kind">{{ b.detail }} <span v-if="b.url" class="muted" style="font-size: 13px">({{ b.url }})</span></li>
        </ul>
      </section>

      <section v-for="t in scan.report.tasks" :key="t.task">
        <h2>{{ TITLES[t.task] }}: {{ Math.round(t.completionRate * 100) }}%</h2>
        <div v-for="a in t.attempts" :key="a.attempt" class="card" :style="{ borderLeft: `4px solid ${a.success ? 'var(--ok)' : 'var(--bad)'}` }">
          <b>Attempt {{ a.attempt }}: {{ a.success ? 'done' : 'failed' }}</b>
          <span class="muted"> · {{ a.steps.length }} {{ a.steps.length === 1 ? 'step' : 'steps' }} · {{ (a.durationMs / 1000).toFixed(0) }}s</span>
          <p v-if="a.failure" style="margin: 6px 0">
            Stuck at step {{ a.failure.step }}: <b>{{ REASONS[a.failure.reason] ?? a.failure.reason }}</b>&nbsp;<span class="muted">({{ a.failure.detail }})</span>
          </p>
          <video v-if="a.video" :src="`/files/${a.video}`" controls preload="none" style="width: 100%; border-radius: 8px; margin-top: 8px" />
          <div class="strip">
            <a v-for="s in a.steps.filter((x) => x.screenshot)" :key="s.index" :href="`/files/${s.screenshot}`" target="_blank" :title="`${s.index}. ${s.thought ?? JSON.stringify(s.action)}`">
              <img :src="`/files/${s.screenshot}`" :alt="`Step ${s.index}`" loading="lazy" />
            </a>
          </div>
        </div>
      </section>

      <section>
        <h2>Share</h2>
        <div class="row">
          <a class="btn light" target="_blank" rel="noopener" :href="`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`">Post on X</a>
          <a class="btn light" target="_blank" rel="noopener" :href="`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`">Share on LinkedIn</a>
        </div>
        <p style="margin-top: 20px">Show your score: <img :src="`/badge/${scan.host}.svg`" alt="Agent-Ready badge" style="vertical-align: middle" /></p>
        <div class="row"><code style="flex: 1; overflow-x: auto; white-space: nowrap; padding: 10px">{{ badgeMd }}</code><button class="btn light" @click="copyBadge">{{ copied ? 'Copied' : 'Copy' }}</button></div>
      </section>
    </template>

    <h2>Test your site</h2>
    <ScanForm />
    <WaitlistForm source="report" />
  </div>
</template>

<style scoped>
.strip { display: flex; gap: 6px; overflow-x: auto; margin-top: 8px; }
.strip img { height: 84px; border: 1px solid var(--line); border-radius: 4px; }
</style>
