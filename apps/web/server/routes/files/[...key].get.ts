import { contentTypeFor } from '@agentready/store';

export default defineEventHandler(async (event) => {
  const key = getRouterParam(event, 'key') ?? '';
  // Only scan artifacts are public. Scan ids are UUIDs in Postgres and shorter in Appwrite.
  if (!/^scans\/[\w-]{1,36}\/[\w./-]+$/.test(key) || key.includes('..')) throw createError({ statusCode: 404 });
  const file = await useStorage2().get(key);
  if (!file) throw createError({ statusCode: 404 });
  setHeader(event, 'content-type', contentTypeFor(key));
  setHeader(event, 'cache-control', 'public, max-age=31536000, immutable');
  if (file.size) setHeader(event, 'content-length', file.size);
  return sendStream(event, file.body);
});
