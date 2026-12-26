<script setup lang="ts">
// Plays real attempts: the page as people see it, and through the lens as the agent got it.
const props = withDefaults(defineProps<{ runs: Run[]; start?: number; advance?: boolean }>(), { start: 0, advance: true });
const READ_MS = 1500;
const MOVE_MS = 1000;
const RESULT_MS = 6500;

const current = ref(props.start);
const step = ref(0);
const clicking = ref(false);
const finished = ref(false);
const playing = ref(true);
const revealAll = ref(false);
const touching = ref(false);
const screen = ref<HTMLElement>();
const run = computed(() => props.runs[current.value]!);
const frames = computed(() => run.value.frames);
const hasLens = computed(() => frame.value.seen.length > 0);
const frame = computed(() => frames.value[step.value]!);
const target = computed(() => frame.value.seen.find((e) => e.id === frame.value.target));
// When the agent is stuck, open the lens over the whole page: this is all it had to work with.
const open = computed(() => revealAll.value || (finished.value && !run.value.success && hasLens.value));

// Agent cursor in percent of the screen. It rests where it last clicked.
const cursor = reactive({ x: 62, y: 58 });

let timers: ReturnType<typeof setTimeout>[] = [];
let inView = true;
let observer: IntersectionObserver | undefined;
let raf = 0;
const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
const stopTimers = () => {
  timers.forEach(clearTimeout);
  timers = [];
};

function play() {
  stopTimers();
  clicking.value = false;
  if (!playing.value || !inView) return;
  if (finished.value) return void (props.advance && later(RESULT_MS, () => show((current.value + 1) % props.runs.length)));
  later(READ_MS, () => {
    const t = target.value;
    if (t) {
      cursor.x = Math.min(98, ((t.box[0] + t.box[2] / 2) / 1280) * 100);
      cursor.y = Math.min(98, ((t.box[1] + t.box[3] / 2) / 800) * 100);
    }
    later(t ? MOVE_MS : 300, () => {
      clicking.value = !!t;
      later(500, () => {
        if (step.value < frames.value.length - 1) step.value++;
        else finished.value = true;
        play();
      });
    });
  });
}

const tabs = ref<HTMLElement>();
function show(i: number) {
  current.value = i;
  const tab = tabs.value?.children[i] as HTMLElement | undefined;
  if (tab) tabs.value!.scrollLeft = tab.offsetLeft - tabs.value!.offsetLeft - 20;
  step.value = playing.value ? 0 : props.runs[i]!.frames.length - 1;
  finished.value = !playing.value;
  revealAll.value = false;
  play();
}
function goTo(i: number) {
  step.value = i;
  finished.value = false;
  playing.value = false;
  play();
}
function toggle() {
  playing.value = !playing.value;
  if (playing.value && finished.value) return show(current.value);
  play();
}

// The lens eases towards the pointer, or towards the agent's cursor when nobody is touching the page.
const lens = { x: 62, y: 58 };
const pointer = { x: 62, y: 58 };
function onMove(e: PointerEvent) {
  const r = screen.value!.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 100;
  pointer.y = ((e.clientY - r.top) / r.height) * 100;
  touching.value = true;
}
function tick() {
  const to = touching.value ? pointer : cursor;
  const ease = touching.value ? 0.28 : 0.07;
  lens.x += (to.x - lens.x) * ease;
  lens.y += (to.y - lens.y) * ease;
  screen.value?.style.setProperty('--x', `${lens.x}%`);
  screen.value?.style.setProperty('--y', `${lens.y}%`);
  raf = requestAnimationFrame(tick);
}

defineExpose({ show });

onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    playing.value = false;
    show(current.value);
  }
  observer = new IntersectionObserver(([e]) => {
    const now = !!e?.isIntersecting;
    if (now === inView && raf) return;
    inView = now;
    cancelAnimationFrame(raf);
    raf = now ? requestAnimationFrame(tick) : 0;
    play();
  });
  observer.observe(screen.value!);
  if (props.start) show(props.start);
});
onBeforeUnmount(() => {
  stopTimers();
  cancelAnimationFrame(raf);
  observer?.disconnect();
});
</script>

