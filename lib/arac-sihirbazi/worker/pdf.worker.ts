// Araç Sihirbazı motor worker'ı. Ağır pdf-lib / pdf.js işleri ana thread'de değil burada çalışır.
import '../polyfills';
import { provideFonts } from '../engine/fonts';
import { provideOcr } from '../engine/ocr';
import { providePdfJs } from '../engine/pdfjs';
import { provideRaster } from '../engine/raster';
import { openBrowserOcr } from './browser-ocr';
import { createBrowserRaster } from './browser-raster';
import { createWorkerHandler, type WorkerResponse } from './protocol';

type WorkerScope = {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  addEventListener(type: 'error' | 'unhandledrejection', listener: (event: Event) => void): void;
};

const scope = self as unknown as WorkerScope;

// pdf.js bu worker'ın İÇİNDE çalışır: worker modülü globalThis.pdfjsWorker olarak verilince
// pdf.js ikinci bir worker açmaz. Yalnızca metin çıkarma gibi pdf.js gereken işlerde yüklenir.
providePdfJs(async () => {
  const pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs');
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;
  return import('pdfjs-dist');
});

provideRaster(createBrowserRaster);

provideOcr(openBrowserOcr);

provideFonts(async (path) => {
  const response = await fetch(new URL(path, self.location.origin));
  if (!response.ok) throw new Error('font');
  return new Uint8Array(await response.arrayBuffer());
});

const handler = createWorkerHandler((message, transfer) => scope.postMessage(message, transfer));

scope.addEventListener('message', (event: MessageEvent) => handler.onMessage(event.data));
scope.addEventListener('error', (event: Event) => {
  event.preventDefault();
  handler.onFatal();
});
scope.addEventListener('unhandledrejection', (event: Event) => {
  event.preventDefault();
  handler.onFatal();
});
