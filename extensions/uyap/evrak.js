// Evrak listesini ve belge yanıtını okuyan, tarayıcıdan bağımsız işlevler.
(() => {
  const first = (row, keys) => keys.map((key) => row[key]).find((value) => value !== undefined && value !== null && value !== '');

  function isoDate(value) {
    const local = /^(\d{2})[./](\d{2})[./](\d{4})/.exec(String(value ?? ''));
    if (local) return `${local[3]}-${local[2]}-${local[1]}`;
    return /^\d{4}-\d{2}-\d{2}/.exec(String(value ?? ''))?.[0] ?? '';
  }

  const clean = (text) => text.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim();

  /** Yanıttaki evrakı ekleriyle birlikte düz listeye çevirir. "Son 20 evrak" aynı evrakın kopyasıdır. */
  function readList(data) {
    const found = new Map();
    function walk(node, parent) {
      if (Array.isArray(node)) return node.forEach((item) => walk(item, parent));
      if (!node || typeof node !== 'object') return;
      const id = first(node, ['evrakId', 'evrakID']);
      let current = parent;
      if (typeof id === 'string') {
        const type = first(node, ['tur', 'evrakTuru', 'evrakTurAdi', 'evrakTuruAciklama']);
        const date = isoDate(first(node, ['onaylandigiTarih', 'evrakTarihi', 'tarih', 'tarihSTR'])) || parent?.date || '';
        const number = first(node, ['birimEvrakNo', 'evrakSayisi']) ?? '';
        const name = clean([date, type ?? (parent ? 'Ek Evrak' : 'Evrak'), number].filter(Boolean).join(' ')).slice(0, 150);
        current = { id, date, name };
        if (!found.has(id)) found.set(id, current);
      }
      Object.values(node).forEach((value) => walk(value, current));
    }
    walk(data?.tumEvraklar ?? data?.son20Evrak ?? data, null);
    return [...found.values()];
  }

  const pageTotal = (data) => (Number.isInteger(Number(data?.pageTotal)) && Number(data.pageTotal) > 0 ? Number(data.pageTotal) : 1);

  /** Aynı adı taşıyan evraka sıra numarası verir. Bunlar addan ayırt edilemediği için baştan atlanmaz. */
  function nameAll(items) {
    const total = new Map();
    for (const item of items) total.set(item.name, (total.get(item.name) ?? 0) + 1);
    const used = new Map();
    return items.map((item) => {
      const order = (used.get(item.name) ?? 0) + 1;
      used.set(item.name, order);
      return { ...item, name: order > 1 ? `${item.name} (${order})` : item.name, unique: total.get(item.name) === 1 };
    });
  }

  /** Adlar sayfaların okunma sırasına göre verilir; sonradan okunan sayfa önceki adları değiştirmez. Liste sayfa sırasındadır. */
  function listPages(pages) {
    const pageOf = new Map();
    const items = [];
    for (const [page, rows] of pages) {
      for (const row of rows) {
        if (pageOf.has(row.id)) continue;
        pageOf.set(row.id, page);
        items.push(row);
      }
    }
    return nameAll(items).sort((a, b) => pageOf.get(a.id) - pageOf.get(b.id));
  }

  /** Davada bu adla belge varsa yeniden indirmeye gerek yoktur. */
  const isPresent = (item, fileNames) => item.unique && fileNames.some((name) => name.replace(/\.[^.]*$/, '') === item.name);

  function extension(disposition, bytes) {
    const named = /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i.exec(disposition ?? '')?.[1]?.trim();
    const fromName = /\.([a-z0-9]{2,5})$/i.exec(named ?? '')?.[1]?.toLowerCase();
    if (fromName) return fromName;
    const head = String.fromCharCode(...bytes.slice(0, 4));
    if (head === '%PDF') return 'pdf';
    if (head.startsWith('PK')) return 'udf';
    if (head.startsWith('\xff\xd8')) return 'jpg';
    if (head === '\x89PNG') return 'png';
    if (head.startsWith('II*') || head.startsWith('MM')) return 'tif';
    return 'bin';
  }

  const DAILY_LIMIT = 60;
  const FILE_BREAK_MS = 10 * 60_000;

  /** İsteğin neden gönderilemeyeceğini söyler; engel yoksa boş döner. */
  function refusal(usage, dosyaId, now) {
    if (usage.locked) return 'UYAP bugün bir isteği kabul etmediği için eklenti yarına kadar çalışmaz. Evrakı elle indirebilirsiniz.';
    if (usage.count >= DAILY_LIMIT) return `Eklentinin günlük ${DAILY_LIMIT} istek sınırı doldu. Yarın devam edin veya evrakı elle indirin.`;
    const left = usage.last + FILE_BREAK_MS - now;
    if (usage.dosyaId && usage.dosyaId !== dosyaId && left > 0) return `Başka bir dosyaya geçmeden önce ${Math.ceil(left / 60_000)} dakika bekleyin.`;
    return '';
  }

  /** Oturumun kapanması bir ret değildir, günlük kilit koymaz. */
  const isSignedOut = (status, redirected, code) => redirected || status === 401 || ['PRTL_GNL_10000-2', 'PRTL_GNL_10002'].includes(code);

  globalThis.LexlieuEvrak = { readList, pageTotal, nameAll, listPages, isPresent, extension, refusal, isSignedOut };
})();
