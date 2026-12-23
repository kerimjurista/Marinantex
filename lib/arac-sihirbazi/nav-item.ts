import { Wand2 } from 'lucide-react';
import { isAracSihirbaziEnabled } from './flag';

// Kenar çubuğu ve Ctrl+K paleti bu dosyayı içe aktarır; her sayfanın paketine girer.
// Bu yüzden messages.ts'i değil, yalnızca bu tek etiketi taşır (diğer sayfaların JS'i büyümesin).
export const ARAC_SIHIRBAZI_NAV_LABEL = 'Araç Sihirbazı';
/** Dosya detayındaki belge satırında; aynı nedenle burada. */
export const ARAC_SIHIRBAZI_OPEN_LABEL = 'Araç Sihirbazı’nda aç';

export const aracSihirbaziNavItems = isAracSihirbaziEnabled
  ? ([{ href: '/tools/arac-sihirbazi', label: ARAC_SIHIRBAZI_NAV_LABEL, icon: Wand2 }] as const)
  : ([] as const);
