import { docxToUdf, pdfToDocx, pdfToUdf, pdfToXlsx, udfToDocx } from '../engine/convert';
import { docxToPdf, inspectWord } from '../engine/docx';
import { editPdf, isolatePage, readPageLines } from '../engine/editor';
import { imagesToPdf, inspectImage } from '../engine/images';
import { inspect } from '../engine/inspect';
import { lockPdf } from '../engine/lock';
import { clearMetadata, readMetadata, writeMetadata } from '../engine/metadata';
import { compressPdf } from '../engine/optimize';
import { extractPages, mergePdfs, organizePages, removePages, rotatePages, splitPdf, splitPdfForDownload } from '../engine/pages';
import { inspectText, textToPdf } from '../engine/plain-text';
import { renderPages } from '../engine/render';
import { addPageNumbers, addSignatureImage, addTexts, addWatermark } from '../engine/stamp';
import { extractText } from '../engine/text';
import { PdfEngineError, type EngineContext } from '../engine/types';
import { inspectUdf, udfToPdf } from '../engine/udf';
import { unlockPdf } from '../engine/unlock';
import { inspectExcel, xlsxToPdf } from '../engine/xlsx';

type NoOptions = Record<string, never>;

/** Seçenek ve ilerleme gerektirmeyen tek adımlık okuma işlemlerini ortak imzaya uydurur. */
function inputOnly<R>(read: (input: Uint8Array) => Promise<R>) {
  return (input: Uint8Array, options: NoOptions, ctx: EngineContext): Promise<R> => {
    if (ctx.signal.aborted) return Promise.reject(new PdfEngineError('ABORTED'));
    void options;
    return read(input);
  };
}

// Worker'ın çalıştırabildiği motor işlemleri. Yeni araç = buraya bir satır.
export const engineOps = {
  inspect: inputOnly(inspect),
  inspectImage: inputOnly(inspectImage),
  inspectWord: inputOnly(inspectWord),
  inspectText: inputOnly(inspectText),
  inspectUdf: inputOnly(inspectUdf),
  inspectExcel: inputOnly(inspectExcel),
  mergePdfs,
  splitPdf,
  splitPdfForDownload,
  extractPages,
  removePages,
  rotatePages,
  organizePages,
  imagesToPdf,
  docxToPdf,
  xlsxToPdf,
  udfToPdf,
  textToPdf,
  pdfToDocx,
  pdfToXlsx,
  pdfToUdf,
  docxToUdf,
  udfToDocx,
  renderPages,
  readPageLines,
  isolatePage,
  editPdf,
  addWatermark,
  addPageNumbers,
  addTexts,
  addSignatureImage,
  extractText,
  readMetadata: inputOnly(readMetadata),
  writeMetadata,
  clearMetadata,
  compressPdf,
  unlockPdf,
  lockPdf,
} satisfies Record<string, (input: never, options: never, ctx: EngineContext) => Promise<unknown>>;

export type EngineOps = typeof engineOps;
export type OpName = keyof EngineOps;
export type OpInput<K extends OpName> = Parameters<EngineOps[K]>[0];
export type OpOptions<K extends OpName> = Parameters<EngineOps[K]>[1];
export type OpResult<K extends OpName> = Awaited<ReturnType<EngineOps[K]>>;

export function isOpName(value: unknown): value is OpName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(engineOps, value);
}
