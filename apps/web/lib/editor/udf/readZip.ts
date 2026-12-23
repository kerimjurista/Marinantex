export interface ZipReadEntry {
  name: string;
  data: Uint8Array;
}

const MAX_ZIP_ENTRY_COUNT = 500;
const MAX_ZIP_TOTAL_BYTES = 16 * 1024 * 1024;

function readUInt16LE(input: Uint8Array, offset: number): number {
  return input[offset]! | (input[offset + 1]! << 8);
}

function readUInt32LE(input: Uint8Array, offset: number): number {
  return (
    input[offset]! |
    (input[offset + 1]! << 8) |
    (input[offset + 2]! << 16) |
    (input[offset + 3]! << 24)
  ) >>> 0;
}

/**
 * Minimal ZIP reader for locally generated uncompressed archives.
 * It iterates local file headers and reads stored entries.
 */
export function readStoredZipEntries(archive: Uint8Array): ZipReadEntry[] {
  const entries: ZipReadEntry[] = [];
  const headerSignature = 0x04034b50;
  let cursor = 0;
  let totalBytes = 0;

  while (cursor + 30 <= archive.length) {
    if (entries.length >= MAX_ZIP_ENTRY_COUNT) {
      throw new Error(`UDF arsivi çok fazla dosya iceriyor (>${MAX_ZIP_ENTRY_COUNT}).`);
    }

    const signature = readUInt32LE(archive, cursor);
    if (signature !== headerSignature) {
      break;
    }

    const compressionMethod = readUInt16LE(archive, cursor + 8);
    if (compressionMethod !== 0) {
      throw new Error(`Unsupported compression method: ${compressionMethod}`);
    }

    const compressedSize = readUInt32LE(archive, cursor + 18);
    const uncompressedSize = readUInt32LE(archive, cursor + 22);
    const fileNameLength = readUInt16LE(archive, cursor + 26);
    const extraFieldLength = readUInt16LE(archive, cursor + 28);

    const fileNameStart = cursor + 30;
    const fileNameEnd = fileNameStart + fileNameLength;
    const dataStart = fileNameEnd + extraFieldLength;
    const dataEnd = dataStart + compressedSize;

    if (fileNameEnd > archive.length || dataStart > archive.length) {
      throw new Error("Corrupted ZIP: invalid file header offsets");
    }

    if (dataEnd > archive.length) {
      throw new Error("Corrupted ZIP: entry data exceeds archive length");
    }

    const name = new TextDecoder().decode(archive.slice(fileNameStart, fileNameEnd));
    const data = archive.slice(dataStart, dataEnd);

    if (compressedSize !== uncompressedSize) {
      throw new Error(`Compressed size mismatch for ${name}`);
    }

    totalBytes += uncompressedSize;
    if (totalBytes > MAX_ZIP_TOTAL_BYTES) {
      throw new Error(`UDF arsivi çok buyuk (>${MAX_ZIP_TOTAL_BYTES} byte).`);
    }

    entries.push({ name, data });
    cursor = dataEnd;
  }

  return entries;
}

export function readStoredZipEntryMap(archive: Uint8Array): Record<string, Uint8Array> {
  const map: Record<string, Uint8Array> = {};
  readStoredZipEntries(archive).forEach((entry) => {
    map[entry.name] = entry.data;
  });
  return map;
}

/** Türkçe Windows'un ZIP dosya adlarında kullandığı kod sayfasının (CP857) 0x80 ve sonrası. */
const CP857 =
  "ÇüéâäàåçêëèïîıÄÅÉæÆôöòûùİÖÜø£ØŞşáíóúñÑĞğ¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ºªÊËÈ\ufffdÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµ\ufffd×ÚÛÙìÿ¯´\u00ad±\ufffd¾¶§÷¸°¨·¹³²■\u00a0";

/** ZIP'teki adlar çoğunlukla UTF-8'dir; değilse dosya Türkçe Windows'ta sıkıştırılmıştır. */
function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return Array.from(bytes, (byte) => (byte < 0x80 ? String.fromCharCode(byte) : CP857[byte - 0x80])).join("");
  }
}

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;

function findEndOfCentralDirectory(archive: Uint8Array): number {
  const lowest = Math.max(0, archive.length - 22 - 0xffff);
  for (let offset = archive.length - 22; offset >= lowest; offset -= 1) {
    if (readUInt32LE(archive, offset) === END_OF_CENTRAL_DIRECTORY) {
      return offset;
    }
  }
  return -1;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_ENTRY_BYTES) {
      await reader.cancel();
      throw new Error("UDF dosyasının içeriği çok büyük, açılamadı.");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

export interface ZipDirectory {
  names: string[];
  read: (name: string) => Promise<Uint8Array | null>;
}

/**
 * Sıkıştırılmış UDF arşivlerini merkezi dizinden okur. UYAP Editör, boyutları
 * yerel başlığa yazmayabildiği için yerel başlıklara güvenilmez.
 */
export function openZip(archive: Uint8Array): ZipDirectory {
  const end = archive.length >= 22 ? findEndOfCentralDirectory(archive) : -1;
  if (end < 0) {
    throw new Error("Bu dosya geçerli bir UDF değil.");
  }
  const count = readUInt16LE(archive, end + 10);
  if (count > MAX_ZIP_ENTRY_COUNT) {
    throw new Error("UDF dosyası çok fazla parça içeriyor, açılamadı.");
  }

  const entries = new Map<string, { method: number; flags: number; size: number; offset: number }>();
  let cursor = readUInt32LE(archive, end + 16);
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > archive.length || readUInt32LE(archive, cursor) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new Error("UDF dosyası bozuk, açılamadı.");
    }
    const nameLength = readUInt16LE(archive, cursor + 28);
    const name = decodeName(archive.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.set(name, {
      flags: readUInt16LE(archive, cursor + 8),
      method: readUInt16LE(archive, cursor + 10),
      size: readUInt32LE(archive, cursor + 20),
      offset: readUInt32LE(archive, cursor + 42),
    });
    cursor += 46 + nameLength + readUInt16LE(archive, cursor + 30) + readUInt16LE(archive, cursor + 32);
  }

  return {
    names: [...entries.keys()],
    async read(name) {
      const entry = entries.get(name);
      if (!entry) return null;
      if (entry.flags & 1) {
        throw new Error("UDF dosyası parolalı, açılamadı.");
      }
      if (
        entry.offset + 30 > archive.length ||
        readUInt32LE(archive, entry.offset) !== LOCAL_FILE_HEADER
      ) {
        throw new Error("UDF dosyası bozuk, açılamadı.");
      }
      const start =
        entry.offset + 30 +
        readUInt16LE(archive, entry.offset + 26) +
        readUInt16LE(archive, entry.offset + 28);
      if (start + entry.size > archive.length) {
        throw new Error("UDF dosyası bozuk, açılamadı.");
      }
      const data = archive.subarray(start, start + entry.size);
      if (entry.method === 0) return data;
      if (entry.method !== 8) {
        throw new Error("UDF dosyasının sıkıştırma türü desteklenmiyor.");
      }
      try {
        return await inflate(data);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("UDF")) throw error;
        throw new Error("UDF dosyası bozuk, açılamadı.");
      }
    },
  };
}
