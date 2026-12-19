<script setup lang="ts">
const props = defineProps<{ source: string }>();
const email = ref('');
const state = ref<'idle' | 'busy' | 'done'>('idle');
const error = ref('');

async function submit() {
  error.value = '';
  state.value = 'busy';
  try {
    await $fetch('/api/waitlist', { method: 'POST', body: { email: email.value, source: props.source } });
    state.value = 'done';
  } catch (e: any) {
    error.value = e?.data?.statusMessage ?? 'Could not save that';
    state.value = 'idle';
  }
}
</script>

<template>
  <div class="card">
    <b>Private reports, custom tasks and CI checks are coming.</b>
    <p class="muted" style="margin: 4px 0 12px">Fail a pull request when an agent can't finish your checkout. Get early access.</p>
    <p v-if="state === 'done'">Thanks, you're on the list.</p>
    <form v-else class="row" @submit.prevent="submit">
      <input v-model="email" type="email" placeholder="you@company.com" aria-label="Email" required />
      <button class="btn light" :disabled="state === 'busy'">Join the waitlist</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
  </div>
</template>
