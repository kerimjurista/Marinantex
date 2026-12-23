# Lexlieu: kod yazan yapay zekâ araçları için yayın kuralı

Codex, Claude ve diğer araçlar bu dosyaya uyar. Klasörde `CLAUDE.md` varsa o da geçerlidir.

## Tek kaynak `main` dalıdır

Canlı site (https://lexlieu.vercel.app) yalnız GitHub'daki `main` dalından yayınlanır. `main` güncellenince Vercel kendiliğinden yayınlar.

- Klasörden doğrudan yayın yapma: `vercel --prod`, `vercel deploy --prod` ve benzerlerini kullanma. O yayın, `main`'de olup klasörde olmayan işleri canlıdan siler.
- İşe başlamadan önce `git fetch origin` çalıştır ve `origin/main`'i kendi dalına al.
- İş bitince dalını gönder, `main`'e birleştirme isteği (pull request) aç. `main`'e birleştirmek canlıya çıkmak demektir; kullanıcı açıkça onaylamadan yapma.
- `main`'e `--force` ile gönderme.
- Çakışmada iki tarafın işini de koru. Emin değilsen dur ve kullanıcıya sor.
- Kaynağını bilmediğin yerel değişiklikleri commit etme, silme veya geri alma.
