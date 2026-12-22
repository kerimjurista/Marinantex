// pdf.js worker girişi. Polyfill, pdf.js worker kodundan önce değerlendirilir.
// Worker dosyası pdfjs-dist paketinden derleme sırasında paketlenir; public/ altına elle
// kopyalanmaz, bu yüzden API ile worker sürümü birbirinden kayamaz.
import '../polyfills';
import 'pdfjs-dist/build/pdf.worker.min.mjs';
