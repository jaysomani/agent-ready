// /site/<host>: where badges link to; sends visitors to the latest report.
export default defineEventHandler(async (event) => {
  const host = (getRouterParam(event, 'host') ?? '').toLowerCase().replace(/^www\./, '');
  const scan = await (await useDb()).latestForHost(host);
  return sendRedirect(event, scan ? `/r/${scan.id}` : `/?url=${encodeURIComponent(host)}`, 302);
});
