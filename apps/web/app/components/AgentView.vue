<script setup lang="ts">
// A page as the agent gets it: numbered boxes with labels and nothing else. Positions are in 1280x800 screenshot pixels.
import type { SeenElement } from '@agentready/core';

defineProps<{ seen: SeenElement[] }>();
const pct = (v: number, of: number) => `${(v / of) * 100}%`;
</script>

<template>
  <div class="view">
    <span
      v-for="e in seen" :key="e.id" class="el"
      :style="{ left: pct(e.box[0], 1280), top: pct(e.box[1], 800), width: pct(e.box[2], 1280), height: pct(e.box[3], 800) }"
    ><b>{{ e.id }}</b><i>{{ e.name || 'no label' }}</i></span>
  </div>
</template>

<style scoped>
.view { position: absolute; inset: 0; container-type: inline-size; background: var(--agent); color: var(--bg); overflow: hidden; }
.el { position: absolute; display: flex; align-items: center; gap: .3em; border: 1.5px solid var(--bg); font: 600 clamp(7px, 1cqw, 13px)/1.1 var(--mono); overflow: hidden; }
.el b { align-self: stretch; display: grid; place-items: center; min-width: 1.5em; padding: 0 .2em; background: var(--bg); color: var(--agent); }
.el i { font-style: normal; white-space: nowrap; }
</style>
