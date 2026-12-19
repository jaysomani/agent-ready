export default defineEventHandler(async (event) => {
  const body = await readBody<{ email?: string; source?: string }>(event);
  const email = String(body?.email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw createError({ statusCode: 400, statusMessage: 'Enter a valid email address' });
  }
  const db = await useDb();
  await db.addWaitlist(email, body?.source ? String(body.source).slice(0, 100) : null);
  await db.track('waitlist_signup', null, { source: body?.source ?? null });
  return { ok: true };
});
