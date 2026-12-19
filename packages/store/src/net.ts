import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPublicHost } from '@agentready/core';

const PRIVATE_V4 = [/^10\./, /^127\./, /^0\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
  }
  return PRIVATE_V4.some((re) => re.test(ip));
}

// Blocks scans of internal addresses, including public names that resolve to private IPs.
export async function assertPublicUrl(url: string): Promise<void> {
  if (!isPublicHost(url)) throw new Error('That address is not public');
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new Error('That domain does not resolve');
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('That address is not public');
}

export function hashIp(ip: string, salt = process.env.IP_SALT ?? 'agentready'): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}
