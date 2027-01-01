import { mailOpen, sendMails } from './mail.server';

/** Baro kaydı onayının haberi. Haber gidemese de işlem sürer; durum ekranda zaten durur. */
async function tell(to: string | null | undefined, subject: string, text: string, key: string) {
  if (!to?.trim() || !mailOpen()) return;
  const safe = text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  await sendMails([{ to: to.trim(), subject, text, html: `<p>${safe}</p>` }], { sender: 'Lexlieu', key }).catch(() => null);
}

/** Yöneticiye. Kod yazılmaz: yönetici onu avukattan duymak zorundadır. */
export const tellRequest = (owner: string, sentAt: string) =>
  tell(process.env.SITE_REPORT_TO, 'Onay bekleyen avukat sitesi', 'Yeni bir baro kaydı onayı bekliyor. Lexlieu’de Site onayları ekranından inceleyin.', `onay-istek-${owner}-${sentAt}`);

const RESULT = {
  approve: ['Baro kaydınız onaylandı', () => 'Baro kaydınız onaylandı. Sitenizi yayınlamak için Lexlieu’de Web sitem bölümünü açın, Önizleme adımında Yayınla’ya basın.'],
  reject: ['Siteniz onaylanmadı', (note: string) => `Gönderdiğiniz bilgiler onaylanmadı. Neden: ${note} Düzelttikten sonra Web sitem bölümünden yeniden onaya gönderebilirsiniz.`],
  block: ['Siteniz kapatıldı', (note: string) => `Siteniz yönetici tarafından kapatıldı. Neden: ${note}`],
} as const satisfies Record<string, readonly [string, (note: string) => string]>;
export const tellResult = (action: keyof typeof RESULT, owner: string, email: string | null | undefined, at: string, note = '') =>
  tell(email, RESULT[action][0], RESULT[action][1](/[.!?]$/.test(note) ? note : note + '.'), `onay-${action}-${owner}-${at}`);
