// Counts page views server-side: no cookies, no client script, no IPs stored.
export default defineEventHandler(async (event) => {
  if (event.method !== 'GET') return;
  const path = getRequestURL(event).pathname;
  if (/^\/(api|files|og|badge|_nuxt|__nuxt|favicon)/.test(path) || /\.\w+$/.test(path)) return;
  if (!(getHeader(event, 'accept') ?? '').includes('text/html')) return;
  const ref = getHeader(event, 'referer');
  const refHost = ref ? safeHost(ref) : null;
  void useDb()
    .then((db) => db.track('page_view', path, refHost ? { ref: refHost } : null))
    .catch(() => {});
});

function safeHost(u: string): string | null {
  try {
    return new URL(u).host;
  } catch {
    return null;
  }
}
