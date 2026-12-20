import { randomUUID } from 'node:crypto';

export interface PortalMessageAttachmentStored {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  contentBase64: string;
  uploadedAt: string;
}

export interface PortalMessageAttachmentInput {
  fileName: string;
  mimeType?: string;
  fileSize?: number;
  contentBase64: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.trunc(parsed);
}

function sanitizeFileName(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/]+/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 180);
  return cleaned || 'attachment.bin';
}

function sanitizeMimeType(input: string | undefined): string {
  const value = (input ?? '').trim().toLowerCase();
  if (!value) return 'application/octet-stream';
  return value.slice(0, 120);
}

export function getPortalMessageAttachmentConfig() {
  return {
    maxAttachments: parsePositiveInt(process.env.PORTAL_MESSAGE_ATTACHMENTS_MAX_COUNT, 3),
    maxBytesPerAttachment: parsePositiveInt(process.env.PORTAL_MESSAGE_ATTACHMENTS_MAX_BYTES, 2 * 1024 * 1024),
  };
}

export function normalizePortalMessageAttachments(
  attachments: PortalMessageAttachmentInput[],
): PortalMessageAttachmentStored[] {
  const { maxAttachments, maxBytesPerAttachment } = getPortalMessageAttachmentConfig();

  if (attachments.length > maxAttachments) {
    throw new Error(`En fazla ${maxAttachments} ek gönderilebilir.`);
  }

  const normalized: PortalMessageAttachmentStored[] = [];
  const nowIso = new Date().toISOString();

  for (const item of attachments) {
    const contentBase64 = item.contentBase64.trim();
    if (!contentBase64) {
      throw new Error('Ek içeriği boş olamaz.');
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(contentBase64, 'base64');
    } catch {
      throw new Error('Ek içeriği çözümlenemedi.');
    }

    if (!buffer.length) {
      throw new Error('Ek içeriği boş olamaz.');
    }

    if (buffer.length > maxBytesPerAttachment) {
      throw new Error(`Ek boyutu sınırı aşıldı (maksimum ${maxBytesPerAttachment} bayt).`);
    }

    if (item.fileSize && Math.abs(item.fileSize - buffer.length) > 64) {
      throw new Error('Ek boyutu doğrulanamadı.');
    }

    normalized.push({
      id: randomUUID(),
      fileName: sanitizeFileName(item.fileName),
      mimeType: sanitizeMimeType(item.mimeType),
      fileSize: buffer.length,
      contentBase64: buffer.toString('base64'),
      uploadedAt: nowIso,
    });
  }

  return normalized;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function extractPortalMessageAttachments(metadata: unknown): PortalMessageAttachmentStored[] {
  if (!isObject(metadata)) {
    return [];
  }

  const list = metadata.attachments;
  if (!Array.isArray(list)) {
    return [];
  }

  return list
    .map((item) => {
      if (!isObject(item)) {
        return null;
      }

      const id = typeof item.id === 'string' ? item.id : randomUUID();
      const fileName = typeof item.fileName === 'string' ? sanitizeFileName(item.fileName) : null;
      const mimeType = typeof item.mimeType === 'string' ? sanitizeMimeType(item.mimeType) : 'application/octet-stream';
      const fileSize = typeof item.fileSize === 'number' && Number.isFinite(item.fileSize) ? Math.trunc(item.fileSize) : null;
      const contentBase64 = typeof item.contentBase64 === 'string' ? item.contentBase64.trim() : null;
      const uploadedAt = typeof item.uploadedAt === 'string' ? item.uploadedAt : null;

      if (!fileName || !contentBase64 || !fileSize || fileSize <= 0) {
        return null;
      }

      return {
        id,
        fileName,
        mimeType,
        fileSize,
        contentBase64,
        uploadedAt: uploadedAt ?? new Date().toISOString(),
      } satisfies PortalMessageAttachmentStored;
    })
    .filter((item): item is PortalMessageAttachmentStored => Boolean(item));
}
