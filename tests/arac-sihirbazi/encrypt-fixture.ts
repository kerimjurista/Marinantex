// Testler için gerçek şifreli PDF üretir (uygulama yalnızca AES-256 R6 ile şifreler: engine/lock.ts; eski yöntemleri yalnızca çözer).
// Motorun koduna bilerek dayanmaz: özetler ve AES node:crypto'dan, RC4 buradan gelir. Üretilen dosyanın
// doğruluğu testte ayrıca pdf.js ile açılarak sınanır.
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, type PDFObject } from 'pdf-lib';

export type Scheme = 'rc4-40' | 'rc4-128' | 'aes-128' | 'aes-256-r5' | 'aes-256';

const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const digest = (name: string, ...parts: Uint8Array[]) => parts.reduce((hash, part) => hash.update(part), createHash(name)).digest();

function rc4(key: Uint8Array, data: Uint8Array): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) % 256;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let a = 0;
  j = 0;
  return Buffer.from(data.map((byte) => {
    a = (a + 1) % 256;
    j = (j + s[a]) % 256;
    [s[a], s[j]] = [s[j], s[a]];
    return byte ^ s[(s[a] + s[j]) % 256];
  }));
}

function aes(key: Uint8Array, iv: Uint8Array, data: Uint8Array, padding = true): Buffer {
  const cipher = createCipheriv(key.length === 16 ? 'aes-128-cbc' : 'aes-256-cbc', key, iv);
  cipher.setAutoPadding(padding);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

function hash2B(password: Uint8Array, salt: Uint8Array, user: Uint8Array, r6: boolean): Buffer {
  let k = digest('sha256', password, salt, user);
  if (!r6) return k;
  for (let i = 0, last = 0; i < 64 || last > i - 32; i++) {
    const e = aes(k.subarray(0, 16), k.subarray(16, 32), Buffer.concat(Array.from({ length: 64 }, () => Buffer.concat([password, k, user]))), false);
    k = digest(['sha256', 'sha384', 'sha512'][Number(BigInt(`0x${e.subarray(0, 16).toString('hex')}`) % 3n)], e);
    last = e[e.length - 1];
  }
  return k.subarray(0, 32);
}

export interface EncryptOptions {
  scheme: Scheme;
  user: string;
  owner: string;
  /** Parola baytları (eski belgelerde program hangi kodlamayı kullandıysa). */
  encoding?: BufferEncoding | ((value: string) => Uint8Array);
  /** Nesneleri şifreli nesne akışına koyar (PDF 1.5+, bugünkü programların çoğu). */
  objectStreams?: boolean;
  encryptMetadata?: boolean;
}

export async function encryptPdf(input: Uint8Array, options: EncryptOptions): Promise<Uint8Array> {
  const { scheme, encoding = 'latin1', encryptMetadata = true } = options;
  const modern = scheme.startsWith('aes-256');
  const encode = (value: string) => Buffer.from(typeof encoding === 'function' ? encoding(value) : Buffer.from(value, modern ? 'utf8' : encoding));
  const [user, owner] = [encode(options.user), encode(options.owner)];
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  const { context } = doc;
  const id = randomBytes(16);
  const permissions = -3904;
  const hex = (bytes: Uint8Array) => `<${Buffer.from(bytes).toString('hex')}>`;

  let key: Buffer;
  let encrypt: string;
  if (modern) {
    const r6 = scheme === 'aes-256';
    key = randomBytes(32);
    const salts = randomBytes(32);
    const zero = Buffer.alloc(16);
    const none = Buffer.alloc(0);
    const u = Buffer.concat([hash2B(user, salts.subarray(0, 8), none, r6), salts.subarray(0, 16)]);
    const ue = aes(hash2B(user, salts.subarray(8, 16), none, r6), zero, key, false);
    const o = Buffer.concat([hash2B(owner, salts.subarray(16, 24), u, r6), salts.subarray(16, 32)]);
    const oe = aes(hash2B(owner, salts.subarray(24, 32), u, r6), zero, key, false);
    const perms = Buffer.alloc(16);
    perms.writeInt32LE(permissions, 0);
    perms.fill(0xff, 4, 8);
    perms.write(encryptMetadata ? 'Tadb' : 'Fadb', 8, 'latin1');
    const ecb = createCipheriv('aes-256-ecb', key, null).setAutoPadding(false);
    encrypt = `<< /Filter /Standard /V 5 /R ${r6 ? 6 : 5} /Length 256 /P ${permissions} /U ${hex(u)} /UE ${hex(ue)} /O ${hex(o)} /OE ${hex(oe)} /Perms ${hex(ecb.update(perms))} /EncryptMetadata ${encryptMetadata} /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF >>`;
  } else {
    const r = scheme === 'rc4-40' ? 2 : scheme === 'rc4-128' ? 3 : 4;
    const size = r === 2 ? 5 : 16;
    const pad = (value: Buffer) => Buffer.concat([value, PAD]).subarray(0, 32);
    const rounds = (value: Buffer) => {
      let next = value;
      if (r >= 3) for (let i = 0; i < 50; i++) next = digest('md5', next.subarray(0, size));
      return next.subarray(0, size);
    };
    const cascade = (secret: Buffer, data: Buffer) => {
      let next = rc4(secret, data);
      if (r >= 3) for (let i = 1; i < 20; i++) next = rc4(secret.map((byte) => byte ^ i), next);
      return next;
    };
    const o = cascade(rounds(digest('md5', pad(owner))), pad(user));
    const flags = Buffer.alloc(4);
    flags.writeInt32LE(permissions);
    key = rounds(digest('md5', pad(user), o, flags, id, r === 4 && !encryptMetadata ? Buffer.alloc(4, 0xff) : Buffer.alloc(0)));
    const u = r === 2 ? rc4(key, PAD) : Buffer.concat([cascade(key, digest('md5', PAD, id)), Buffer.alloc(16)]);
    const filters = r === 4 ? ` /EncryptMetadata ${encryptMetadata} /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV2 /Length 16 >> >> /StmF /StdCF /StrF /StdCF` : '';
    encrypt = `<< /Filter /Standard /V ${r === 2 ? 1 : r === 3 ? 2 : 4} /R ${r} /Length ${size * 8} /P ${permissions} /O ${hex(o)} /U ${hex(u)}${filters} >>`;
  }

  const cipher = (data: Uint8Array, number: number): Buffer => {
    if (modern) {
      const iv = randomBytes(16);
      return Buffer.concat([iv, aes(key, iv, data)]);
    }
    const suffix = Buffer.from([number & 255, (number >> 8) & 255, (number >> 16) & 255, 0, 0]);
    const isAes = scheme === 'aes-128';
    const objectKey = digest('md5', key, suffix, Buffer.from(isAes ? 'sAlT' : '', 'latin1')).subarray(0, Math.min(16, key.length + 5));
    if (!isAes) return rc4(objectKey, data);
    const iv = randomBytes(16);
    return Buffer.concat([iv, aes(objectKey, iv, data)]);
  };
  const encryptStrings = (object: PDFObject, number: number): PDFObject => {
    if (object instanceof PDFString || object instanceof PDFHexString) return PDFHexString.of(cipher(object.asBytes(), number).toString('hex'));
    if (object instanceof PDFDict) for (const [name, value] of object.entries()) object.set(name, encryptStrings(value, number));
    if (object instanceof PDFArray) for (let i = 0; i < object.size(); i++) object.set(i, encryptStrings(object.get(i), number));
    return object;
  };

  const chunks: Buffer[] = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const offsets = new Map<number, number>();
  const packed = new Map<number, [stream: number, index: number]>();
  let position = chunks[0].length;
  const write = (number: number, ...parts: Uint8Array[]) => {
    offsets.set(number, position);
    const chunk = Buffer.concat([Buffer.from(`${number} 0 obj\n`), ...parts, Buffer.from('\nendobj\n')]);
    chunks.push(chunk);
    position += chunk.length;
  };
  const writeStream = (number: number, dict: PDFDict, data: Uint8Array) => {
    dict.set(PDFName.of('Length'), context.obj(data.length));
    write(number, Buffer.from(`${dict.toString()}\nstream\n`, 'latin1'), data, Buffer.from('\nendstream'));
  };

  let next = context.largestObjectNumber + 1;
  const plain: [number, string][] = [];
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    const number = ref.objectNumber;
    if (object instanceof PDFRawStream) {
      const clear = !encryptMetadata && object.dict.get(PDFName.of('Type')) === PDFName.of('Metadata');
      encryptStrings(object.dict, number);
      writeStream(number, object.dict, clear ? object.contents : cipher(object.contents, number));
    } else if (options.objectStreams) plain.push([number, object.toString()]);
    else write(number, Buffer.from(encryptStrings(object, number).toString(), 'latin1'));
  }
  const encryptNumber = next++;
  write(encryptNumber, Buffer.from(encrypt));
  const trailer = `/Root ${context.trailerInfo.Root} /Info ${context.trailerInfo.Info ?? 'null'} /Encrypt ${encryptNumber} 0 R /ID [${hex(id)} ${hex(id)}]`;
  if (!options.objectStreams) {
    const start = position;
    const lines = Array.from({ length: next }, (_, n) => (offsets.has(n) ? `${String(offsets.get(n)).padStart(10, '0')} 00000 n \n` : '0000000000 65535 f \n'));
    chunks.push(Buffer.from(`xref\n0 ${next}\n${lines.join('')}trailer\n<< /Size ${next} ${trailer} >>\nstartxref\n${start}\n%%EOF\n`));
    return new Uint8Array(Buffer.concat(chunks));
  }
  const streamNumber = next++;
  let body = '';
  const index = plain.map(([number, text], i) => {
    const entry = `${number} ${body.length}`;
    body += `${text}\n`;
    packed.set(number, [streamNumber, i]);
    return entry;
  });
  const head = `${index.join(' ')}\n`;
  writeStream(streamNumber, context.obj({ Type: 'ObjStm', N: plain.length, First: head.length }), cipher(Buffer.from(head + body, 'latin1'), streamNumber));
  const xrefNumber = next++;
  const start = position;
  const rows = Buffer.alloc(next * 7);
  for (let n = 0; n < next; n++) {
    const inStream = packed.get(n);
    const offset = n === xrefNumber ? start : offsets.get(n);
    rows.writeUInt8(inStream ? 2 : offset === undefined ? 0 : 1, n * 7);
    rows.writeUInt32BE(inStream ? inStream[0] : (offset ?? 0), n * 7 + 1);
    rows.writeUInt16BE(inStream ? inStream[1] : 0, n * 7 + 5);
  }
  write(xrefNumber, Buffer.from(`<< /Type /XRef /Size ${next} /W [1 4 2] ${trailer} /Length ${rows.length} >>\nstream\n`), rows, Buffer.from('\nendstream'));
  chunks.push(Buffer.from(`startxref\n${start}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(chunks));
}
