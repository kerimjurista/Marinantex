import type { ImageType } from './image-type';
import type { RasterFormat } from './raster-plan';
import { PdfEngineError } from './types';

// Tuval ve görsel çözücü bu katmana dışarıdan verilir (pdfjs.ts ile aynı desen): worker
// OffscreenCanvas + createImageBitmap sağlar, Node testleri @napi-rs/canvas.

/** Tuvalin motorun kullandığı kısmı. */
export interface RasterCanvas {
  width: number;
  height: number;
  getContext(type: '2d', options?: { alpha?: boolean; willReadFrequently?: boolean }): RasterContext | null;
}

export interface RasterContext {
  fillStyle: unknown;
  imageSmoothingQuality?: string;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(source: unknown, x: number, y: number, width: number, height: number): void;
  getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
}

/** Çözülmüş görsel; ölçüler EXIF yönü UYGULANDIKTAN sonrakidir. */
export interface DecodedImage {
  width: number;
  height: number;
  source: unknown;
  close(): void;
}

export interface RasterHost {
  createCanvas(width: number, height: number): RasterCanvas;
  /** quality yalnızca JPEG içindir (0–1). */
  encode(canvas: RasterCanvas, format: RasterFormat, quality?: number): Promise<Uint8Array>;
  /** Çözülemeyen görselde hata fırlatır. */
  decode(bytes: Uint8Array, type: ImageType): Promise<DecodedImage>;
  /**
   * pdf.js getDocument'a eklenecek, ortama özgü ayarlar. onMissing, çizim için gereken bir dosya
   * (görsel çözücü, yazı tipi) alınamadığında çağrılır.
   */
  documentOptions(onMissing: () => void): Record<string, unknown>;
}

let host: (() => RasterHost | null) | null = null;

export function provideRaster(next: () => RasterHost | null): void {
  host = next;
}

export function getRaster(): RasterHost {
  const current = host?.() ?? null;
  if (!current) throw new PdfEngineError('UNSUPPORTED_BROWSER');
  return current;
}

/** Piksel belleğini hemen bırakır; çöp toplayıcıyı beklemek telefonda sekmeyi düşürür. */
export function releaseCanvas(canvas: RasterCanvas): void {
  canvas.width = 0;
  canvas.height = 0;
}
