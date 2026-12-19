<script setup lang="ts">
const props = defineProps<{ score: number | null }>();
const color = computed(() => (props.score == null ? '#9f9f9f' : props.score >= 80 ? 'var(--ok)' : props.score >= 50 ? 'var(--warn)' : 'var(--bad)'));
</script>

<template>
  <span class="pill" :style="{ background: color }">{{ score ?? '–' }}</span>
</template>
