<script setup lang="ts">
import type { SiteCard } from '../../server/utils/cards';

const props = defineProps<{ sites: SiteCard[] }>();
const GOALS: Record<string, string> = { 'find-pricing': 'Find the pricing page.', 'sign-up': 'Open the sign-up form.', 'add-to-cart': 'Start a free trial.' };

// First screens only: they are the ones where the agent has to choose.
const rounds = computed(() =>
  props.sites.flatMap((s) => {
    const f = s.replay?.frames[0];
    return f && f.target !== null && f.seen.some((e) => e.id === f.target) ? [{ site: s, frame: f, task: s.replay!.task }] : [];
  }),
);
const index = ref(0);
const picked = ref<number | null>(null);
const round = computed(() => rounds.value[index.value]!);
const label = (id: number | null) => round.value.frame.seen.find((e) => e.id === id)?.name || 'an unnamed element';
const same = computed(() => picked.value === round.value.frame.target || label(picked.value).toLowerCase() === label(round.value.frame.target).toLowerCase());
const marks = computed(() => round.value.frame.seen.filter((e) => e.id === picked.value || e.id === round.value.frame.target));
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function next() {
  index.value = (index.value + 1) % rounds.value.length;
  picked.value = null;
}
</script>

<template>
  <section v-if="rounds.length" class="game">
    <div class="brief">
      <h2>Your turn.<br />Be the AI.</h2>
      <p>You get what the AI gets: a list of labels. No colours, no layout, no pictures.</p>
      <p class="task">{{ GOALS[round.task] }}</p>
      <div v-if="picked !== null" class="after" role="status">
        <p><b>{{ same ? 'Same choice as the AI.' : 'The AI chose something else.' }}</b> You picked “{{ label(picked) }}”<template v-if="!same">, it picked “{{ label(round.frame.target) }}”</template>. This was {{ round.site.host }}.</p>
        <div class="row">
          <button type="button" @click="next">Next website</button>
          <button type="button" class="again" @click="picked = null">Try again</button>
        </div>
      </div>
      <p v-else class="hint">Pick the one you would click. {{ round.frame.seen.length }} to choose from.</p>
    </div>

    <div class="board">
      <Transition name="flip" mode="out-in">
        <ul v-if="picked === null" :key="`list-${index}`">
          <li v-for="e in round.frame.seen" :key="e.id"><button type="button" @click="picked = e.id"><b>{{ e.id }}</b>{{ e.name || 'no label' }}</button></li>
        </ul>
        <div v-else :key="`page-${index}`" class="page"><div class="shot">
          <img :src="round.frame.image" :alt="`The real ${round.site.host} page`" width="1280" height="800" />
          <span
            v-for="e in marks" :key="e.id" class="mark" :class="{ ai: e.id === round.frame.target }"
            :style="{ left: pct(e.box[0], 1280), top: pct(e.box[1], 800), width: pct(e.box[2], 1280), height: pct(e.box[3], 800) }"
          ><i>{{ e.id === picked && e.id === round.frame.target ? 'You and AI' : e.id === picked ? 'You' : 'AI' }}</i></span>
        </div></div>
      </Transition>
    </div>
  </section>
</template>

<style scoped>
.game { display: grid; grid-template-columns: minmax(260px, 1fr) minmax(0, 2.1fr); background: var(--agent); color: var(--bg); border-radius: 16px; overflow: hidden; margin-top: 88px; }
.brief { padding: 36px 32px; display: flex; flex-direction: column; }
.brief h2 { font-size: clamp(32px, 3.6vw, 48px); line-height: 1.02; letter-spacing: -0.035em; margin: 0 0 14px; }
.brief p { margin: 0 0 14px; }
.task { font-size: 21px; font-weight: 700; border-top: 2px solid var(--bg); padding-top: 14px; margin-top: 8px !important; }
.hint { margin-top: auto !important; }
.after { margin-top: auto; }
.brief button { background: var(--bg); color: var(--agent); }
.brief .again { background: none; color: var(--bg); box-shadow: inset 0 0 0 2px var(--bg); }
.brief :focus-visible, li button:focus-visible { outline-color: var(--bg); }
.board { border-left: 2px solid var(--bg); height: 540px; min-width: 0; }
ul { list-style: none; margin: 0; padding: 20px; height: 100%; overflow-y: auto; display: flex; flex-wrap: wrap; gap: 10px; align-content: flex-start; }
li button { background: none; color: var(--bg); border: 1.5px solid var(--bg); border-radius: 0; font: 600 clamp(14px, 1.25vw, 17px)/1.2 var(--mono); padding: 0 14px 0 0; min-height: 46px; display: flex; gap: 10px; align-items: center; text-align: left; overflow: hidden; }
li b { align-self: stretch; display: grid; place-items: center; min-width: 42px; background: var(--bg); color: var(--agent); }
li button:hover { background: var(--bg); color: var(--agent); filter: none; }
.page { position: relative; height: 100%; background: var(--bg); display: grid; align-content: center; }
.shot { position: relative; width: min(100%, calc(540px * 1.6)); margin: 0 auto; }
.page img { display: block; width: 100%; height: auto; }
.mark { position: absolute; outline: 3px solid var(--fg); outline-offset: 1px; box-shadow: 0 0 0 6px var(--bg); }
.mark.ai { outline-color: var(--agent); }
.mark i { position: absolute; top: calc(100% + 42px); left: -4px; font: 700 13px/1 system-ui, sans-serif; padding: 6px 9px; background: var(--fg); color: var(--bg); white-space: nowrap; }
.mark.ai i { top: calc(100% + 9px); background: var(--agent); }
.flip-enter-active, .flip-leave-active { transition: clip-path .35s ease-in-out; }
.flip-enter-from { clip-path: inset(0 0 100% 0); }
.flip-leave-to { clip-path: inset(100% 0 0 0); }
@media (max-width: 860px) {
  .game { grid-template-columns: minmax(0, 1fr); }
  .brief { padding: 26px 20px; }
  .board { border-left: 0; border-top: 2px solid var(--bg); height: 420px; }
}
@media (prefers-reduced-motion: reduce) { .flip-enter-active, .flip-leave-active { transition: none; } }
</style>
