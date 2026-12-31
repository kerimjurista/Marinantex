/** "Beni hatırla" kapatıldığında bu cihazda duran işaret; açıkken çerez hiç yoktur. */
export const SHORT_SESSION = 'lexlieu-oturum';
/** Yanıtta silinen çerez boş değerle görünmeye devam eder; bu yüzden varlığına değil değerine bakılır. */
export const isShortSession = (value: string | undefined) => value === '1';
const YEAR = 60 * 60 * 24 * 365;
export const shortSessionCookie = { path: '/', sameSite: 'lax', maxAge: YEAR } as const;

/**
 * İşaret varsa oturum çerezleri süresiz yazılır; tarayıcı kapanınca silinirler.
 * Silme istekleri ve e-posta bağlantısının tek kullanımlık doğrulama kaydı olduğu gibi kalır.
 */
export function sessionOptions<T extends { maxAge?: number; expires?: Date }>(short: boolean, name: string, options: T): T {
  if (!short || options.maxAge === 0 || name.includes('-code-verifier')) return options;
  const rest = { ...options };
  delete rest.maxAge;
  delete rest.expires;
  return rest;
}

/** Google ve e-posta bağlantısı tarayıcıdan başlar; tercih gitmeden önce yazılır. */
export function rememberInBrowser(remember: boolean) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${SHORT_SESSION}=${remember ? '' : '1'}; Path=/; SameSite=Lax; Max-Age=${remember ? 0 : YEAR}${secure}`;
}
