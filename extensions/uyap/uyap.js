// UYAP Avukat Portal sekmesinde çalışır. Kullanıcının kendi oturumunu kullanır; şifre, e-imza veya çerez okumaz.
// Yalnızca "Aktar" düğmesine basılınca, açık olan dosya için ve sırayla istek gönderir.

const { readList, pageTotal, nameAll, isPresent, extension } = globalThis.LexlieuEvrak;

/** Bir istek bitmeden yenisi başlamaz, arada bu kadar beklenir. UYAP'a yük bindirmemek içindir, düşürmeyin. */
const WAIT_MS = 4000;
const DAILY_LIMIT = 150;

let opened = null; // { dosyaId, pages: Map<sayfa no, evrak[]>, total }
let target = null;
let running = false;
let stopRequested = false;
let message = '';

class PortalError extends Error {}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let sentBefore = false;

/** Tüm UYAP istekleri buradan geçer: bekleme, günlük sınır ve oturum denetimi. */
async function request(path, init) {
  if (sentBefore) await wait(WAIT_MS);
  if (stopRequested) throw new PortalError('Aktarım durduruldu.');
  sentBefore = true;
  const day = new Date().toLocaleDateString('sv');
  const { usage } = await chrome.storage.local.get('usage');
  const count = usage?.day === day ? usage.count : 0;
  if (count >= DAILY_LIMIT) throw new PortalError(`Eklentinin günlük ${DAILY_LIMIT} istek sınırı doldu. Yarın devam edin veya evrakı elle indirin.`);
  await chrome.storage.local.set({ usage: { day, count: count + 1 } });

  const response = await fetch(path, { credentials: 'same-origin', ...init });
  const code = response.headers.get('uyapfc_rc');
  if (!response.ok || response.redirected || (code && code !== 'SUCCESS')) {
    throw new PortalError(`UYAP isteği kabul etmedi (${code ?? response.status}). Oturumunuzu kontrol edin, hemen yeniden denemeyin.`);
  }
  return response;
}

async function loadMissingPages(file) {
  for (let page = 1; page <= file.total; page += 1) {
    if (file.pages.has(page)) continue;
    message = `Evrak listesi okunuyor: sayfa ${page}/${file.total}`;
    render();
    const response = await request('/list_dosya_evraklar.ajx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dosyaId: file.dosyaId, pageNumber: page }),
    });
    const data = await response.json().catch(() => null);
    if (!data) throw new PortalError('Evrak listesi okunamadı. Oturumunuzu kontrol edin.');
    file.pages.set(page, readList(data));
  }
}

const listed = (file) => {
  const byId = new Map([...file.pages].sort(([a], [b]) => a - b).flatMap(([, items]) => items).map((item) => [item.id, item]));
  return nameAll([...byId.values()]);
};

/** Belgeyi indirir. UYAP'ta yüklü olmayan evrak için null döner. */
async function download(file, item) {
  const response = await request(`/download_document_brd.uyap?${new URLSearchParams({ evrakId: item.id, dosyaId: file.dosyaId })}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const type = extension(response.headers.get('content-disposition'), bytes);
  if (type === 'bin') {
    const text = new TextDecoder().decode(bytes.slice(0, 2000));
    if (/sistemine yüklenmemiş/i.test(text)) return null;
    throw new PortalError('UYAP belge yerine başka bir yanıt verdi. Oturumunuzu kontrol edin, hemen yeniden denemeyin.');
  }
  return { name: `${item.name}.${type}`, bytes };
}

async function toBase64(bytes) {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes]));
  });
  return url.slice(url.indexOf(',') + 1);
}

async function transfer() {
  const file = opened;
  const destination = target;
  const count = { done: 0, skipped: 0, failed: 0 };
  running = true;
  stopRequested = false;
  let ending = 'Aktarım bitti.';
  try {
    await loadMissingPages(file);
    const items = listed(file);
    for (const [index, item] of items.entries()) {
      if (isPresent(item, destination.fileNames)) {
        count.skipped += 1;
        continue;
      }
      message = `${index + 1}/${items.length}: ${item.name}`;
      render();
      const document = await download(file, item);
      if (!document) {
        count.failed += 1;
        continue;
      }
      const result = await chrome.runtime.sendMessage({
        type: 'file',
        caseId: destination.caseId,
        file: { name: document.name, base64: await toBase64(document.bytes) },
      });
      if (!result || result.state === 'stopped') throw new PortalError(result?.note ?? 'Lexlieu ile bağlantı koptu.');
      count[result.state] += 1;
      if (result.state !== 'failed') destination.fileNames.push(document.name);
    }
  } catch (cause) {
    ending = cause instanceof PortalError ? cause.message : 'Bağlantı koptu, aktarım durdu.';
  }
  running = false;
  message = `${ending} ${count.done} eklendi, ${count.skipped} zaten vardı, ${count.failed} eklenemedi.`;
  render();
}

// Panel, UYAP'ın stillerinden etkilenmemesi için gölge ağaçta durur.
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'closed' });
root.innerHTML = `
  <style>
    section { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 320px; padding: 16px; box-sizing: border-box;
      border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; color: #0f172a; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 8px 24px #0003; }
    h2 { margin: 0 0 8px; font-size: 15px; } p { margin: 0 0 10px; overflow-wrap: anywhere; }
    button { width: 100%; padding: 9px; border: 0; border-radius: 8px; background: #1d4ed8; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    button:disabled { background: #94a3b8; cursor: default; }
    button:focus-visible { outline: 3px solid #93c5fd; }
  </style>
  <section aria-label="Lexlieu evrak aktarımı">
    <h2>Lexlieu’ya aktar</h2>
    <p>Dava: <strong id="case"></strong></p>
    <p id="status" role="status"></p>
    <button id="action" type="button"></button>
  </section>`;
const element = (id) => root.getElementById(id);

function render() {
  if (!target && !running) {
    host.remove();
    return;
  }
  if (!host.isConnected) document.documentElement.append(host);
  if (target) element('case').textContent = target.title;
  const count = opened ? listed(opened).length : 0;
  const pages = opened && opened.total > opened.pages.size ? ` Liste ${opened.total} sayfa, kalanı aktarırken okunur.` : '';
  element('status').textContent =
    message || (opened ? `Açık dosyada ${count} evrak bulundu.${pages} Bu dosyanın yukarıdaki davaya ait olduğunu kontrol edin.` : 'Dosyayı açıp evrak listesini görüntüleyin.');
  const action = element('action');
  action.textContent = running ? (stopRequested ? 'Durduruluyor...' : 'Durdur') : 'Evrakı aktar';
  action.disabled = running ? stopRequested : !count;
}

element('action').addEventListener('click', (event) => {
  if (!event.isTrusted) return;
  if (running) {
    stopRequested = true;
    render();
  } else if (target && opened) {
    void transfer();
  }
});

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'lexlieu-uyap-list') return;
  const { dosyaId, page, data } = event.data;
  if (typeof dosyaId !== 'string' || running) return;
  if (opened?.dosyaId !== dosyaId) {
    opened = { dosyaId, pages: new Map(), total: 1 };
    message = '';
  }
  opened.pages.set(Number(page) || 1, readList(data));
  opened.total = Math.max(opened.total, pageTotal(data));
  void refreshTarget();
});

async function refreshTarget() {
  if (running) return;
  const next = await chrome.runtime.sendMessage({ type: 'target' }).catch(() => null);
  if (running) return;
  if (next?.caseId !== target?.caseId) message = '';
  target = next;
  render();
}

window.addEventListener('focus', () => void refreshTarget());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refreshTarget();
});
void refreshTarget();
