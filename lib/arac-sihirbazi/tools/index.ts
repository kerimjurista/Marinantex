import type { ComponentType } from 'react';
import type { ToolDefinition, ToolSlug } from '../registry';

// Aktif araçların modül yükleyicileri. Yalnızca istemcideki araç yükleyicisi (ui/tool-loader.tsx)
// içe aktarır; her araç kendi chunk'ında, yalnızca o araç açılınca yüklenir.
export type ToolComponent = ComponentType<{ definition: ToolDefinition }>;

export const toolModules: Partial<Record<ToolSlug, () => Promise<{ default: ToolComponent }>>> = {
  'pdf-duzenle': () => import('./pdf-duzenle'),
  'pdf-birlestir': () => import('./pdf-birlestir'),
  'pdf-bol': () => import('./pdf-bol'),
  'sayfa-cikar': () => import('./sayfa-cikar'),
  'sayfa-sil': () => import('./sayfa-sil'),
  'sayfa-duzenle': () => import('./sayfa-duzenle'),
  'word-pdf': () => import('./word-pdf'),
  'excel-pdf': () => import('./excel-pdf'),
  'udf-pdf': () => import('./udf-pdf'),
  'metin-pdf': () => import('./metin-pdf'),
  'gorsel-pdf': () => import('./gorsel-pdf'),
  'pdf-word': () => import('./pdf-word'),
  'pdf-excel': () => import('./pdf-excel'),
  'pdf-udf': () => import('./pdf-udf'),
  'pdf-gorsel': () => import('./pdf-gorsel'),
  'word-udf': () => import('./word-udf'),
  'udf-word': () => import('./udf-word'),
  filigran: () => import('./filigran'),
  'sayfa-numarasi': () => import('./sayfa-numarasi'),
  'metin-ekle': () => import('./metin-ekle'),
  'imza-ekle': () => import('./imza-ekle'),
  sikistir: () => import('./sikistir'),
  'belge-bilgileri': () => import('./belge-bilgileri'),
  'metin-cikar': () => import('./metin-cikar'),
  'parola-kaldir': () => import('./parola-kaldir'),
  'parola-ekle': () => import('./parola-ekle'),
};
