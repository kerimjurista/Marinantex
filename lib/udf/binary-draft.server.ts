import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

export type DraftScope = { owner: string; bureau: string };
type Reference = { image: string };
const limit = 8 * 1024 * 1024;
const digest = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');

function namespace({ owner, bureau }: DraftScope) {
  if (!owner || !bureau) throw Error('Belge sahibi ve büro gerekli.');
  return digest(JSON.stringify([owner, bureau]));
}

// İlk bayt depolama biçimini belirtir. Görsel asla yeniden kodlanmaz.
function encode(raw: Buffer) {
  const zipped = gzipSync(raw);
  const smaller = zipped.length < raw.length;
  return Buffer.concat([Buffer.from([smaller ? 1 : 0]), smaller ? zipped : raw]);
}

function decode(value: Buffer) {
  if (value[0] === 1) return gunzipSync(value.subarray(1), { maxOutputLength: limit });
  if (value[0] === 0 && value.length <= limit + 1) return value.subarray(1);
  throw Error('Geçersiz kayıt biçimi.');
}

// JSON'u yeniden serileştirmeden parçala. Bilinmeyen alanlar, sayılar ve
// standart dışı veri adresleri kaynak metindeki biçimleriyle korunur.
export function packDraft(scope: DraftScope, json: string) {
  if (Buffer.byteLength(json) > limit) throw Error('Taslak sınırı aşıldı.');
  JSON.parse(json);
  const space = namespace(scope);
  const images = new Map<string, Buffer>();
  const parts: (string | Reference)[] = [];
  let offset = 0;
  for (const match of json.matchAll(/"data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/]{256,}={0,2})"/g)) {
    const bytes = Buffer.from(match[1], 'base64');
    if (bytes.toString('base64') !== match[1]) continue;
    const id = digest(bytes);
    const end = match.index! + match[0].length - 1;
    parts.push(json.slice(offset, end - match[1].length), { image: id });
    offset = end;
    const key = space + '/' + id;
    if (!images.has(key)) images.set(key, encode(bytes));
  }
  parts.push(json.slice(offset));
  const body = Buffer.from(JSON.stringify({ v: 1, space, sha: digest(json), parts }));
  if (body.length > limit) throw Error('Taslak paketlenemedi.');
  return { body: encode(body), images };
}

// Eski JSON veya yeni ikili kayıt. Eksik görselle kısmi belge döndürme.
export function readDraft(scope: DraftScope, body: string | Buffer, lookup: (key: string) => Buffer | undefined) {
  if (typeof body === 'string') {
    JSON.parse(body);
    return body;
  }
  const space = namespace(scope);
  const record = JSON.parse(decode(body).toString('utf8'));
  if (record.v !== 1 || record.space !== space || !Array.isArray(record.parts)) throw Error('Geçersiz taslak veya kapsam.');
  const chunks: string[] = [];
  let size = 0;
  for (const item of record.parts) {
    let chunk: string;
    if (typeof item === 'string') chunk = item;
    else {
      if (typeof item?.image !== 'string' || !/^[a-f0-9]{64}$/.test(item.image)) throw Error('Geçersiz görsel adresi.');
      const stored = lookup(space + '/' + item.image);
      if (!stored) throw Error('Görsel bulunamadı.');
      const bytes = decode(stored);
      if (digest(bytes) !== item.image) throw Error('Görsel doğrulanamadı.');
      chunk = bytes.toString('base64');
    }
    size += Buffer.byteLength(chunk);
    if (size > limit) throw Error('Taslak sınırı aşıldı.');
    chunks.push(chunk);
  }
  const json = chunks.join('');
  if (digest(json) !== record.sha) throw Error('Taslak doğrulanamadı.');
  JSON.parse(json);
  return json;
}
