import type { PdfInspection } from '../engine/inspect';
import type { AcceptedKind, ToolSlug } from '../registry';

// Giriş sayfasında seçilen dosyayı araç sayfasına taşır; geri dönülünce dosya yerinde durur.
// Yalnızca bu sekmenin belleğindedir: tarayıcı deposuna ya da sunucuya yazılmaz, sayfa yenilenince silinir.

export interface PickedFiles {
  files: readonly File[];
  kind: AcceptedKind;
  info: PdfInspection | null;
  /** Belge dosya detayından açıldıysa adres eki (?dosya=&belge=); bilgisayardan seçildiyse boş. */
  query: string;
}

/** Araç Sihirbazı'ndan çıkıldıktan sonra dosyanın bellekte kalma süresi. Araç sayfası açılırken de geçen süredir. */
export const FORGET_AFTER_MS = 60_000;

let picked: PickedFiles | null = null;
let target: ToolSlug | null = null;
let holders = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function pickFiles(next: PickedFiles | null): void {
  picked = next;
  target = null;
}

/** Giriş sayfasına dönülünce: aynı adresle seçilmiş dosya. */
export function pickedFiles(query: string): PickedFiles | null {
  return picked?.query === query ? picked : null;
}

/** Dosya yalnızca giriş sayfasında tıklanan araca verilir; menüden açılan araç boş başlar. */
export function handTo(slug: ToolSlug | null): void {
  target = slug;
}

/** Sayfa iki kez kurulabildiği için dosya alınınca silinmez. */
export function handedFiles(slug: ToolSlug): readonly File[] | null {
  return picked && target === slug ? picked.files : null;
}

/** Araç Sihirbazı sayfaları açıkken dosya tutulur; son sayfa da kapanınca bir süre sonra unutulur. */
export function holdFiles(): () => void {
  holders++;
  clearTimeout(timer);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--holders === 0) timer = setTimeout(() => pickFiles(null), FORGET_AFTER_MS);
  };
}
