export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) throw new Error('Only http and https URLs are supported');
  const raw = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const u = new URL(raw);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http and https URLs are supported');
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  let s = u.toString();
  if (u.pathname === '/' && !u.search) s = s.replace(/\/$/, '');
  return s;
}

export function hostOf(url: string): string {
  return new URL(url).host.replace(/^www\./, '');
}

const PRIVATE = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./, /^\[?::1\]?$/, /\.local$/i, /\.internal$/i];

// The public web app must not scan internal addresses (SSRF). The CLI may.
export function isPublicHost(url: string): boolean {
  const host = new URL(url).hostname;
  return !PRIVATE.some((re) => re.test(host));
}
