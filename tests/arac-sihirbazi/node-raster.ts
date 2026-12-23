// Node'da tuval, yazı tipi ve pdf.js: Word/metin dönüştürme ve düzenleyici testleri kullanır.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { provideFonts } from '@/lib/arac-sihirbazi/engine/fonts';
import { provideRaster, type RasterCanvas } from '@/lib/arac-sihirbazi/engine/raster';
import { useNodePdfJs } from './fixtures';

const PUBLIC = path.resolve(__dirname, '../../public');

export function useNodeEngine() {
  useNodePdfJs();
  provideFonts(async (file) => new Uint8Array(await readFile(path.join(PUBLIC, file))));
  provideRaster(() => ({
    createCanvas: (width, height) => createCanvas(width, height) as unknown as RasterCanvas,
    encode: async (canvas, format, quality = 0.92) => {
      const native = canvas as unknown as Canvas;
      return new Uint8Array(format === 'png' ? await native.encode('png') : await native.encode('jpeg', quality * 100));
    },
    decode: async (bytes) => {
      const image = await loadImage(Buffer.from(bytes));
      return { width: image.width, height: image.height, source: image, close: () => {} };
    },
    documentOptions: () => ({}),
  }));
}

export function png(width: number, height: number, paint: (context: ReturnType<Canvas['getContext']>) => void) {
  const canvas = createCanvas(width, height);
  paint(canvas.getContext('2d'));
  return new Uint8Array(canvas.toBuffer('image/png'));
}

/** Görünen piksel: PNG/JPG baytlarında (x, y) noktasının [r, g, b] değeri. */
export async function pixelReader(bytes: Uint8Array) {
  const image = await loadImage(Buffer.from(bytes));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return { width: image.width, height: image.height, at: (x: number, y: number) => [...context.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)] };
}
