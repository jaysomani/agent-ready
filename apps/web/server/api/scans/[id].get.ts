export default defineEventHandler(async (event) => {
  const db = await useDb();
  const scan = await db.getScan(getRouterParam(event, 'id') ?? '');
  if (!scan) throw createError({ statusCode: 404, statusMessage: 'Scan not found' });
  const position = scan.status === 'queued' ? await db.queuePosition(scan.id) : null;
  return publicScan(scan, position);
});
