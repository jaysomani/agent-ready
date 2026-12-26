<script setup lang="ts">
import type { SiteCard } from '../../server/utils/cards';

const props = defineProps<{ site: SiteCard }>();
const frame = computed(() => props.site.replay?.frames.at(-1));
const split = ref(0);
// Slide across the picture: everything left of the pointer turns into what the agent got.
function slide(e: PointerEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  split.value = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
}

const summary = computed(() => {
  const r = props.site.replay;
  if (!r) return '';
  if (r.success) return 'Finished every task';
  return `${TITLES[r.task]}: ${(REASONS[r.reason ?? ''] ?? 'got stuck').toLowerCase()}`;
});
const state = (t: { passed: number; attempts: number }) => (t.passed === t.attempts ? 'ok' : t.passed ? 'warn' : 'bad');
const tested = computed(() => new Date(props.site.testedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
</script>

<template>
  <NuxtLink :to="`/r/${site.id}`" class="tile">
    <div class="shot" @pointermove="slide" @pointerleave="split = 0">
      <img v-if="frame" :src="frame.image" alt="" loading="lazy" width="1280" height="800" />
      <template v-if="frame?.seen.length">
        <div class="ai" :class="{ rest: split === 0 }" :style="{ clipPath: `inset(0 ${100 - split}% 0 0)` }" aria-hidden="true"><AgentView :seen="frame.seen" /></div>
        <span class="edge" :class="{ rest: split === 0 }" :style="{ left: `${split}%` }" aria-hidden="true" />
      </template>
    </div>
    <div class="head">
      <ScoreRing :score="site.score" :size="54" />
      <div class="name"><b>{{ site.host }}</b><span :class="{ stuck: !site.replay?.success }">{{ summary }}</span></div>
    </div>
    <ul>
      <li v-for="t in site.tasks" :key="t.task" :class="state(t)">
        <span>{{ SHORT_TITLES[t.task] }}</span><b>{{ t.passed }} of {{ t.attempts }}</b>
      </li>
    </ul>
    <p class="date">Tested {{ tested }}</p>
  </NuxtLink>
</template>

<style scoped>
.tile { display: flex; flex-direction: column; background: var(--panel); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; text-decoration: none; transition: border-color .15s; }
.tile:hover { border-color: var(--muted); }
.shot { position: relative; aspect-ratio: 16 / 10; background: var(--soft); overflow: hidden; }
.shot img { display: block; width: 100%; height: 100%; object-fit: cover; }
.ai { position: absolute; inset: 0; }
.edge { position: absolute; top: 0; bottom: 0; width: 3px; background: var(--bg); }
.edge.rest { opacity: 0; }
.rest { transition: clip-path .35s ease-out, left .35s ease-out; }
.head { display: flex; gap: 12px; align-items: center; padding: 14px 16px 12px; }
.name { min-width: 0; line-height: 1.3; }
.name b { display: block; font-size: 17px; letter-spacing: -0.01em; }
.name span { color: var(--muted); font-size: 14px; }
.name .stuck { color: var(--fg); }
ul { list-style: none; margin: 0; padding: 0 16px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
li { border-top: 3px solid var(--ok); padding-top: 6px; font-size: 13px; line-height: 1.35; }
li.warn { border-color: var(--warn); }
li.bad { border-color: var(--bad); }
li span { display: block; color: var(--muted); }
li b { font-weight: 600; }
.date { margin: auto 0 0; padding: 12px 16px 14px; color: var(--muted); font-size: 13px; }
</style>
