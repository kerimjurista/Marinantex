import {
  clip,
  concatTransformationMatrix,
  drawObject,
  endPath,
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  type PDFDocument,
  type PDFPage,
} from 'pdf-lib';

// Sayfayı A4'e oranını bozmadan sığdırır ve ortalar. İçerik bir form nesnesine alınır; böylece
// desen ve gölgelendirmeler de birlikte ölçeklenir. Kırpma kutusunun dışında kalan (sayfada
// görünmeyen) içerik görünür hale gelmez. Metin metin olarak kalır, notlar ve bağlantılar taşınır.

const A4_SHORT = 595.28;
const A4_LONG = 841.89;
const TOLERANCE = 1;

/** Koordinat çiftleri tutan not (annotation) alanları. */
const POINT_KEYS = ['QuadPoints', 'Vertices', 'L', 'CL'] as const;

type Transform = { scale: number; dx: number; dy: number };

function transformPoints(value: unknown, { scale, dx, dy }: Transform): number[] | null {
  if (!(value instanceof PDFArray)) return null;
  const result: number[] = [];
  for (let i = 0; i < value.size(); i++) {
    const item = value.lookup(i);
    if (!(item instanceof PDFNumber)) return null;
    result.push(item.asNumber() * scale + (i % 2 === 0 ? dx : dy));
  }
  return result;
}

function transformAnnotations(page: PDFPage, transform: Transform): void {
  const annotations = page.node.Annots();
  if (!annotations) return;
  const { context } = page.node;
  for (let i = 0; i < annotations.size(); i++) {
    const annotation = annotations.lookup(i);
    if (!(annotation instanceof PDFDict)) continue;
    for (const key of ['Rect', ...POINT_KEYS]) {
      const points = transformPoints(annotation.lookup(PDFName.of(key)), transform);
      if (points) annotation.set(PDFName.of(key), context.obj(points));
    }
    const ink = annotation.lookup(PDFName.of('InkList'));
    if (ink instanceof PDFArray) {
      for (let j = 0; j < ink.size(); j++) {
        const points = transformPoints(ink.lookup(j), transform);
        if (points) ink.set(j, context.obj(points));
      }
    }
  }
}

/** Yatay sayfa yatay A4'e, dikey sayfa dikey A4'e sığdırılır. Zaten A4 olan sayfaya dokunulmaz. */
export async function fitPageToA4(doc: PDFDocument, page: PDFPage): Promise<void> {
  const box = page.getCropBox();
  const unitValue = page.node.lookup(PDFName.of('UserUnit'));
  const unit = unitValue instanceof PDFNumber ? unitValue.asNumber() : 1;
  const landscape = box.width > box.height;
  const width = landscape ? A4_LONG : A4_SHORT;
  const height = landscape ? A4_SHORT : A4_LONG;
  if (Math.abs(box.width * unit - width) <= TOLERANCE && Math.abs(box.height * unit - height) <= TOLERANCE) return;

  const scale = Math.min(width / box.width, height / box.height);
  const transform: Transform = {
    scale,
    dx: (width - box.width * scale) / 2 - box.x * scale,
    dy: (height - box.height * scale) / 2 - box.y * scale,
  };

  const { context } = page.node;
  if (page.node.Contents()) {
    const embedded = await doc.embedPage(
      page,
      { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height },
      [1, 0, 0, 1, 0, 0],
    );
    await embedded.embed();
    const name = PDFName.of('LexSayfa');
    const contents = context.contentStream([
      pushGraphicsState(),
      concatTransformationMatrix(scale, 0, 0, scale, transform.dx, transform.dy),
      rectangle(box.x, box.y, box.width, box.height),
      clip(),
      endPath(),
      drawObject(name),
      popGraphicsState(),
    ]);
    page.node.set(PDFName.of('Resources'), context.obj({ XObject: { LexSayfa: embedded.ref } }));
    page.node.set(PDFName.of('Contents'), context.register(contents));
  }
  transformAnnotations(page, transform);
  for (const key of ['BleedBox', 'TrimBox', 'ArtBox', 'UserUnit']) page.node.delete(PDFName.of(key));
  page.setMediaBox(0, 0, width, height);
  page.setCropBox(0, 0, width, height);
}
