import {
  clip,
  concatTransformationMatrix,
  drawObject,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
} from 'pdf-lib';
import { layoutImagePage, type ImagePageOptions } from './image-layout';
import { sniffImage, type ImageType } from './image-type';
import { activeLimits, assertInputLimits } from './limits';
import { createPdf, savePdf } from './load';
import { getRaster, releaseCanvas, type DecodedImage } from './raster';
import type { RasterFormat } from './raster-plan';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

export interface ImageInfo {
  type: ImageType;
  /** EXIF yönü uygulanmış ölçüler. */
  width: number;
  height: number;
  /** Görselde saydam bölge var mı? */
  transparent: boolean;
}

async function decode(bytes: Uint8Array): Promise<{ image: DecodedImage; type: ImageType }> {
  const type = sniffImage(bytes);
  if (type === 'heic') throw new PdfEngineError('UNSUPPORTED_IMAGE', { reason: 'heic' });
  if (!type) throw new PdfEngineError('UNSUPPORTED_IMAGE');
  const raster = getRaster();
  let image: DecodedImage;
  try {
    image = await raster.decode(bytes, type);
  } catch {
    // Türü tanınan ama açılamayan dosya: bozuk ya da yarım.
    throw new PdfEngineError('UNSUPPORTED_IMAGE', { reason: 'broken' });
  }
  const { maxCanvasPixels } = activeLimits();
  if (image.width * image.height > maxCanvasPixels) {
    image.close();
    throw new PdfEngineError('TOO_LARGE', { limit: 'imagePixels', max: maxCanvasPixels });
  }
  return { image, type };
}

const SAMPLE_SIDE = 200;

/** Küçültülmüş kopyada tam opak olmayan piksel arar. */
function hasTransparency(image: DecodedImage): boolean {
  const scale = Math.min(1, SAMPLE_SIDE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = getRaster().createCanvas(width, height);
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new PdfEngineError('OUT_OF_MEMORY');
    context.drawImage(image.source, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
    return false;
  } finally {
    releaseCanvas(canvas);
  }
}

/** Seçim adımındaki kontrol: tür, gerçekten açılabildiği ve ölçüleri. */
export async function inspectImage(bytes: Uint8Array): Promise<ImageInfo> {
  assertInputLimits([bytes]);
  const { image, type } = await decode(bytes);
  try {
    return { type, width: image.width, height: image.height, transparent: type !== 'jpg' && hasTransparency(image) };
  } finally {
    image.close();
  }
}

/** Her kenardan kesilecek oran (0–1). Kesilen bölge çıktıya HİÇ yazılmaz. */
export interface ImageCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PreparedImage {
  bytes: Uint8Array;
  format: RasterFormat;
  width: number;
  height: number;
}

/**
 * Görseli tuvalden geçirip yeniden kodlar. pdf-lib CMYK ve progressive JPEG'i hatalı gömer, WebP'yi
 * hiç tanımaz; bu adımdan sonra elimizde her zaman düz RGB JPEG ya da PNG vardır. EXIF yönü piksele
 * işlenir ve EXIF (konum bilgisi dahil) atılır.
 */
export async function prepareImage(bytes: Uint8Array, options: { format: 'auto' | RasterFormat; maxSide?: number; crop?: ImageCrop }): Promise<PreparedImage> {
  const { image, type } = await decode(bytes);
  // PNG çoğunlukla ekran görüntüsü ya da tarama: kayıpsız kalsın. Diğerleri zaten kayıplı.
  const format = options.format === 'auto' ? (type === 'png' ? 'png' : 'jpg') : options.format;
  try {
    const scale = Math.min(1, (options.maxSide ?? Infinity) / Math.max(image.width, image.height));
    const crop = options.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const fullWidth = image.width * scale;
    const fullHeight = image.height * scale;
    const width = Math.max(1, Math.round(fullWidth * (1 - crop.left - crop.right)));
    const height = Math.max(1, Math.round(fullHeight * (1 - crop.top - crop.bottom)));
    const canvas = getRaster().createCanvas(width, height);
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new PdfEngineError('OUT_OF_MEMORY');
      if (format === 'jpg') {
        // JPEG saydamlık tutamaz; saydam yerler siyah değil beyaz olsun.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
      }
      context.imageSmoothingQuality = 'high';
      if (options.crop) context.drawImage(image.source, -crop.left * fullWidth, -crop.top * fullHeight, fullWidth, fullHeight);
      else context.drawImage(image.source, 0, 0, width, height);
      return { bytes: await getRaster().encode(canvas, format), format, width, height };
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    image.close();
  }
}

/** Her görsel bir sayfa olur; sayfa sırası girdi sırasıdır. */
export async function imagesToPdf(inputs: Uint8Array[], options: ImagePageOptions, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits(inputs);
  if (inputs.length === 0) throw new PdfEngineError('EMPTY_RESULT');
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await createPdf();
  for (let i = 0; i < inputs.length; i++) {
    const prepared = await prepareImage(inputs[i], { format: 'auto' });
    await checkpoint(percentOf(i + 0.5, inputs.length, 0, 90));
    const embedded = prepared.format === 'png' ? await doc.embedPng(prepared.bytes) : await doc.embedJpg(prepared.bytes);
    await embedded.embed();
    const layout = layoutImagePage(prepared, options);
    const page = doc.addPage([layout.page.width, layout.page.height]);
    const name = page.node.newXObject('LexGorsel', embedded.ref);
    page.pushOperators(
      pushGraphicsState(),
      rectangle(layout.area.x, layout.area.y, layout.area.width, layout.area.height),
      clip(),
      endPath(),
      concatTransformationMatrix(layout.image.width, 0, 0, layout.image.height, layout.image.x, layout.image.y),
      drawObject(name),
      popGraphicsState(),
    );
    await checkpoint(percentOf(i + 1, inputs.length, 0, 90));
  }
  const bytes = await savePdf(doc);
  await checkpoint(100);
  return { bytes, pageCount: doc.getPageCount() };
}
