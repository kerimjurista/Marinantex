import type { ComponentType } from 'react';
import type { PdfInspection } from '../engine/inspect';
import type { CallOptions, createEngineClient } from '../worker/client';

// Bir aracın kabuğa taktığı modül: seçenekler, doğrulama ve motor çağrısı.

export type EngineClient = ReturnType<typeof createEngineClient>;

/** Kontrolden geçmiş, işlenmeye hazır dosya. */
export interface ReadyFile {
  id: string;
  name: string;
  size: number;
  info: PdfInspection;
  /** Yalnızca önizleme için dosya tutamacı. PDF işi buradan yapılmaz, worker'a gider. */
  file: File;
}

export interface ToolOptionsProps<O> {
  options: O;
  onChange: (options: O) => void;
  files: readonly ReadyFile[];
  /** Kabuğun doğrulama mesajını gösterdiği öğenin id'si (aria-describedby için). */
  issueId: string;
  issue: string | null;
}

export interface ToolRunArgs<O> {
  files: readonly ReadyFile[];
  /** Dosyaların bu çalıştırma için okunmuş baytları. İşlem bitince referans düşer. */
  inputs: Uint8Array[];
  options: O;
  client: EngineClient;
  call: CallOptions;
}

export interface ToolOutput {
  bytes: Uint8Array;
  pageCount: number | null;
  /** İşlemin adı: "birleştirilmiş". İndirilen dosyada ASCII'ye çevrilir, belge adında olduğu gibi kullanılır. */
  operation: string;
  extension: 'pdf' | 'zip' | 'txt' | 'png' | 'jpg' | 'docx' | 'xlsx' | 'udf';
  mimeType: string;
  /** Sonuç ekranında gösterilecek açıklamalar. */
  notes?: string[];
  /** Metin çıktısı: sonuç ekranında gösterilir ve panoya kopyalanabilir. */
  text?: string;
  /** Amaç dosyayı küçültmek: boyut farkı yüzdeyle gösterilir; küçülmediyse orijinal önerilir. */
  compareSize?: boolean;
  /** Çıktı parolayla açılır; içeriğini okuyan adımlara (Noblerai) gönderilemez. */
  locked?: boolean;
}

/** Belirli bir hatadan sonra önerilen, isteğe bağlı ikinci yol (ör. taranmış belgede OCR). */
export interface ToolRecovery<O> {
  code: string;
  hint: string;
  label: string;
  /** Önerinin ayarları; ayar ekranı bunlarla açılır, işlemi yine kullanıcı başlatır. null: önerilmez. */
  apply: (options: O) => O | null;
}

export interface ToolModule<O> {
  initialOptions: O;
  Options: ComponentType<ToolOptionsProps<O>>;
  /** Başlatmayı engelleyen sorunun Türkçe mesajı; yoksa null. */
  validate: (options: O, files: readonly ReadyFile[]) => string | null;
  /** Önizlemede vurgulanacak sayfalar (1 tabanlı), ilk dosya için. */
  highlightPages?: (options: O, files: readonly ReadyFile[]) => ReadonlySet<number> | null;
  /** Araç kendi (tıklanabilir) önizlemesini çiziyorsa kabuk salt-okunur önizlemeyi göstermez. */
  ownPreview?: boolean;
  run: (args: ToolRunArgs<O>) => Promise<ToolOutput>;
  recovery?: ToolRecovery<O>;
  /** Aracın durum makinesi DIŞINDA tuttuğu gizli veriyi (parola) siler: işlem bitince, geri dönünce, çıkışta. */
  forget?: () => void;
}
