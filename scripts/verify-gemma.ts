// Çalıştırma: node --env-file=<ortam dosyası> --import tsx scripts/verify-gemma.ts
// Google model listesinde Gemma'yı arar ve kurmaca tek bir soru gönderir. Anahtar yazdırılmaz, veritabanına dokunulmaz.
import { generate, providers } from '../lib/hukuk-ai/providers';
async function verify() {
  process.env.AI_FREE_VERIFIED = 'gemma';
  const service = providers().find((p) => p.id === 'gemma');
  if (!service?.ready) throw Error('Google anahtarı bulunamadı.');
  const list = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': service.key! }, signal: AbortSignal.timeout(15000) });
  if (!list.ok) throw Error('Model listesi alınamadı: HTTP ' + list.status);
  const { models = [] } = (await list.json()) as { models?: { name: string }[] };
  const names = models.map(({ name }) => name.replace('models/', ''));
  console.log({ aranan: service.model, listede: names.includes(service.model), gemma: names.filter((name) => name.startsWith('gemma')) });
  const question = 'Zamanaşımı ile hak düşürücü süre arasındaki fark nedir? Kısaca açıkla.';
  const result = await generate(question, false, [{ provider: 'gemma', enabled: true, reason: null, cooldown: null }], AbortSignal.timeout(40000), () => {}, () => {}, 'normal');
  console.log({ durum: result.state, neden: result.reason, ilkParcaMs: result.first_ms, girdi: result.tokens_in, cikti: result.tokens_out });
  console.log(result.answer);
  if (result.state !== 'done') process.exitCode = 1;
}
verify().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Gemma denemesi tamamlanamadı.');
  process.exitCode = 1;
});
