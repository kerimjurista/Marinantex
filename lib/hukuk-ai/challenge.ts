// Noblerai sorularında güvenlik kutusu 2 Ocak 2027'de kapatıldı. Giriş ve kayıt her zaman kutuyu kullanır.
// Yeniden açmak için TURNSTILE_ENABLED=true yeterlidir; soru ve dakika sınırları kutudan bağımsız çalışır.
export const requiresAIChallenge = () => process.env.TURNSTILE_ENABLED === 'true';
