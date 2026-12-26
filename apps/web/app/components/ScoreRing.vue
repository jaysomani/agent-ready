<script setup lang="ts">
const props = withDefaults(defineProps<{ score: number | null; size?: number }>(), { size: 56 });
const R = 20;
const LENGTH = 2 * Math.PI * R;
const offset = computed(() => LENGTH * (1 - (props.score ?? 0) / 100));
</script>

<template>
  <span class="ring" role="img" :aria-label="`Score ${score ?? 'unknown'} out of 100`" :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.33}px`, color: scoreColor(score) }">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" :r="R" class="track" />
      <circle cx="24" cy="24" :r="R" class="value" :stroke-dasharray="LENGTH" :stroke-dashoffset="offset" />
    </svg>
    <b aria-hidden="true">{{ score ?? '–' }}</b>
  </span>
</template>

<style scoped>
.ring { position: relative; display: inline-grid; place-items: center; flex: none; background: var(--panel); border-radius: 50%; }
svg { position: absolute; inset: 0; transform: rotate(-90deg); }
circle { fill: none; stroke-width: 4; }
.track { stroke: var(--line); }
.value { stroke: currentColor; stroke-linecap: round; }
b { color: var(--fg); font-variant-numeric: tabular-nums; letter-spacing: -0.03em; }
</style>
