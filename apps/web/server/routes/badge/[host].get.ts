// /badge/<host>.svg: embeddable score badge, shields.io style.
export default defineEventHandler(async (event) => {
  const host = (getRouterParam(event, 'host') ?? '').replace(/\.svg$/, '').toLowerCase().replace(/^www\./, '');
  const db = await useDb();
  const scan = /^[a-z0-9.-]+(:\d+)?$/.test(host) ? await db.latestForHost(host) : null;
  void db.track('badge_view', null, { host });
  setHeader(event, 'content-type', 'image/svg+xml; charset=utf-8');
  setHeader(event, 'cache-control', 'public, max-age=3600');
  return badgeSvg('agent-ready', scan?.score != null ? `${scan.score}/100` : 'not scanned', scan?.score ?? null);
});

function badgeSvg(label: string, value: string, score: number | null): string {
  const color = score == null ? '#9f9f9f' : score >= 80 ? '#16a34a' : score >= 50 ? '#d97706' : '#dc2626';
  const w = (s: string) => Math.round(s.length * 6.6 + 12);
  const lw = w(label);
  const vw = w(value);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${label}: ${value}">
<title>${label}: ${value}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="${lw + vw}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><rect width="${lw + vw}" height="20" fill="url(#s)"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${lw / 2}" y="14">${label}</text><text x="${lw + vw / 2}" y="14">${value}</text></g></svg>`;
}
