// Excel dönüştürücülerinin ayarları. Saf dosya: arayüz de içe aktarır.

export const EXCEL_ORIENTATIONS = ['otomatik', 'dikey', 'yatay'] as const;

export interface ExcelToPdfOptions {
  orientation: (typeof EXCEL_ORIENTATIONS)[number];
  /** Çerçevesi olmayan hücrelerin arasına açık gri çizgi. */
  gridLines: boolean;
}

export const EXCEL_CONTENTS = ['tablolar', 'hepsi'] as const;

export interface PdfToExcelOptions {
  content: (typeof EXCEL_CONTENTS)[number];
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
}
