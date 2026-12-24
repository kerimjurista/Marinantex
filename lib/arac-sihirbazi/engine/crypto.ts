// PDF standart korumasının (ISO 32000-1 §7.6, ISO 32000-2 §7.6) kullandığı temel işlemler. AES ve SHA
// tarayıcının WebCrypto'sundan gelir; WebCrypto'da olmayan MD5 ve RC4 burada yazılıdır. Bunlar
// yalnızca eski PDF'leri, kullanıcının verdiği parolayla ÇÖZMEK için gereklidir; başka yerde kullanılmaz.

const MD5_SHIFT = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_TABLE = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

export function md5(input: Uint8Array): Uint8Array {
  const length = (((input.length + 8) >> 6) + 1) << 6;
  const data = new Uint8Array(length);
  data.set(input);
  data[input.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(length - 8, (input.length << 3) >>> 0, true);
  view.setUint32(length - 4, Math.floor(input.length / 2 ** 29), true);
  const state = Int32Array.of(0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476);
  for (let offset = 0; offset < length; offset += 64) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      let mix: number;
      let word: number;
      if (round === 0) [mix, word] = [(b & c) | (~b & d), i];
      else if (round === 1) [mix, word] = [(d & b) | (~d & c), (5 * i + 1) % 16];
      else if (round === 2) [mix, word] = [b ^ c ^ d, (3 * i + 5) % 16];
      else [mix, word] = [c ^ (b | ~d), (7 * i) % 16];
      const sum = (a + mix + MD5_TABLE[i] + view.getInt32(offset + word * 4, true)) | 0;
      const shift = MD5_SHIFT[round * 4 + (i % 4)];
      [a, d, c, b] = [d, c, b, (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0];
    }
    state[0] += a;
    state[1] += b;
    state[2] += c;
    state[3] += d;
  }
  const output = new Uint8Array(16);
  const outputView = new DataView(output.buffer);
  state.forEach((value, index) => outputView.setInt32(index * 4, value, true));
  return output;
}

/** RC4 simetriktir: aynı işlem hem şifreler hem çözer. */
export function rc4(key: Uint8Array, input: Uint8Array): Uint8Array {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const output = new Uint8Array(input.length);
  for (let n = 0, i = 0, j = 0; n < input.length; n++) {
    i = (i + 1) & 255;
    const a = s[i];
    j = (j + a) & 255;
    const b = s[j];
    s[i] = b;
    s[j] = a;
    output[n] = input[n] ^ s[(a + b) & 255];
  }
  return output;
}

type Bytes = Uint8Array<ArrayBuffer>;
const own = (bytes: Uint8Array): Bytes => bytes as Bytes;

export async function sha(bits: 256 | 384 | 512, input: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(`SHA-${bits}`, own(input)));
}

export function importAesKey(key: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', own(key), 'AES-CBC', false, ['encrypt', 'decrypt']);
}

/** Dolgusuz AES-CBC şifreleme (uzunluk 16'nın katı): WebCrypto'nun eklediği son blok atılır. */
export async function aesEncryptRaw(key: CryptoKey, iv: Uint8Array, input: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: own(iv) }, key, own(input))).subarray(0, input.length);
}

/**
 * Dolgusuz AES-CBC çözme (uzunluk 16'nın katı). WebCrypto geçerli dolgu ister; bu yüzden sona,
 * çözülünce tam bir dolgu bloğu veren bir şifreli blok eklenir.
 */
export async function aesDecryptRaw(key: CryptoKey, iv: Uint8Array, input: Uint8Array): Promise<Uint8Array> {
  if (input.length === 0) return input;
  const padding = await aesEncryptRaw(key, input.subarray(input.length - 16), new Uint8Array(16).fill(16));
  const padded = new Uint8Array(input.length + 16);
  padded.set(input);
  padded.set(padding, input.length);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: own(iv) }, key, padded));
}

/** PDF'teki AES verisini üretir: rastgele IV + PKCS#7 dolgulu AES-CBC. */
export async function aesEncryptPdf(key: CryptoKey, input: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, own(input)));
  const output = new Uint8Array(16 + body.length);
  output.set(iv);
  output.set(body, 16);
  return output;
}

/** PDF'teki AES verisi: ilk 16 bayt IV, sonrası PKCS#7 dolgulu. Dolgusu bozuk veriler de okunur. */
export async function aesDecryptPdf(key: CryptoKey, input: Uint8Array): Promise<Uint8Array> {
  let data = input;
  if (data.length % 16 === 15) {
    // Akışın son baytı 0x0D ise ayrıştırıcı onu satır sonu sanıp atmış olabilir.
    data = new Uint8Array(input.length + 1);
    data.set(input);
    data[input.length] = 0x0d;
  }
  const end = data.length - (data.length % 16);
  if (end <= 16) return new Uint8Array(0);
  const iv = data.subarray(0, 16);
  const body = data.subarray(16, end);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: own(iv) }, key, own(body)));
  } catch {
    return aesDecryptRaw(key, iv, body);
  }
}
