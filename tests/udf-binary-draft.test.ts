import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { packDraft, readDraft } from '@/lib/udf/binary-draft.server';

const scope = { owner: 'a', bureau: 'b' };
const image = 'data:image/png;base64,' + randomBytes(2048).toString('base64');
const json = JSON.stringify({ type: 'doc', attrs: { src: image }, footer: image, text: 'Şğİı', trashedAt: '2026-12-01' });

it('eski JSON içeriğini ve özel alanları aynen korur', () => {
  for (const value of [json, '{"n":12345678901234567890,"src":"data:image/png;base64,??"}', '{"text":"lexlieu-gorsel:x"}']) {
    expect(readDraft(scope, value, () => undefined)).toBe(value);
    const { body, images } = packDraft(scope, value);
    expect(readDraft(scope, body, k => images.get(k))).toBe(value);
  }
});

it('aynı görseli sürümler arasında paylaşır ve görsel kaldırılınca geçmişi korur', () => {
  const store = new Map<string, Buffer>();
  const versions = [json, json.replace('Şğİı', 'Yeni'), '{"type":"doc"}'];
  const bodies = versions.map(value => {
    const packed = packDraft(scope, value);
    for (const [key, data] of packed.images) if (!store.has(key)) store.set(key, data);
    return packed.body;
  });
  expect(store.size).toBe(1);
  expect(bodies.map(body => readDraft(scope, body, k => store.get(k)))).toEqual(versions);
});

it('eksik veya bozuk görsel ile belge açmaz', () => {
  const { body, images } = packDraft(scope, json);
  expect(() => readDraft(scope, body, () => undefined)).toThrow();
  const broken = Buffer.from([...images.values()][0]);
  broken[12] ^= 1;
  expect(() => readDraft(scope, body, () => broken)).toThrow();
  body[0] = 9;
  expect(() => readDraft(scope, body, () => broken)).toThrow();
});

it('farklı hesap ve büroların adreslerini ayırır', () => {
  const packed = packDraft(scope, json);
  for (const other of [{ ...scope, owner: 'x' }, { ...scope, bureau: 'x' }]) {
    expect([...packDraft(other, json).images.keys()]).not.toEqual([...packed.images.keys()]);
    expect(() => readDraft(other, packed.body, k => packed.images.get(k))).toThrow();
  }
});

it('sıkıştırılabilen görseli kayıpsız açar', () => {
  const value = JSON.stringify({ src: 'data:image/png;base64,' + Buffer.alloc(4096).toString('base64') });
  const { body, images } = packDraft(scope, value);
  expect([...images.values()][0].length).toBeLessThan(4096);
  expect(readDraft(scope, body, k => images.get(k))).toBe(value);
});
