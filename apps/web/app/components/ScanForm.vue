<script setup lang="ts">
const route = useRoute();
const url = ref(typeof route.query.url === 'string' ? route.query.url : '');
const busy = ref(false);
const error = ref('');

async function submit() {
  error.value = '';
  busy.value = true;
  try {
    const res = await $fetch<{ id: string }>('/api/scans', { method: 'POST', body: { url: url.value } });
    await navigateTo(`/r/${res.id}`);
  } catch (e: any) {
    error.value = e?.data?.statusMessage ?? e?.statusMessage ?? 'Something went wrong';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="row" @submit.prevent="submit">
    <input v-model="url" type="text" inputmode="url" placeholder="yourcompany.com" aria-label="Website address" required />
    <button :disabled="busy">{{ busy ? 'Starting…' : 'Test your site' }}</button>
  </form>
  <p v-if="error" class="error">{{ error }}</p>
</template>
