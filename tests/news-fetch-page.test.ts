import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tls from 'node:tls';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchPage } from '../lib/news/fetch-page';

afterEach(() => vi.unstubAllGlobals());

it('eklenen ara sertifikalar güvenilen bir kökün imzasını taşır', () => {
  const source = readFileSync('lib/news/fetch-page.ts', 'utf8');
  const added = source.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) ?? [];
  const roots = tls.rootCertificates.map((pem) => new X509Certificate(pem));
  expect(added).toHaveLength(2);
  for (const pem of added) {
    const certificate = new X509Certificate(pem);
    expect(certificate.ca).toBe(true);
    expect(roots.some((root) => certificate.checkIssued(root) && certificate.verify(root.publicKey))).toBe(true);
  }
  expect(source).not.toMatch(/rejectUnauthorized|NODE_TLS/);
});

it('başka güvenlik hatasında sayfayı okumaz', async () => {
  for (const code of ['CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'ERR_TLS_CERT_ALTNAME_INVALID']) {
    vi.stubGlobal('fetch', async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code } }); });
    await expect(fetchPage('https://www.kvkk.gov.tr/', 1000)).rejects.toThrow('fetch failed');
  }
});
