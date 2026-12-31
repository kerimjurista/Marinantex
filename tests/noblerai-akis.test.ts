import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnswerCard } from '@/components/hukuk-ai/answer';
import { sanitizeCitations } from '@/lib/hukuk-ai/guard';
import { renderAnswer } from '@/lib/hukuk-ai/markdown';
import { clip, inBlocks, pieceSizes, revealTime, stops } from '@/lib/hukuk-ai/reveal';
import { frame, staged, stageText } from '@/lib/hukuk-ai/stage';

const answer = sanitizeCitations('### Hukuki değerlendirme\nİşçi **fesih bildiriminin tebliğinden** itibaren bir ay içinde arabulucuya başvurur (İş K. m. 20). Yargıtay 9. Hukuk Dairesi uygulaması ayrıca incelenmelidir.\n\nAnlaşma olmazsa iki hafta içinde dava açılır.\n\n### Önemli tarihler\n- Tebliğden itibaren bir ay\n\n### Riskler\n- Süre kaçarsa dava reddedilir.\n\n### Eksik bilgiler\n- Tebliğ tarihi\n\n### Mevzuat\n- 4857 sayılı İş Kanunu m. 20\n- 4857 sayılı İş Kanunu m. 21');
const petition = '**ANKARA SULH HUKUK MAHKEMESİNE**\n\n**DAVACI:** [AD SOYAD]\n\n**KONU:** Kira alacağının tahsili istemidir.\n\n**AÇIKLAMALAR**\n\n1. Kira sözleşmesi vardır.\n2. Kira ödenmemiştir.\n\n**DELİLLER**\n\n- Kira sözleşmesi\n\n**SONUÇ VE TALEP**\n\nTahsiline karar verilmesini talep ederim.\n\n[TARİH]';
const table = '| Taraf | Süre |\n|---|---|\n| Kiracı | yedi gün |\n| Kiraya veren | bir ay |\n\nSon söz.';
const balanced = (html: string) => {
  const open: string[] = [];
  for (const [, close, name] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)[^>]*>/g)) {
    if (['br', 'hr'].includes(name)) continue;
    if (close) expect(open.pop()).toBe(name);
    else open.push(name);
  }
  expect(open).toEqual([]);
};
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').match(/\S+/g) ?? [];

describe('yanıtın kademeli açılması', () => {
  it.each([answer, petition, table])('her adımda etiketler kapalı, metin tam metnin başıdır (%#)', (text) => {
    const html = renderAnswer(text);
    const links = html.match(/<(a|button)\b.*?<\/\1>/gs) ?? [];
    let before = 0;
    for (let i = 0; i <= stops(html).length; i++) {
      const part = clip(html, i);
      balanced(part);
      expect(part).not.toContain('**');
      expect(words(html).slice(0, words(part).length)).toEqual(words(part));
      for (const link of part.match(/<(a|button)\b.*?<\/\1>/gs) ?? []) expect(links).toContain(link);
      expect(words(part).length).toBeGreaterThanOrEqual(before);
      before = words(part).length;
    }
    expect(clip(html, stops(html).length)).toBe(html);
    expect(clip(html, 0)).toBe('');
  });
  it('uyarı işareti, uyardığı sözden önce veya sonra ayrı bir adımda gelmez', () => {
    const html = renderAnswer('KVKK m. 5 uygulanır.');
    expect(html).toContain('hai-cite');
    expect(clip(html, 1)).toContain('hai-cite');
  });
  it('tablo satırı ve dilekçe bölümü bölünmez', () => {
    const html = renderAnswer(table);
    for (let i = 1; i <= stops(html).length; i++) for (const row of clip(html, i).match(/<tr>.*?<\/tr>/gs) ?? []) expect(html).toContain(row);
    const draft = renderAnswer(petition);
    expect(inBlocks(petition)).toBe(true);
    expect(inBlocks(answer)).toBe(false);
    expect(stops(draft, true).length).toBeGreaterThanOrEqual(8);
    expect(clip(draft, 1, true)).toBe('<p><strong>ANKARA SULH HUKUK MAHKEMESİNE</strong></p>');
  });
  it('kısa yanıt bir, uzun yanıt en çok üç saniye sürer', () => {
    expect(revealTime('Kısa yanıt.')).toBe(1000);
    expect(revealTime('söz '.repeat(200))).toBe(2000);
    expect(revealTime('söz '.repeat(5000))).toBe(3000);
  });
  it('yanıt en az sekiz adımda açılır, son adım geçmişteki görünümle aynıdır', () => {
    const show = (shown?: number) => renderToStaticMarkup(createElement(AnswerCard, { text: answer, shown }));
    const total = pieceSizes(answer).reduce((sum, n) => sum + n, 0);
    const steps = new Set(Array.from({ length: total }, (_, i) => show(i + 1)));
    expect(steps.size).toBeGreaterThanOrEqual(8);
    expect(show(total)).toBe(show());
    for (const step of steps) balanced(step);
    expect(show(3)).not.toContain('Bu yanıtta belirtilmedi.');
  });
});

describe('aşama kareleri', () => {
  const signal = new AbortController().signal;
  it('yalnız bilinen aşamalar gösterilir', () => {
    expect(['kaynak', 'yazim', 'denetim', 'toString', 5].map(stageText)).toEqual(['Madde metinleri aranıyor…', 'Yanıt yazılıyor…', 'Atıflar denetleniyor…', '', '']);
  });
  it('aşamadan önceki ret, durum kodunu korur', async () => {
    const response = await staged(signal, async () => Response.json({ error: 'Sınır' }, { status: 429 }));
    expect(response.status).toBe(429);
  });
  it('aşamalar sonuçtan önce ve sırayla gelir', async () => {
    let finish = () => {};
    const wait = new Promise<void>((resolve) => { finish = resolve; });
    const response = await staged(signal, async (stage) => { stage('kaynak'); stage('yazim'); await wait; stage('denetim'); return new Response(frame({ token: 'Yanıt' })); });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect((await reader.read()).value).toBe(frame({ stage: 'kaynak' }));
    finish();
    let rest = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += part.value;
    expect(rest).toBe(frame({ stage: 'yazim' }) + frame({ stage: 'denetim' }) + frame({ token: 'Yanıt' }));
  });
  it('sonraki hata akışta bildirilir, bağlantı kapanınca iş durur', async () => {
    const failed = await staged(signal, async (stage) => { stage('yazim'); await new Promise((resolve) => setTimeout(resolve, 5)); return Response.json({ error: 'Süre doldu.' }, { status: 503 }); });
    expect(await failed.text()).toContain(frame({ error: 'Süre doldu.' }));
    let stopped!: AbortSignal;
    const left = await staged(signal, (stage, inner) => { stopped = inner; stage('yazim'); return new Promise(() => {}); });
    await left.body!.cancel();
    expect(stopped.aborted).toBe(true);
  });
  it('iki yol aynı üç aşamayı aynı sırayla bildirir, ham model çıktısını göndermez', () => {
    for (const path of ['app/api/visitor/noblerai/route.ts', 'app/api/hukuk-ai/workspace/route.ts']) {
      const source = readFileSync(path, 'utf8');
      const at = ["'kaynak'", "await lawContext(", "'yazim'", 'generate(\n', "'denetim'", 'finishAnswer({ raw'].map((part) => source.lastIndexOf(part));
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(Math.min(...at)).toBeGreaterThan(0);
      expect(source).toMatch(/\(\) => \{\},\n\s+(?:\(\) => \{\}|\(item\) => updates\.push\(item\)|\(h\) => updates)/u);
    }
  });
});
