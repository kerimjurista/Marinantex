import type { Regime, Unit } from './engine';

// Süreler mevzuat.gov.tr metinlerinin arşiv kopyalarıyla ve sonrasında kabul edilen değişiklik kanunlarının TBMM metinleriyle karşılaştırıldı.
// Kontrol tarihi: 23.12.2026.
export type DeadlineType = 'due_date' | 'objection_deadline' | 'response_deadline';
export type Preset = {
  id: string;
  label: string;
  /** Süreyi başlatan olay; tarih alanının etiketi olur. */
  start: string;
  amount: number;
  unit: Unit;
  regime: Regime;
  law: string;
  deadlineType: DeadlineType;
};

export const presets: Preset[] = [
  { id: 'cevap', label: 'Cevap dilekçesi', start: 'Dava dilekçesinin davalıya tebliği', amount: 2, unit: 'hafta', regime: 'hmk', law: 'HMK m. 127', deadlineType: 'response_deadline' },
  { id: 'cevap-basit', label: 'Cevap dilekçesi (basit yargılama)', start: 'Dava dilekçesinin davalıya tebliği', amount: 2, unit: 'hafta', regime: 'hmk', law: 'HMK m. 317/2', deadlineType: 'response_deadline' },
  { id: 'istinaf', label: 'Hukukta istinaf', start: 'İlamın tebliği', amount: 2, unit: 'hafta', regime: 'hmk', law: 'HMK m. 345', deadlineType: 'due_date' },
  { id: 'temyiz', label: 'Hukukta temyiz', start: 'Bölge adliye mahkemesi kararının tebliği', amount: 2, unit: 'hafta', regime: 'hmk', law: 'HMK m. 361', deadlineType: 'due_date' },
  { id: 'ceza-istinaf', label: 'Cezada istinaf', start: 'Gerekçeli kararın tebliği', amount: 2, unit: 'hafta', regime: 'cmk', law: 'CMK m. 273', deadlineType: 'due_date' },
  { id: 'ceza-temyiz', label: 'Cezada temyiz', start: 'Gerekçeli kararın tebliği', amount: 2, unit: 'hafta', regime: 'cmk', law: 'CMK m. 291', deadlineType: 'due_date' },
  { id: 'odeme-emri', label: 'İlamsız takipte ödeme emrine itiraz', start: 'Ödeme emrinin tebliği', amount: 7, unit: 'gün', regime: 'iik', law: 'İİK m. 62', deadlineType: 'objection_deadline' },
  { id: 'kambiyo', label: 'Kambiyo takibinde itiraz ve şikâyet', start: 'Ödeme emrinin tebliği', amount: 5, unit: 'gün', regime: 'iik', law: 'İİK m. 168', deadlineType: 'objection_deadline' },
  { id: 'para-cezasi', label: 'İdari para cezasına başvuru', start: 'Kararın tebliği veya tefhimi', amount: 15, unit: 'gün', regime: 'kabahat', law: 'Kabahatler K. m. 27', deadlineType: 'objection_deadline' },
  { id: 'iptal', label: 'İdare mahkemesinde iptal davası', start: 'İdari işlemin yazılı bildirimi', amount: 60, unit: 'gün', regime: 'iyuk', law: 'İYUK m. 7', deadlineType: 'due_date' },
  { id: 'vergi', label: 'Vergi mahkemesinde dava', start: 'Vergi işleminin tebliği', amount: 30, unit: 'gün', regime: 'iyuk', law: 'İYUK m. 7', deadlineType: 'due_date' },
];

export const findPreset = (id: string | null | undefined) => presets.find((item) => item.id === id);
