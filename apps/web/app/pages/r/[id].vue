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

const runs = computed<Run[]>(() =>
  (scan.value?.report?.tasks ?? []).flatMap((t) =>
    t.attempts.filter((a) => a.steps.some((s) => s.screenshot)).map((a) => ({
      key: `${a.task}-${a.attempt}`, label: `${SHORT_TITLES[a.task]} ${a.attempt}`, task: a.task, success: a.success, reason: a.failure?.reason ?? null, frames: toFrames(a),
    })),
  ),
);
// Open on the first failure: that is what people come to see.
const firstRun = computed(() => Math.max(0, runs.value.findIndex((r) => !r.success)));
const stage = ref<{ show: (i: number) => void }>();
const stageBox = ref<HTMLElement>();
function watchRun(key: string) {
  stage.value?.show(runs.value.findIndex((r) => r.key === key));
  stageBox.value?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
}
const headline = computed(() => {
  const all = runs.value;
  const passed = all.filter((r) => r.success).length;
  if (passed === all.length) return 'AI finished every task here.';
  return `AI finished ${passed} of ${all.length} attempts.`;
});
const parts = computed(() => {
  const s = scan.value?.report?.score;
  return s ? [{ name: 'Tasks finished', got: s.completion, of: 60 }, { name: 'Few steps needed', got: s.efficiency, of: 20 }, { name: 'Nothing in the way', got: s.blockers, of: 20 }] : [];
});
const fixes = computed(() => {
  const report = scan.value?.report;
  if (!report) return [];
  const found = new Map<string, string>(report.blockers.map((b) => [b.kind, b.detail]));
  for (const a of report.tasks.flatMap((t) => t.attempts)) if (a.failure && !found.has(a.failure.reason)) found.set(a.failure.reason, `Stopped ${TITLES[a.task]!.toLowerCase()} at step ${a.failure.step}`);
  return [...found].flatMap(([kind, detail]) => (FIXES[kind] ? [{ kind, detail, ...FIXES[kind] }] : []));
});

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
    <section class="top">
      <div>
        <p class="muted">Agent-Ready report</p>
        <h1>{{ scan.host }}</h1>
        <p v-if="scan.status === 'done'" class="lede">{{ headline }}</p>
      </div>
      <div v-if="scan.status === 'done' && scan.report" class="score">
        <ScoreRing :score="scan.score" :size="132" />
        <dl>
          <div v-for="p in parts" :key="p.name"><dt>{{ p.name }}</dt><dd>{{ Math.round(p.got) }} of {{ p.of }}</dd><i :style="{ '--w': `${(p.got / p.of) * 100}%` }" /></div>
        </dl>
      </div>
    </section>

    <div v-if="scan.status === 'queued' || scan.status === 'running'" class="wait" role="status">
      <h2>{{ scan.status === 'queued' ? 'Waiting in line' : 'The AI is on your site now' }}</h2>
      <p v-if="scan.status === 'queued'">{{ scan.queuePosition ? `${scan.queuePosition} ${scan.queuePosition === 1 ? 'site is' : 'sites are'} ahead of you.` : 'Starting soon.' }}</p>
      <p v-else>{{ scan.progress?.task ?? 'Opening the site' }}<template v-if="scan.progress?.attempt">, try {{ scan.progress.attempt }} of 3</template><template v-if="scan.progress?.steps">. {{ scan.progress.steps }} steps so far.</template></p>
      <p>This page updates by itself. It usually takes 2–5 minutes.</p>
    </div>

    <div v-else-if="scan.status === 'failed'" class="card">
      <b>{{ scan.error }}</b>
      <p><NuxtLink :to="`/?url=${encodeURIComponent(scan.host)}`">Try again</NuxtLink></p>
    </div>

    <template v-else-if="scan.report">
      <div ref="stageBox"><LensStage v-if="runs.length" ref="stage" :runs="runs" :start="firstRun" :advance="false" /></div>

      <section class="tasks">
        <div v-for="t in scan.report.tasks" :key="t.task">
          <h2>{{ TITLES[t.task] }}</h2>
          <button v-for="a in t.attempts" :key="a.attempt" type="button" :class="a.success ? 'ok' : 'bad'" @click="watchRun(`${a.task}-${a.attempt}`)">
            <b>{{ a.success ? 'Done' : REASONS[a.failure?.reason ?? ''] ?? 'Got stuck' }}</b>
            <span>{{ a.steps.length }} {{ a.steps.length === 1 ? 'step' : 'steps' }}, {{ Math.round(a.durationMs / 1000) }} seconds</span>
          </button>
        </div>
      </section>

      <section v-if="fixes.length" class="fixes">
        <h2>How to fix it</h2>
        <ul>
          <li v-for="f in fixes" :key="f.kind">
            <div><b>{{ f.problem }}</b><span>{{ f.detail }}</span></div>
            <p>{{ f.fix }}</p>
          </li>
        </ul>
      </section>

      <section class="share">
        <h2>Share this report</h2>
        <div class="row">
          <a class="btn light" target="_blank" rel="noopener" :href="`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`">Post on X</a>
          <a class="btn light" target="_blank" rel="noopener" :href="`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`">Share on LinkedIn</a>
          <button class="light btn" type="button" @click="copyBadge">{{ copied ? 'Copied' : 'Copy badge for your README' }}</button>
          <img :src="`/badge/${scan.host}.svg`" alt="Agent-Ready badge" />
        </div>
        <p v-if="config.public.repoUrl" class="muted wrong">Something wrong, or is this your site? <a :href="`${config.public.repoUrl}/issues/new?title=${encodeURIComponent(`Report for ${scan.host}`)}`" target="_blank" rel="noopener">Tell us and we will test it again or remove it</a>.</p>
      </section>
    </template>

    <section class="own"><h2>Test your website</h2><ScanForm /></section>
  </div>
