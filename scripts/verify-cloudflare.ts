// Run with node --import tsx scripts/verify-cloudflare.ts using the server environment.
// Only Cloudflare is enabled for this synthetic test. No conversation, account or office records are read.
import { generate, providers } from '../lib/hukuk-ai/providers';
async function verify() {
  const service = providers().find((p) => p.id === 'cloudflare');
  if (!service?.ready) {
    console.error('Cloudflare bağlantısı için doğrulanmış ücretsiz plan ve sunucu değişkenleri gerekiyor.');
    process.exitCode = 1;
    return;
  }
  const prompt = 'Yalnızca Türkçe bir selam yaz.';
  const result = await generate(
    prompt,
    false,
    [{ provider: 'cloudflare', enabled: true, reason: null, cooldown: null }],
    AbortSignal.timeout(25000),
    () => {},
    () => {},
    'normal',
    0,
    prompt,
  );
  const ok = result.state === 'done' && result.provider === 'cloudflare' && !!result.answer.trim();
  console.log({
    ok,
    provider: result.provider,
    state: result.state,
    reason: result.reason,
    firstMs: result.first_ms,
  });
  if (!ok) process.exitCode = 1;
}
verify().catch(() => {
  console.error('Cloudflare bağlantı testi tamamlanamadı.');
  process.exitCode = 1;
});
