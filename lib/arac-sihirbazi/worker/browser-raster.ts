import { IMAGE_MIME } from '../engine/image-type';
import type { RasterCanvas, RasterHost } from '../engine/raster';
import { applyMaskFilter } from '../engine/soft-mask';
import { PdfEngineError } from '../engine/types';
import { pdfAssetOptions } from '../pdfjs-assets';

// Worker'da tuval: OffscreenCanvas + createImageBitmap. pdf.js'in DOM isteyen parçalarının
// (tuval üretimi, SVG filtreleri, yazı tipi listesi) worker karşılıkları da buradadır.

type MaskFilter = { kind: 'luminosity' | 'alpha'; transfer: ArrayLike<number> | null };

const FILTER_PREFIX = 'lex-maske:';
const JPEG_QUALITY = 0.92;

function create2d(width: number, height: number): { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new PdfEngineError('OUT_OF_MEMORY');
  return { canvas, context };
}

/**
 * pdf.js maskeyi `ctx.filter = …; ctx.drawImage(maske, sx, sy, w, h, dx, dy, w, h)` diye uygular.
 * Bizim filtre adımız atanınca bir sonraki drawImage, maskenin dönüştürülmüş kopyasını çizer.
 */
function installMaskFilter(context: OffscreenCanvasRenderingContext2D, filters: ReadonlyMap<string, MaskFilter>): void {
  const native = Object.getOwnPropertyDescriptor(OffscreenCanvasRenderingContext2D.prototype, 'filter');
  const drawImage = context.drawImage.bind(context) as (...args: unknown[]) => void;
  let pending: MaskFilter | null = null;
  Object.defineProperty(context, 'filter', {
    configurable: true,
    get: () => native?.get?.call(context) ?? 'none',
    set: (value: string) => {
      pending = filters.get(value) ?? null;
      if (!pending) native?.set?.call(context, value);
    },
  });
  Object.defineProperty(context, 'drawImage', {
    configurable: true,
    value: (...args: unknown[]) => {
      const filter = pending;
      pending = null;
      if (!filter || args.length !== 9) {
        drawImage(...args);
        return;
      }
      const [source, sx, sy, width, height, ...target] = args as [OffscreenCanvas, number, number, number, number, ...number[]];
      const pixels = source.getContext('2d')?.getImageData(sx, sy, width, height);
      if (!pixels) throw new PdfEngineError('OUT_OF_MEMORY');
      applyMaskFilter(pixels.data, filter.kind, filter.transfer);
      const copy = create2d(width, height);
      copy.context.putImageData(pixels, 0, 0);
      drawImage(copy.canvas, 0, 0, width, height, ...target);
      copy.canvas.width = 0;
      copy.canvas.height = 0;
    },
  });
}

/** Her belge için ayrı: filtre adları belgeler arasında karışmasın. */
function documentFactories() {
  const filters = new Map<string, MaskFilter>();
  const register = (filter: MaskFilter) => {
    const name = `${FILTER_PREFIX}${filters.size}`;
    filters.set(name, filter);
    return name;
  };
  type Holder = { canvas: OffscreenCanvas | null; context: OffscreenCanvasRenderingContext2D | null };

  class CanvasFactory {
    create(width: number, height: number): Holder {
      const created = create2d(width, height);
      installMaskFilter(created.context, filters);
      return created;
    }
    reset(holder: Holder, width: number, height: number): void {
      if (!holder.canvas) return;
      holder.canvas.width = width;
      holder.canvas.height = height;
    }
    destroy(holder: Holder): void {
      if (holder.canvas) {
        holder.canvas.width = 0;
        holder.canvas.height = 0;
      }
      holder.canvas = null;
      holder.context = null;
    }
  }

  class FilterFactory {
    addFilter(): string {
      return 'none';
    }
    addHCMFilter(): string {
      return 'none';
    }
    addHighlightHCMFilter(): string {
      return 'none';
    }
    addAlphaFilter(transfer: ArrayLike<number>): string {
      return register({ kind: 'alpha', transfer });
    }
    addLuminosityFilter(transfer?: ArrayLike<number> | null): string {
      return register({ kind: 'luminosity', transfer: transfer ?? null });
    }
    destroy(): void {
      filters.clear();
    }
  }
  return { CanvasFactory, FilterFactory };
}

export function createBrowserRaster(): RasterHost | null {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  const { fonts } = self as unknown as { fonts?: FontFaceSet };
  return {
    createCanvas: (width, height) => new OffscreenCanvas(width, height) as unknown as RasterCanvas,
    async encode(canvas, format, quality = JPEG_QUALITY) {
      const blob = await (canvas as unknown as OffscreenCanvas).convertToBlob(
        format === 'png' ? { type: 'image/png' } : { type: 'image/jpeg', quality },
      );
      return new Uint8Array(await blob.arrayBuffer());
    },
    async decode(bytes, type) {
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: IMAGE_MIME[type] });
      // Telefon fotoğrafının yönü EXIF'tedir; uygulanmazsa sayfa yan yatar.
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() };
    },
    documentOptions: (onMissing) => ({
      ...documentFactories(),
      ...pdfAssetOptions(onMissing),
      ownerDocument: { fonts },
      // Worker yazı tipi yükleyemiyorsa harfler yol (path) olarak çizilir.
      disableFontFace: !fonts,
    }),
  };
}
