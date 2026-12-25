import type { StyleDef } from "./model";

/** Stil menüsünün ve panelinin yaptırdığı işler. */
export interface StyleActions {
  apply: (id: string) => void;
  /** Stil, seçili paragrafın görünüşünü alır. */
  update: (id: string) => void;
  /** Stilin kullanıldığı bütün yerleri seçer. */
  select: (id: string) => void;
  /** Düzenleme penceresini açar; `null` yeni stil oluşturur. */
  edit: (id: string | null) => void;
  setVisibility: (id: string, visibility: { galleryVisible?: boolean; hideUntilUsed?: boolean }) => void;
  /** Hazır stil özgün hâline döner, kişinin kendi stili silinir. */
  remove: (id: string) => void;
  /** Hazır stil değiştirildi mi. */
  isChanged: (style: StyleDef) => boolean;
  clear: () => void;
  saveAsDefaults: () => void;
  useDefaults: () => void;
  resetAll: () => void;
  togglePanel: () => void;
  panelOpen: boolean;
}

/** Ctrl+Shift+S bu olayı yollar; araç çubuğu menüyü arama kutusuyla açar. */
export const OPEN_STYLE_MENU_EVENT = "editor:open-style-menu";
