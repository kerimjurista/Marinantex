// pdfjs-dist, worker derlemesi için tip bildirimi yayımlamıyor. Yalnızca kullandığımız dışa aktarım.
declare module 'pdfjs-dist/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}
