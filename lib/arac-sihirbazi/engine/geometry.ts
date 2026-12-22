// Koordinat dönüşümlerinin TEK yeri. pdf-lib'e bağlı değildir; önizleme de motor da bunu kullanır.
//
// Üç düzlem vardır:
//   tuval   : önizleme pikselleri, orijin SOL ÜST
//   görünen : punto, sayfanın EKRANDA GÖRÜNEN hali (döndürme uygulanmış), orijin SOL ALT
//   ham     : PDF içerik koordinatları (döndürme uygulanmamış, kırpma kutusu kaymış olabilir)

export interface Size {
  width: number;
  height: number;
}

/** Görünen düzlemde kutu: x, y sol ALT köşedir. */
export interface Box extends Size {
  x: number;
  y: number;
}

/** Sayfanın ham kutusu (CropBox ile MediaBox'ın kesişimi) ve /Rotate değeri. */
export interface PageFrame extends Box {
  rotation: number;
}

/** Önizleme ölçeği: bir punto kaç tuval pikseli? */
export function previewScale(canvasWidth: number, pageWidthInPoints: number): number {
  return canvasWidth / pageWidthInPoints;
}

/** Tuvaldeki üst kenardan PDF'teki alt kenara: pdfY = pageHeight - (canvasY / scale) - boxHeight. */
export function canvasYToPdfY(canvasY: number, scale: number, pageHeight: number, boxHeight: number): number {
  return pageHeight - canvasY / scale - boxHeight;
}

/** canvasYToPdfY'nin tersi. */
export function pdfYToCanvasY(pdfY: number, scale: number, pageHeight: number, boxHeight: number): number {
  return (pageHeight - pdfY - boxHeight) * scale;
}

/** 90 ve 270 derece döndürülmüş sayfada en ile boy yer değiştirir. */
export function visibleSize(page: Size & { rotation: number }): Size {
  return page.rotation % 180 === 0 ? { width: page.width, height: page.height } : { width: page.height, height: page.width };
}

export type Matrix = [number, number, number, number, number, number];

/** Görünen düzlemi ham düzleme çeviren matris (PDF "cm" sırası: a b c d e f). */
export function visibleToRaw({ x, y, width, height, rotation }: PageFrame): Matrix {
  switch (rotation) {
    case 90:
      return [0, 1, -1, 0, x + width, y];
    case 180:
      return [-1, 0, 0, -1, x + width, y + height];
    case 270:
      return [0, -1, 1, 0, x, y + height];
    default:
      return [1, 0, 0, 1, x, y];
  }
}

export function applyMatrix([a, b, c, d, e, f]: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/** Sol üst köşesi (punto) verilen kutuyu sayfanın içinde tutar. Sığmayan kutu sol üste yaslanır. */
export function clampToPage(point: { left: number; top: number }, box: Size, page: Size): { left: number; top: number } {
  return {
    left: Math.max(0, Math.min(point.left, page.width - box.width)),
    top: Math.max(0, Math.min(point.top, page.height - box.height)),
  };
}

export const POINTS_PER_MM = 72 / 25.4;
