'use client';

import { Button } from '@/components/ui/button';
import { DialogFrame } from './dialog-frame';

const GROUPS = (mod: string, mac: boolean) => [
  {
    title: 'Yazı',
    rows: [
      ['Kalın, italik, altı çizili', `${mod}B, ${mod}I, ${mod}U`],
      ['Üstü çizili', mac ? '⌘⇧X' : 'Alt+Shift+5'],
      ['Üst simge, alt simge', `${mod}. ve ${mod},`],
      ['Büyük/küçük harf değiştir', 'Shift+F3'],
      ['Biçimi temizle', mac ? '⌘\\' : 'Ctrl+Boşluk'],
    ],
  },
  {
    title: 'Paragraf',
    rows: [
      ['Stil ara ve uygula', `${mod}Shift+S`],
      ['Normal metin, Başlık 1-4', mac ? '⌘⌥0, ⌘⌥1-4' : 'Ctrl+Alt+0, Ctrl+Alt+1-4'],
      ['Stil panelini aç, kapat', mac ? '⌘⌥⇧S' : 'Ctrl+Alt+Shift+S'],
      ['Sola, ortaya, sağa, iki yana', `${mod}Shift+L, E, R, J`],
      ['Numaralı liste, madde imi', `${mod}Shift+7, ${mod}Shift+8`],
      ['Aynı paragrafta yeni satır', 'Shift+Enter'],
      ['Yeni sayfa', `${mod}Enter`],
      ['Dipnot ekle', mac ? '⌘⌥F' : 'Ctrl+Alt+F'],
      ['Bölünmez boşluk', `${mod}Shift+Boşluk`],
    ],
  },
  {
    title: 'Belge',
    rows: [
      ['Kaydet', `${mod}S`],
      ['Geri al, yinele', `${mod}Z, ${mod}Y`],
      ['Bul ve değiştir', `${mod}F`],
      ['Yazdır', `${mod}P`],
      ['Sonraki yazım hatası veya öneri', 'F7'],
      ['Metni düzelt', 'Shift+F7'],
      ['Araç ara', mac ? '⌥/' : 'Alt+/'],
      ['Noblerai ile düzelt', `${mod}J`],
      ['Yorum yap', mac ? '⌘⌥M' : 'Ctrl+Alt+M'],
      ['Bağlantı ekle', `${mod}K`],
      ['Sözcüğü sözlükte ara', `${mod}Shift+Y`],
      ['Tarayıcının kendi menüsü', 'Shift+sağ tık'],
      ['Biçimsiz yapıştır', `${mod}Shift+V`],
    ],
  },
];

export function ShortcutsDialog({ mod, close }: { mod: string; close: () => void }) {
  return (
    <DialogFrame title="Klavye kısayolları" close={close}>
      {GROUPS(mod, mod === '⌘').map((group) => (
        <section key={group.title}>
          <h3 className="text-sm font-medium">{group.title}</h3>
          <dl className="mt-1 divide-y divide-[var(--border)] text-sm">
            {group.rows.map(([label, keys]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-1.5">
                <dt>{label}</dt>
                <dd className="text-right text-[var(--secondary)]">{keys}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div className="flex justify-end">
        <Button onClick={close}>Kapat</Button>
      </div>
    </DialogFrame>
  );
}
