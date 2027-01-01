import { describe, expect, it } from 'vitest';
import { checkDraft, checkText } from '@/lib/site/ad-check';
import { draftContent, draftProblems, plainName, profileChanges, profileDraft, readDraft, siteDraftSchema, type ProfileSource, liveCopy, unpublished } from '@/lib/site/draft';
import { SAMPLE_LAWYER, SAMPLE_OFFICE } from '@/lib/site/samples';
import { DEFAULT_PERSONALIZATION } from '@/lib/personalization/settings';

const card = { ...DEFAULT_PERSONALIZATION.card, bar: 'İzmir Barosu', registry: '1234', phone: '0232 555 00 00', address: 'Konak' };
const source: ProfileSource = { name: 'Av. Çağrı Işık', email: 'c@x.tr', title: 'Arb. Av.', about: 'İzmir’de çalışıyorum.', card, office: 'Işık Hukuk', hasPhoto: true };
const full = siteDraftSchema.parse({ ...profileDraft(source) });

describe('profilden taslak', () => {
  it('bilgileri doldurur, unvanı iki kez yazmaz, arabulucu unvanını almaz', () => {
    expect(full).toMatchObject({ name: 'Çağrı Işık', title: 'Avukat', bar: 'İzmir Barosu', email: 'c@x.tr', photo: 'profil', kind: 'avukat', office: 'Işık Hukuk' });
    expect(draftProblems(full)).toEqual([]);
  });
  it('yalnız gerçek unvanı ayıklar', () => {
    expect(plainName('Prof. Dr. Av. Ada Er')).toBe('Ada Er');
    expect(plainName('Avukat Ada Er')).toBe('Ada Er');
    for (const name of ['Avni Er', 'Drahşan Kaya', 'Arber Can']) expect(plainName(name)).toBe(name);
  });
  it('profil boşken de açılır', () => {
    const empty = profileDraft({ ...source, name: '', email: null, title: '', about: '', card: DEFAULT_PERSONALIZATION.card, office: '', hasPhoto: false });
    expect(draftContent(empty).name).toBe('Adınız Soyadınız');
    expect(draftProblems(empty).map(({ field }) => field)).toEqual(['name', 'bar', 'registry', 'phone']);
  });
  it('profilde sonradan değişeni gösterir, boş olanla dolu bilgiyi silmez', () => {
    expect(profileChanges(full, source)).toEqual({});
    expect(profileChanges(full, { ...source, card: { ...card, phone: '0232 555 11 11', bar: '' } })).toEqual({ phone: '0232 555 11 11' });
  });
});

describe('taslaktan site', () => {
  it('gizlenen bilgi siteye hiç geçmez', () => {
    const content = draftContent({ ...full, hidden: ['phone', 'address', 'photo', 'about'] }, '/api/profile/avatar?v=1');
    expect(JSON.stringify(content)).not.toMatch(/0232|Konak|avatar|çalışıyorum/);
    expect(content.email).toBe('c@x.tr');
  });
  it('uzun tanıtım yazısı kesilmez, satır sonları paragraf olur', () => {
    const long = 'a'.repeat(5000);
    expect(draftContent({ ...full, about: `${long}\n\n ikinci \nüçüncü` }).about).toEqual([long, 'ikinci', 'üçüncü']);
  });
  it('büro sitesinde büronun adı ve sorumlu avukat görünür', () => {
    const content = draftContent({ ...full, kind: 'buro' });
    expect(content.name).toBe('Işık Hukuk');
    expect(content.team[0].name).toBe('Av. Çağrı Işık');
  });
  it('adı boş alan siteye geçmez', () => {
    expect(draftContent({ ...full, areas: [{ name: ' ', text: 'x' }, { name: 'İş hukuku', text: '' }] }).areas).toHaveLength(1);
  });
  it('bozuk bir alan öteki bilgileri götürmez, kaldırılmış tasarım siteyi düşürmez', () => {
    const read = readDraft({ ...full, photo: 'https://a.com/x.jpg', design: 'yok', palette: 9 })!;
    expect(read).toMatchObject({ name: 'Çağrı Işık', photo: null, design: 'cinar', palette: 0 });
    expect(readDraft(null)).toBeNull();
  });
  it('ulaşma yolu kalmayınca ve yanlış yazılınca uyarır', () => {
    expect(draftProblems({ ...full, hidden: ['phone', 'email', 'address'] }).map(({ field }) => field)).toEqual(['phone']);
    expect(draftProblems({ ...full, start: '20a2', phone: '12', email: 'a@b', kep: 'x' }).map(({ field }) => field)).toEqual(['start', 'phone', 'email', 'kep']);
    expect(draftProblems({ ...full, start: '2030' }, new Date('2026-12-31')).map(({ field }) => field)).toEqual(['start']);
  });
});

