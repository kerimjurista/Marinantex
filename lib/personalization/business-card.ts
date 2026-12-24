import type { BusinessCard, Personalization } from './settings';

export type CardData = Omit<BusinessCard, 'style'> & { name: string };

/**
 * TBB Reklam Yasağı Yönetmeliği m. 6 kartvizitte avukatlık ve hukuk alanındaki akademik unvana
 * izin verir. Arabuluculuk bunlardan değildir, bu yüzden karta geçmez.
 */
export function cardName(title: Personalization['title'], name: string): string {
  const allowed = title === 'Arb. Av.' ? 'Av.' : title;
  return allowed ? `${allowed} ${name}` : name;
}

export function cardData(title: Personalization['title'], name: string, accountEmail: string | null, card: BusinessCard): CardData {
  const { phone, email, kep, web, bar, registry, address } = card;
  return { name: cardName(title, name), phone, email: email || accountEmail || '', kep, web, bar, registry, address };
}

export const barLine = ({ bar, registry }: Pick<CardData, 'bar' | 'registry'>) =>
  [bar, registry && `Sicil No: ${registry}`].filter(Boolean).join(' · ');

/** Yalnızca web adresi açılır; başka bir protokol bağlantıya dönüşmez. */
export function webLink(web: string): string | null {
  if (!web) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(web) ? web : 'https://' + web);
    return url.hostname.includes('.') && !url.username ? url.href : null;
  } catch {
    return null;
  }
}

const escapeCard = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/**
 * Telefonların rehbere ekleyebildiği vCard 3.0 metni. `short` karekod içindir: adres ve sicil
 * bilgisi çıkınca kare seyrekleşir, küçük ekrandan da kolay okunur.
 */
export function vcard(data: CardData, plainName: string, short = false): string {
  const parts = plainName.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : '';
  const web = webLink(data.web);
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeCard(last)};${escapeCard(parts.join(' '))};;;`,
    `FN:${escapeCard(data.name)}`,
    data.phone && `TEL;TYPE=WORK,VOICE:${data.phone.replace(/[^\d+]/g, '')}`,
    data.email && `EMAIL;TYPE=WORK:${escapeCard(data.email)}`,
    web && `URL:${web}`,
    !short && data.address && `ADR;TYPE=WORK:;;${escapeCard(data.address)};;;;`,
    !short && barLine(data) && `NOTE:${escapeCard(barLine(data))}`,
    'END:VCARD',
  ].filter(Boolean).join('\r\n') + '\r\n';
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[sign]!);

const signatureRows = (data: CardData) =>
  [barLine(data), data.phone, data.email, data.kep && `KEP: ${data.kep}`, data.web, data.address].filter(Boolean) as string[];

export const signatureText = (data: CardData) => [data.name, ...signatureRows(data)].join('\n');

/** E-posta programları dış stil okumadığı için biçim satır içinde durur. */
export function signatureHtml(data: CardData, line: string): string {
  const rows = signatureRows(data).map((row) => {
    const link = row === data.web ? webLink(row) : row === data.email ? 'mailto:' + row : null;
    const text = escapeHtml(row);
    return `<div>${link ? `<a href="${escapeHtml(link)}" style="color:#334155;text-decoration:none">${text}</a>` : text}</div>`;
  });
  return `<table cellpadding="0" cellspacing="0" role="presentation"><tr><td style="border-left:3px solid ${line};padding:2px 0 2px 14px;font:13px/1.55 Arial,sans-serif;color:#334155"><div style="font:bold 17px/1.4 Georgia,serif;color:#0f172a">${escapeHtml(data.name)}</div>${rows.join('')}</td></tr></table>`;
}
