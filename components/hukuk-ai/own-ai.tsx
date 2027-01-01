'use client';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** Açılıştaki seçim: soru Noblerai'ye mi sorulacak, kullanıcının kendi uygulamasına mı? */
export function AiChoice({ own, choose }: { own: boolean; choose: (own: boolean) => void }) {
  return (
    <fieldset className="hai-choice">
      <legend>Hangi yapay zekâyı kullanacaksınız?</legend>
      {([[false, 'Noblerai'], [true, 'Kendi yapay zekâm']] as const).map(([value, name]) => (
        <label key={name}>
          <input type="radio" name="noblerai-secim" checked={own === value} onChange={() => choose(value)} />
          <span>{name}</span>
        </label>
      ))}
    </fieldset>
  );
}

function CopyRow({ label, text }: { label: string; text: string }) {
  const [note, setNote] = useState('');
  return (
    <div className="hai-address">
      <code>{text}</code>
      <button
        type="button"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setNote('Kopyalandı');
          } catch {
            setNote('Kopyalanamadı, metni seçip kopyalayın');
          }
        }}
      >
        {note === 'Kopyalandı' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}Kopyala
      </button>
      <small role="status">{note}</small>
    </div>
  );
}

/** Kullanıcının kendi yapay zekâ uygulamasına Lexlieu'nün kanun bağlayıcısını ekleme adımları. */
export function OwnAi() {
  const address = window.location.origin + '/api/mcp';
  return (
    <div className="hai-own">
      <p>Claude gibi bir uygulamanız varsa Lexlieu’nün kanun metinlerini ona bağlayabilirsiniz. Sohbet o uygulamada, kendi aboneliğinizle sürer; Noblerai soru hakkınız azalmaz.</p>
      <h3>1. Bağlayıcı adresini kopyalayın</h3>
      <CopyRow label="Bağlayıcı adresini kopyala" text={address} />
      <h3>2. Uygulamanıza ekleyin</h3>
      <details open>
        <summary>Claude</summary>
        <ol>
          <li><a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">Claude’un bağlayıcılar sayfasını açın ↗</a></li>
          <li>“Add” düğmesinden “Add custom connector” seçeneğini açıp adresi yapıştırın.</li>
          <li>Giriş yöntemi sorulursa “No sign-in” seçin ve ekleyin.</li>
          <li>Yeni sohbette “+” düğmesinden “Connectors” altında Lexlieu’yü açın.</li>
        </ol>
        <small>Ücretsiz Claude hesabına bir özel bağlayıcı eklenebilir. Ekip hesaplarında bunu yönetici ekler.</small>
      </details>
      <details>
        <summary>Claude Code</summary>
        <CopyRow label="Claude Code komutunu kopyala" text={'claude mcp add --transport http lexlieu ' + address} />
      </details>
      <details>
        <summary>ChatGPT</summary>
        <ol>
          <li><a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">ChatGPT’nin eklentiler sayfasını açın ↗</a></li>
          <li>Artı düğmesinden “Add custom MCP server” seçeneğini açıp adresi yapıştırın.</li>
          <li>Kimlik doğrulama için “No authentication” seçin.</li>
        </ol>
        <small>ChatGPT’nin yardım sayfasına göre yalnız Business, Enterprise ve Edu hesaplarında, web üzerinden kullanılabilir.</small>
      </details>
      <h3>3. Sorunuzu orada sorun</h3>
      <p>Örnek: “Lexlieu’den TBK 344’ü getir ve kira artış sınırını açıkla.”</p>
      <dl>
        <dt>Yapabildikleri</dt>
        <dd>13 temel kanunda madde getirir, konuya göre madde arar, madde atıflarının varlığını denetler.</dd>
        <dt>Erişemedikleri</dt>
        <dd>Dosyalarınız, müvekkilleriniz, belgeleriniz ve sohbetleriniz.</dd>
        <dt>Dikkat</dt>
        <dd>Lexlieu’nün kişisel bilgi maskelemesi ve atıf denetimi kendi uygulamanızdaki sohbete uygulanmaz. Oraya yazdıklarınız o uygulamanın koşullarına bağlıdır.</dd>
      </dl>
    </div>
  );
}
