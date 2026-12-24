const LOGIN_ERRORS: Record<string, string> = {
  otp_expired: 'Bağlantının süresi dolmuş veya bağlantı daha önce kullanılmış. Yeni bir bağlantı isteyin.',
  exchange_failed:
    'Bağlantı, istendiği tarayıcıda açılmadığı için giriş tamamlanamadı. Bu tarayıcıdan şifrenizle girin veya yeni bir giriş bağlantısı isteyin.',
  access_denied: 'Giriş tamamlanmadı. Lütfen tekrar deneyin.',
  missing_code: 'Giriş bağlantısı eksik. Yeni bir bağlantı isteyin.',
  missing_email: 'Hesap e-posta doğrulaması yapılamadı.',
  invite_required: 'Bu hesap için aktif davet bulunamadı. Lütfen yöneticinizden davet bağlantısı isteyin.',
  role_mismatch: 'Bu hesap seçtiğiniz giriş türü ile eşleşmiyor. Lütfen doğru giriş türünü seçin.',
};

/** Adres çubuğundaki metin ekrana basılmaz; yalnız bilinen kodların Türkçe karşılığı gösterilir. */
export function loginErrorMessage(error?: string, code?: string): string | null {
  if (!error && !code) return null;
  const known = [code, error].find((key) => key && Object.hasOwn(LOGIN_ERRORS, key));
  return known ? LOGIN_ERRORS[known] : 'Giriş doğrulaması başarısız oldu. Lütfen tekrar deneyin.';
}

export function passwordErrorMessage(code?: string): string {
  if (code === 'same_password') return 'Yeni şifre eskisiyle aynı olamaz.';
  if (code === 'weak_password') return 'Şifre çok zayıf. Daha uzun, harf ve rakam içeren bir şifre seçin.';
  if (code === 'over_request_rate_limit') return 'Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyin.';
  if (code === 'session_not_found' || code === 'session_expired')
    return 'Bağlantının süresi doldu. Yeni şifre bağlantısı isteyin.';
  return 'Şifre güncellenemedi. Lütfen tekrar deneyin.';
}

/** E-postadaki şifre bağlantısı oturumu adresin # bölümünde taşır; PKCE kullanan tarayıcı istemcisi bunu kendisi okumaz. */
export function recoverySession(hash: string): { access_token: string; refresh_token: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  return params.get('type') === 'recovery' && access_token && refresh_token ? { access_token, refresh_token } : null;
}
