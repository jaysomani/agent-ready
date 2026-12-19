// /og/<scan id>.png: the social preview image rendered by the worker.
export default defineEventHandler(async (event) => {
  const id = (getRouterParam(event, 'id') ?? '').replace(/\.png$/, '');
  const scan = await (await useDb()).getScan(id);
  if (!scan?.og_key) throw createError({ statusCode: 404 });
  const file = await useStorage2().get(scan.og_key);
  if (!file) throw createError({ statusCode: 404 });
  setHeader(event, 'content-type', 'image/png');
  setHeader(event, 'cache-control', 'public, max-age=86400');
  return sendStream(event, file.body);
});