describe('yayınlanmamış değişiklik', () => {
  const live = (site: object, fromProfile = false) => liveCopy({ ...full, ...site, fromProfile })!;
  it('yalnız ziyaretçinin göreceği fark sayılır', () => {
    expect(unpublished(full, live({}))).toBe(false);
    expect(unpublished({ ...full, phone: full.phone + ' ' }, live({}))).toBe(false);
    for (const patch of [{ phone: '0312 999 99 99' }, { palette: 1 }, { hidden: ['phone' as const] }, { newsletter: true }]) expect(unpublished({ ...full, ...patch }, live({}))).toBe(true);
  });
  it('profil fotoğrafının yayındaki kopyası değişiklik sayılmaz, başka fotoğraf sayılır', () => {
    const copy = '11111111-1111-4111-8111-111111111111';
    expect(unpublished({ ...full, photo: 'profil' }, live({ photo: copy }, true))).toBe(false);
    expect(unpublished({ ...full, photo: 'profil' }, live({ photo: copy }))).toBe(true);
    expect(unpublished({ ...full, photo: copy }, live({ photo: copy }, true))).toBe(false);
    expect(unpublished({ ...full, photo: copy, hidden: ['photo'] }, live({ photo: null, hidden: ['photo'] }))).toBe(false);
  });
});

describe('reklam yasağı kontrolü', () => {
  it.each([
    ['Boşanma davalarında uzmanım.', 'Uzmanlık iddiası'],
    ['UZMAN KADROMUZLA hizmet veriyoruz.', 'Uzmanlık iddiası'],
    ['Ankara boşanma avukatı', 'Uzmanlık iddiası'],
    ['Şehrin en iyi hukuk bürosuyuz.', 'Övgü veya karşılaştırma'],
    ['Deneyimli ve güçlü avukat kadrosu', 'Övgü veya karşılaştırma'],
    ['Davanızı kazandırıyoruz.', 'Sonuç vaadi'],
    ['Başarı oranımız yüksektir.', 'Sonuç vaadi'],
    ['Hemen arayın.', 'İş çağrısı'],
    ['İlk görüşme ücretsizdir.', 'İş çağrısı'],
    ['7/24 hizmet', 'İş çağrısı'],
    ['Ücretsiz ön görüşme', 'İş çağrısı'],
    ['Referanslarımız', 'Müvekkil bilgisi veya referans'],
    ['Müvekkillerimiz arasında bankalar vardır.', 'Müvekkil bilgisi veya referans'],
    ['1.000+ dava', 'Ödül veya dava sayısı'],
    ['20 yıllık tecrübemizle hizmetinizdeyiz', 'Övgü veya karşılaştırma'],
    ['Müvekkillerimize hızlı ve etkin çözüm sunuyoruz', 'Övgü veya karşılaştırma'],
    ['Haklarınızı en etkin şekilde savunuyoruz', 'Övgü veya karşılaştırma'],
    ['Kazanılan dava sayımız 500', 'Sonuç vaadi'],
    ['WhatsApp hattımızdan yazın', 'İş çağrısı'],
    ['Pek çok şirkete danışmanlık verdik', 'Müvekkil bilgisi veya referans'],
    ["Google'da ilk sırada", 'Arama sıralaması iddiası'],
    ['Yüzlerce dosya takip ettik.', 'Ödül veya dava sayısı'],
  ])('%s', (text, kind) => expect(checkText(text).map((item) => item.kind)).toContain(kind));

  it.each([
    'Uzman görüşü alınan dosyalarda bilirkişi raporuna itiraz edilir.', 'Banka garanti mektubunun nakde çevrilmesi', 'Kira indirimi ve ceza indirimi talepleri',
    'Kazanılmış hak ve kazanç kaybı', 'Müvekkilime her aşamada yazılı bilgi veririm.', 'En geç bir ay içinde dava açılır.', 'İş davaları ve işçi alacakları',
    'Deneyim süresi içinde fesih', 'Şirketlere danışmanlık veriyorum.', 'Davayı kazanan taraf yargılama giderini alır.', '10 yıllık kira sözleşmesi', 'Google kullanıcı verisini sakladı.', 'Uyuşmazlığın çözümü için başvuru süresi', 'Haciz sırası ilk sıradadır', 'Avukatlık mesleğine 2012 yılında başladım.', 'Liderlik eden sendika', 'Randevu tarihi ve saati', 'Ücret alacağı', 'Emsal karar', 'Ödül avcılığı değil',
  ])('sıradan hukuk dilini işaretlemez: %s', (text) => expect(checkText(text)).toEqual([]));

  it('örnek siteler temizdir, gizlenen metne bakılmaz, aynı söz bir kez yazılır', () => {
    for (const sample of [SAMPLE_LAWYER, SAMPLE_OFFICE]) for (const text of [...sample.about, ...sample.areas.flatMap(({ name, text }) => [name, text])]) expect(checkText(text)).toEqual([]);
    expect(checkDraft({ ...full, about: 'Uzman ekip. uzman ekip.' })).toHaveLength(1);
    expect(checkDraft({ ...full, about: 'Uzmanım.', hidden: ['about'] })).toEqual([]);
  });
  it('sözü yazıldığı gibi gösterir', () => expect(checkText('İSTANBUL’UN EN İYİ BÜROSU')[0].found).toBe('EN İYİ'));
});