</template>

<style scoped>
.top { display: flex; justify-content: space-between; align-items: center; gap: 32px; flex-wrap: wrap; margin: 24px 0 30px; }
.top p { margin: 0; }
.top h1 { margin: 2px 0 8px; overflow-wrap: anywhere; }
.score { display: flex; gap: 28px; align-items: center; }
dl { margin: 0; display: grid; gap: 12px; width: 220px; }
dl div { display: flex; justify-content: space-between; flex-wrap: wrap; font-size: 14px; }
dt { color: var(--muted); }
dd { margin: 0; font-weight: 600; }
dl i { flex: 0 0 100%; height: 4px; margin-top: 4px; border-radius: 2px; background: linear-gradient(var(--fg), var(--fg)) no-repeat 0 / var(--w) 100%, var(--line); }
.wait { background: var(--agent); color: var(--bg); border-radius: 16px; padding: 48px 36px; }
.wait h2 { font-size: clamp(30px, 4vw, 48px); letter-spacing: -0.035em; margin: 0 0 12px; }
.wait p { margin: 0 0 6px; }
.tasks { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 28px; margin-top: 48px; }
.tasks h2 { margin: 0 0 12px; font-size: 21px; }
.tasks button { display: block; width: 100%; text-align: left; background: var(--panel); color: var(--fg); border-left: 4px solid var(--ok); border-radius: 0 10px 10px 0; padding: 12px 16px; margin-bottom: 8px; }
.tasks button.bad { border-color: var(--bad); }
.tasks button:hover { background: var(--soft); filter: none; }
.tasks b, .tasks span { display: block; line-height: 1.4; }
.tasks span { color: var(--muted); font-size: 14px; font-weight: 400; }
.fixes, .share, .own { margin-top: 72px; }
.fixes ul { list-style: none; margin: 0; padding: 0; }
.fixes li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 8px 40px; padding: 20px 0; border-top: 1px solid var(--line); }
.fixes b { display: block; font-size: 18px; letter-spacing: -0.01em; }
.fixes span { color: var(--muted); font-size: 14px; }
.fixes p { margin: 0; max-width: 60ch; }
.share .row { align-items: center; }
.wrong { margin: 18px 0 0; }
.share img { margin-left: 8px; }
.own { max-width: 560px; }
@media (max-width: 640px) { .score { gap: 18px; width: 100%; } dl { flex: 1; width: auto; min-width: 0; } .fixes li { grid-template-columns: minmax(0, 1fr); } }
</style>
