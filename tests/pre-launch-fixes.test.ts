import { describe, expect, it } from 'vitest';
import { isStaleCode, mayReload } from '@/lib/app-crash';
import { readCalendarView } from '@/lib/dashboard/calendar-view';
import { suitable } from '@/lib/news/editorial';
import { undatedArchive } from '@/lib/news/publication';
import { canView, readText } from '@/components/dashboard/viewable';

describe('eski sürümden kalan sekme', () => {
  it('yalnız kod parçası hatasında yeniler', () => {
    expect(isStaleCode({ name: 'ChunkLoadError' })).toBe(true);
    expect(isStaleCode({ message: 'Failed to fetch dynamically imported module: /x.js' })).toBe(true);
    expect(isStaleCode({ message: 'x is not a function' })).toBe(false);
  });
  it('bir dakika içinde ikinci kez yenilemez', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    expect(mayReload(storage, 1_000_000)).toBe(true);
    expect(mayReload(storage, 1_030_000)).toBe(false);
    expect(mayReload(storage, 1_061_000)).toBe(true);
  });
  it('depolama kapalıysa döngüye girmez', () => {
    const blocked = () => { throw new Error('kapalı'); };
    expect(mayReload({ getItem: blocked, setItem: blocked }, 1)).toBe(false);
  });
});

describe('takvim adresi', () => {
  it('görünümü ve günü okur', () => {
    expect(readCalendarView('?gorunum=liste&gun=2027-01-15')).toEqual({ view: 'list', day: '2027-01-15' });
  });
  it.each(['?gorunum=yil', '?gun=2027-02-30', '?gun=2027-13-01', '?gun=bugun', ''])('geçersiz adresi yok sayar: %s', (search) => {
    expect(readCalendarView(search)).toEqual({ view: undefined, day: undefined });
  });
});

describe('haber kayıtları', () => {
  const item = (title: string) => ({ title, sourceName: 'TBMM', summary: '', link: 'https://www.tbmm.gov.tr/x' });
  it('taramadan bozuk okunan başlığı eler, düzgün başlığı bırakır', () => {
    expect(suitable(item('i’ ,ySayı: İ2.2.S.Q'))).toBe(false);
    expect(suitable(item('TBMM BAŞKANI KURTULMUŞ, KÜBA’YA YAPILAN MÜDAHALEYE İLİŞKİN MESAJ YAYIMLADI'))).toBe(true);
    expect(suitable(item('e-Duruşma ve e-İmza uygulamasında yeni dönem, 1.1.2027'))).toBe(true);
  });
  it('tarihsiz arşiv belgesini haber saymaz', () => {
    expect(undatedArchive({ link: 'https://www5.tbmm.gov.tr/tutanaklar/a.pdf' })).toBe(true);
    expect(undatedArchive({ link: 'https://www.tbmm.gov.tr/Haber/Detay?Id=1' })).toBe(false);
    expect(undatedArchive({ link: 'https://www.kvkk.gov.tr/Icerik/1/duyuru' })).toBe(false);
    expect(undatedArchive({ link: 'https://www.tbmm.gov.tr/a.pdf', dateVerified: true })).toBe(false);
  });
});

describe('metin belgesi', () => {
  it('tarayıcıda açılır; eski Windows kodlaması da doğru okunur', () => {
    expect(canView('text/plain; charset=utf-8')).toBe(true);
    expect(canView('application/zip')).toBe(false);
    expect(readText(new TextEncoder().encode('Müvekkil ğış').buffer as ArrayBuffer)).toBe('Müvekkil ğış');
    expect(readText(new Uint8Array([0xf0, 0xfd, 0xfe]).buffer)).toBe('ğış');
  });
});