<template>
  <section class="stage" aria-label="Real websites, seen by people and by an AI agent">
    <div class="bar">
      <div ref="tabs" class="tabs">
        <button v-for="(r, i) in runs" :key="r.key" type="button" :aria-pressed="i === current" @click="show(i)"><i v-if="!r.href" :class="r.success ? 'ok' : 'bad'" />{{ r.label }}</button>
      </div>
      <div class="tabs">
        <button v-if="hasLens" type="button" class="eye" :aria-pressed="revealAll" @click="revealAll = !revealAll">See it all as AI</button>
        <button type="button" @click="toggle">{{ playing ? 'Pause' : 'Play' }}</button>
      </div>
    </div>

    <div class="body">
      <div
        ref="screen" class="screen" :class="{ open, touching, lost: finished && !run.success, won: finished && run.success }"
        @pointermove="onMove" @pointerdown="onMove" @pointerleave="touching = false"
      >
        <img v-for="(f, i) in frames" :key="`${run.key}-${i}`" :src="f.image" :class="{ on: i === step }" :alt="i === step ? `${run.label}, step ${i + 1}` : ''" width="1280" height="800" draggable="false" />
        <template v-if="hasLens">
          <div class="lens" aria-hidden="true"><AgentView :seen="frame.seen" /></div>
          <div class="rim" aria-hidden="true" />
        </template>
        <svg class="cursor" :class="{ clicking }" :style="{ left: `${cursor.x}%`, top: `${cursor.y}%` }" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l16 9.5-7 1.8L9.6 20z" /></svg>
        <div v-if="finished" class="verdict">
          <template v-if="run.success">Done</template>
          <template v-else-if="!hasLens">Stuck</template>
          <template v-else>Stuck. AI had {{ frame.seen.length }} {{ frame.seen.length === 1 ? 'thing' : 'things' }} to click.</template>
        </div>
      </div>

      <div class="side">
        <p class="goal"><span>The agent's goal</span>{{ TITLES[run.task] }}</p>
        <ol>
          <li v-for="(f, i) in frames" :key="`${run.key}-${i}`" :class="{ now: i === step, next: i > step }">
            <button type="button" :aria-current="i === step ? 'step' : undefined" @click="goTo(i)">{{ f.text }}</button>
          </li>
        </ol>
        <div class="result" :class="{ on: finished }" :aria-hidden="!finished">
          <ScoreRing v-if="run.score != null" :score="finished ? run.score : 0" :size="68" />
          <div>
            <b>{{ run.success ? 'The agent made it' : REASONS[run.reason ?? ''] ?? 'The agent got stuck' }}</b>
            <NuxtLink v-if="run.href" :to="run.href" :tabindex="finished ? 0 : -1">See the full report</NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.stage { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
.bar { display: flex; justify-content: space-between; gap: 12px; padding: 8px 10px; border-bottom: 1px solid var(--line); }
.tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
.bar button { background: none; color: var(--muted); font-size: 14px; font-weight: 500; padding: 7px 12px; border-radius: 8px; white-space: nowrap; }
.bar button i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 8px; background: var(--ok); }
.bar button i.bad { background: var(--bad); }
.bar button:hover { color: var(--fg); filter: none; }
.bar button[aria-pressed=true] { background: var(--soft); color: var(--fg); }
.bar .eye[aria-pressed=true] { background: var(--agent); color: var(--bg); }
.body { display: grid; grid-template-columns: minmax(0, 1fr) 330px; }
.screen { --r: 17%; position: relative; aspect-ratio: 16 / 10; background: var(--bg); overflow: hidden; touch-action: pan-y; }
.screen img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .3s; user-select: none; }
.screen img.on { opacity: 1; }
.lens { position: absolute; inset: 0; clip-path: circle(var(--r) at var(--x, 62%) var(--y, 58%)); transition: --r .6s; }
.rim { position: absolute; left: var(--x, 62%); top: var(--y, 58%); width: calc(var(--rim) * 2); height: calc(var(--rim) * 2); border-radius: 50%; border: 3px solid var(--bg); outline: 3px solid var(--agent); transform: translate(-50%, -50%); pointer-events: none; }
/* clip-path circle percentages use the box diagonal / sqrt(2): for 16:10 that is 83.4% of the width. */
.screen { container-type: inline-size; }
.rim { --rim: calc(17cqw * .8338); }
.touching { cursor: none; }
.open .lens { --r: 150%; }
.open .rim { opacity: 0; }
.cursor { position: absolute; width: 34px; margin: -3px 0 0 -5px; fill: var(--bg); stroke: #fff; stroke-width: 1.6; stroke-linejoin: round; transition: left 1s cubic-bezier(.5, 0, .2, 1), top 1s cubic-bezier(.5, 0, .2, 1), transform .15s; transform-origin: 20% 15%; pointer-events: none; }
.cursor.clicking { transform: scale(.72); }
.verdict { position: absolute; left: 20px; bottom: 20px; padding: 8px 16px; border-radius: 8px; background: var(--bad); color: var(--bg); font-weight: 800; font-size: 20px; letter-spacing: -0.02em; animation: stamp .25s ease-out; }
.won .verdict { background: var(--ok); }
@keyframes stamp { from { transform: scale(1.4); opacity: 0; } }
.side { position: relative; border-left: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; max-height: 100%; }
.goal { margin: 0; padding: 16px 18px 10px; font-weight: 600; }
.goal span { display: block; font-size: 13px; font-weight: 400; color: var(--muted); }
ol { flex: 1 1 0; min-height: 0; margin: 0; padding: 0 8px; list-style: none; overflow-y: auto; scrollbar-width: none; }
li button { width: 100%; text-align: left; background: none; color: var(--muted); font: 13px/1.5 var(--mono); padding: 9px 10px; border-radius: 8px; border-left: 3px solid transparent; }
li button:hover { background: var(--soft); filter: none; }
li.now button { color: var(--fg); border-left-color: var(--agent); border-radius: 0 8px 8px 0; }
li.next button { opacity: .45; }
.result { height: 100px; flex: none; padding: 0 18px; display: flex; gap: 14px; align-items: center; border-top: 1px solid var(--line); opacity: 0; visibility: hidden; transition: opacity .3s; }
.result.on { opacity: 1; visibility: visible; }
.result :deep(.value) { transition: stroke-dashoffset .9s ease-out; }
.result b { display: block; line-height: 1.3; }
.result a { color: var(--muted); font-size: 14px; }
@media (max-width: 600px) { .bar { flex-wrap: wrap; } }
@media (max-width: 960px) {
  .body { grid-template-columns: minmax(0, 1fr); }
  .side { border-left: 0; border-top: 1px solid var(--line); height: 360px; }
  .screen { --r: 26%; }
  .rim { --rim: calc(26cqw * .8338); }
  .verdict { left: 10px; bottom: 10px; font-size: 15px; padding: 6px 12px; }
}
@media (prefers-reduced-motion: reduce) { .screen img, .cursor, .lens, .result, .result :deep(.value) { transition: none; } .verdict { animation: none; } }
</style>
<style>
@property --r { syntax: '<percentage>'; inherits: true; initial-value: 17%; }
</style>
