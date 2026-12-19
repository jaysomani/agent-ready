import { timingSafeEqual } from 'node:crypto';

export default defineEventHandler(async (event) => {
  const expected = useRuntimeConfig().adminToken;
  const given = (getHeader(event, 'authorization') ?? '').replace(/^Bearer /, '');
  const ok = expected && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  return (await useDb()).stats();
});
