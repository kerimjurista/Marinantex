import { AlignLeft, BookOpen, FilePenLine, FileSearch, LibraryBig, PenLine, ShieldCheck, type LucideIcon } from 'lucide-react';
import { modes } from '@/lib/hukuk-ai/context';

type Choice = { mode: string; name: string; /** İşlem seçilince başlık. */ title: string; /** Kutuda ne yazılacağı. */ hint: string; icon: LucideIcon };

export const choices: Choice[] = [
  { mode: modes[1], name: 'Dilekçe hazırla', title: 'Hangi dilekçeyi hazırlayalım?', hint: 'Olayı ve talebinizi kısaca anlatın…', icon: FilePenLine },
  { mode: modes[2], name: 'Sözleşme incele', title: 'Hangi sözleşmeye bakalım?', hint: 'Sözleşmeyi ekleyin veya metnini yapıştırın…', icon: FileSearch },
  { mode: modes[5], name: 'Belge özetle', title: 'Hangi belgeyi özetleyelim?', hint: 'Belgeyi ekleyin veya metnini yapıştırın…', icon: AlignLeft },
  { mode: modes[4], name: 'Mevzuat incele', title: 'Hangi maddeye bakalım?', hint: 'Konuyu veya maddeyi yazın. Örnek: TBK 347', icon: BookOpen },
  { mode: modes[7], name: 'Riskleri değerlendir', title: 'Hangi olayı değerlendirelim?', hint: 'Olayı anlatın, riskleri sıralayalım…', icon: ShieldCheck },
  { mode: modes[6], name: 'Metin düzenle', title: 'Hangi metni düzeltelim?', hint: 'Düzeltilecek metni yapıştırın…', icon: PenLine },
  { mode: modes[3], name: 'İçtihat araştır', title: 'Hangi konuda karar arayalım?', hint: 'Konuyu yazın, arama terimlerini önerelim…', icon: LibraryBig },
];

/** Açılış: ortada başlık, altında oval işlem düğmeleri. Soru kutusu altta ayrı durur. */
export function Start({ mode, disabled, plain, ready = false, pick }: { mode: string; disabled: boolean; plain: boolean; /** Belge eklendi. */ ready?: boolean; pick: (mode: string) => void }) {
  const chosen = choices.find((item) => item.mode === mode);
  return (
    <div className="hai-hero">
      <h2>{ready ? 'Belgeniz hazır' : chosen?.title ?? 'Bugün neyi inceleyelim?'}</h2>
      <p>{ready ? 'Aşağıdan bir işlem seçin veya sorunuzu yazın.' : chosen ? 'Aşağıdaki kutuya yazın. Vazgeçmek için işlemi yeniden seçin.' : plain ? 'Sorunuzu aşağıya yazın.' : 'Bir işlem seçin veya sorunuzu aşağıya yazın.'}</p>
      {!plain && !ready && (
        <ul className="hai-picks" aria-label="İşlemler">
          {choices.map(({ icon: Icon, ...item }) => (
            <li key={item.mode}>
              <button type="button" disabled={disabled} aria-pressed={mode === item.mode} onClick={() => pick(mode === item.mode ? modes[0] : item.mode)}>
                <i aria-hidden>
                  <Icon />
                </i>
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
