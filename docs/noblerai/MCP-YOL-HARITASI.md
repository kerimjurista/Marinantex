# Noblerai bağlayıcısı (MCP) — yol haritası

Hazırlanma: 1 Ocak 2027. Amaç: üye isterse Noblerai'nin hazır yapay zekâsını, isterse kendi yapay zekâ
uygulamasını (Claude vb.) kullansın. Seçim isteğe bağlıdır ve Noblerai'nin açılış ekranında yapılır.

## Nasıl yapılır

Kullanıcı Lexlieu'nün bağlayıcı adresini kendi yapay zekâ uygulamasına ekler. Sohbet o uygulamada, kullanıcının
kendi aboneliğiyle sürer; uygulama gerektiğinde Lexlieu'den kanun maddesi ister.

- Tek adres: `/api/mcp`, "Streamable HTTP", oturumsuz, düz JSON yanıt.
- İki sürüm ailesi birden desteklenir: 2026-07-28 (el sıkışmasız) ve 2025-11-25 / 2025-06-18 (`initialize`).
- Her aracın başlığı ve salt okunur işareti vardır; ad 64 karakteri geçmez.
- Claude'da adres Özelleştir → Bağlayıcılar ekranından eklenir. Ücretsiz planda bir özel bağlayıcı hakkı vardır.
- ChatGPT'de resmî yardım sayfası yalnız Business, Enterprise ve Edu planlarını sayar.

## Nasıl yapılmaz

- Kullanıcının Claude hesabıyla Lexlieu'ye girmesi veya aboneliğinin Lexlieu üzerinden kullanılması: Anthropic
  üçüncü taraf uygulamalarda buna izin vermiyor. Bu yüzden cevaplar Noblerai ekranında değil, kullanıcının kendi
  uygulamasında görünür.
- Kullanıcının belirtecini başka hizmete aktarmak; adres satırında belirteç almak.
- Oturum numarasını kimlik yerine saymak.
- Araç açıklamasında yapay zekâya davranış emri vermek veya reklam yapmak.
- Kimlik doğrulaması olmadan dosya, müvekkil veya sohbet bilgisi açmak.

## Adımlar

| Aşama | İçerik | Durum |
|---|---|---|
| 1 | Hesap gerektirmeyen, salt okunur bağlayıcı: madde getir, maddelerde ara, atıf denetle. Açılışta seçim ekranı. | Kod bu dalda; yayın onay bekliyor |
| 2 | Yayından sonra gerçek Claude hesabıyla deneme | Yayından sonra |
| 3 | Kapsamı 13 kanundan sitedeki bütün kanunlara genişletme | Başlanmadı |
| 4 | Lexlieu hesabıyla bağlanma (OAuth 2.1, PKCE, kaynak bildirimi). Yeni tablo ve ayar gerekir. | Ayrı onay |
| 5 | Dosya ve belge araçları: önce yalnız okuma, maskeli, kullanıcının seçtiği dosyayla sınırlı | 4'ten sonra, ayrı onay |
| 6 | Claude bağlayıcı dizinine başvuru | İsteğe bağlı |

## 1. aşamada bilerek yapılmayanlar

- Hesap, dosya, müvekkil, belge veya sohbet verisine erişim yoktur; hiçbir kayıt yazılmaz.
- Soru metni kaydedilmez. Atıf denetimi metnin tamamını değil, yalnız atıf listesini alır.
- Lexlieu'nün maskelemesi ve atıf denetimi kullanıcının kendi uygulamasındaki sohbete uygulanmaz; ekranda yazar.

## Kaynaklar

- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md
- https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md
- https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
- https://modelcontextprotocol.io/specification/latest/basic/security_best_practices
- https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp
- https://claude.com/docs/connectors/building/review-criteria.md
- https://code.claude.com/docs/en/legal-and-compliance
- https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta
