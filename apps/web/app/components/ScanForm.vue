<script setup lang="ts">
const route = useRoute();
// Read on the server and passed to the browser, so the form knows if scanning is switched off.
const open = useState('scans-open', () => Number(useRuntimeConfig().freeScansPerDay) > 0);
const url = ref(typeof route.query.url === 'string' ? route.query.url : '');
const email = ref('');
const closedHost = ref('');
const saved = ref(false);
const busy = ref(false);
const error = ref('');
const emailInput = ref<HTMLInputElement>();

async function run(work: () => Promise<unknown>) {
  error.value = '';
  busy.value = true;
  try {
    await work();
  } catch (e: any) {
    if (e?.data?.data?.closed) {
      closedHost.value = e.data.data.host;
      await nextTick();
      emailInput.value?.focus();
    } else error.value = e?.data?.statusMessage ?? e?.statusMessage ?? 'Something went wrong';
  } finally {
    busy.value = false;
  }
}

const submit = () => run(async () => {
  const res = await $fetch<{ id: string }>('/api/scans', { method: 'POST', body: { url: url.value } });
  await navigateTo(`/r/${res.id}`);
});
const saveEmail = () => run(async () => {
  await $fetch('/api/waitlist', { method: 'POST', body: { email: email.value, source: `scan:${closedHost.value}` } });
  saved.value = true;
});
</script>

<template>
  <div>
    <p v-if="saved" class="note" role="status">Got it. <b>{{ closedHost }}</b> is in line.</p>
    <template v-else-if="closedHost">
      <p class="note">New scans open soon. Leave your email and we'll test <b>{{ closedHost }}</b> first.</p>
      <form class="row" @submit.prevent="saveEmail">
        <input ref="emailInput" v-model="email" type="email" placeholder="you@company.com" aria-label="Email" required />
        <button :disabled="busy">{{ busy ? 'Saving…' : 'Test my site first' }}</button>
      </form>
    </template>
    <form v-else class="row" @submit.prevent="submit">
      <input v-model="url" type="text" inputmode="url" autocapitalize="off" placeholder="yourcompany.com" aria-label="Website address" required />
      <button :disabled="busy">{{ busy ? 'Starting…' : 'Test your site' }}</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!closedHost" class="hint">{{ open ? 'Free. Takes 2–5 minutes. The report is public.' : 'New scans open soon. Enter your site to get in line.' }}</p>
  </div>
</template>

<style scoped>
.note { margin: 0 0 10px; }
.hint { color: var(--muted); font-size: 14px; margin: 10px 0 0; }
</style>
