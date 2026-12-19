import { hostOf, normalizeUrl } from '@agentready/core';
import { assertPublicUrl, enqueueScan } from '@agentready/store';

export default defineEventHandler(async (event) => {
  const body = await readBody<{ url?: string }>(event);
  const config = useRuntimeConfig();
  let url: string;
  try {
    url = normalizeUrl(String(body?.url ?? ''));
    if (process.env.ALLOW_PRIVATE_URLS !== 'true') await assertPublicUrl(url);
  } catch (e) {
    throw createError({ statusCode: 400, statusMessage: (e as Error).message || 'Enter a valid website address' });
  }

  const db = await useDb();
  const cached = await db.recentScan(url, Number(config.cacheHours));
  if (cached) {
    await db.track('scan_cached', null, { host: cached.host });
    return { id: cached.id, status: cached.status, cached: true };
  }

  const ipHash = clientIpHash(event);
  const limit = Number(config.freeScansPerDay);
  if ((await db.scansByIpSince(ipHash, 24)) >= limit) {
    throw createError({ statusCode: 429, statusMessage: `Free scans are limited to ${limit} a day. Join the waitlist for more.` });
  }

  const scan = await db.createScan(url, hostOf(url), ipHash);
  await enqueueScan(await useQueue(), scan.id);
  await db.track('scan_requested', null, { host: scan.host });
  setResponseStatus(event, 202);
  return { id: scan.id, status: scan.status, cached: false };
});
