export type GazetteKind =
  | 'kanun' | 'kararname' | 'aym' | 'yargitay' | 'danistay' | 'cumhurbaskani' | 'yonetmelik'
  | 'teblig' | 'genelge' | 'kurul' | 'andlasma' | 'atama' | 'diger';

export type GazetteItem = {
  /** Gazete'nin kendi dosya adı, ör. "20261231M1-1". */
  id: string;
  title: string;
  kind: GazetteKind;
  label: string;
  url: string;
  isPdf: boolean;
  score: number;
};

export type GazetteIssue = {
  id: string;
  name: string;
  url: string;
  pdfUrl: string;
  pdfBytes: number | null;
  items: GazetteItem[];
};

export type GazetteDay = { date: string; number: string | null; issues: GazetteIssue[] };

/** "metin": maddenin kendi sözleri. "yapay-zeka": modelin yazdığı özet. */
export type GazetteNote = {
  text: string;
  origin: 'metin' | 'yapay-zeka';
  effective: string | null;
  /** Modelin yazdığı kısa başlık; resmî başlık her zaman altında durur. */
  headline?: string;
};
export type GazetteNotes = Record<string, GazetteNote>;

/** Geriye doğru açılabilen gün sayısı; yapay zekâ kullanımını da sınırlar. */
export const GAZETTE_WINDOW_DAYS = 14;
export const shiftDay = (date: string, days: number) =>
  new Date(Date.parse(date + 'T12:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
