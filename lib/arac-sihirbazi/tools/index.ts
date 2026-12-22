import type { ComponentType } from 'react';
import type { ToolDefinition, ToolSlug } from '../registry';

// Aktif araçların modül yükleyicileri. Yalnızca istemcideki araç yükleyicisi (ui/tool-loader.tsx)
// içe aktarır; her araç kendi chunk'ında, yalnızca o araç açılınca yüklenir.
export type ToolComponent = ComponentType<{ definition: ToolDefinition }>;

export const toolModules: Partial<Record<ToolSlug, () => Promise<{ default: ToolComponent }>>> = {
  'pdf-birlestir': () => import('./pdf-birlestir'),
  'sayfa-cikar': () => import('./sayfa-cikar'),
};
