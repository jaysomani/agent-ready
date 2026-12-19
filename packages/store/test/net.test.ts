import { describe, expect, it } from 'vitest';
import { assertPublicUrl, hashIp, isPrivateIp } from '../src/net.js';

describe('isPrivateIp', () => {
  it('flags private, loopback, link-local and CGNAT ranges', () => {
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '192.168.0.10', '172.16.5.5', '172.31.0.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });
  it('allows public addresses', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111']) expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe('assertPublicUrl', () => {
  it('rejects internal hosts and IPs', async () => {
    await expect(assertPublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(/not public/);
    await expect(assertPublicUrl('http://localhost:3000')).rejects.toThrow(/not public/);
    await expect(assertPublicUrl('http://[::1]/')).rejects.toThrow(/not public/);
  });
  it('rejects names that resolve to private IPs', async () => {
    // localtest.me is a public DNS name that points at 127.0.0.1.
    await expect(assertPublicUrl('http://localtest.me/')).rejects.toThrow(/not public|does not resolve/);
  });
  it('rejects names that do not resolve', async () => {
    await expect(assertPublicUrl('https://no-such-host.invalid/')).rejects.toThrow(/does not resolve|not public/);
  });
});

describe('hashIp', () => {
  it('is stable and does not contain the IP', () => {
    expect(hashIp('1.2.3.4', 's')).toBe(hashIp('1.2.3.4', 's'));
    expect(hashIp('1.2.3.4', 's')).not.toContain('1.2.3.4');
  });
});
