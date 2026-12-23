// Word ve düz metin dosyalarını ilk baytlardan tanır; uzantıya güvenilmez.

const startsWith = (bytes: Uint8Array, header: readonly number[]) => header.every((value, index) => bytes[index] === value);

/** docx bir zip dosyasıdır; eski .doc ve parolalı Word dosyaları ise OLE kabıdır. */
export function sniffWord(bytes: Uint8Array): 'zip' | 'ole' | 'rtf' | null {
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'ole';
  if (startsWith(bytes, [0x7b, 0x5c, 0x72, 0x74, 0x66])) return 'rtf';
  return null;
}

/**
 * Metnin kodlaması. UTF-8 değilse Türkçe Windows (1254) kabul edilir: eski Not Defteri dosyaları böyledir.
 * null: dosya metin değil.
 */
export function sniffTextEncoding(bytes: Uint8Array): 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1254' | null {
  if (startsWith(bytes, [0xff, 0xfe])) return 'utf-16le';
  if (startsWith(bytes, [0xfe, 0xff])) return 'utf-16be';
  const sample = bytes.subarray(0, 4096);
  // Metinde bulunmayan denetim baytları: PDF, görsel, zip gibi ikili dosya.
  for (const value of sample) if (value < 9 || (value > 13 && value < 32 && value !== 0x1b && value !== 0x1a)) return null;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46]) || sniffWord(bytes)) return null;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'utf-8';
  } catch {
    return 'windows-1254';
  }
}
