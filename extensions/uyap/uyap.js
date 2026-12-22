// UYAP Avukat Portal sekmesinde çalışır. Kullanıcının kendi oturumunu kullanır; şifre, e-imza veya çerez okumaz.
// Yalnızca kullanıcı düğmeye basınca, açık olan dosyada seçtiği evrak için ve sırayla istek gönderir.

const { readList, pageTotal, nameAll, isPresent, extension, refusal, isSignedOut } = globalThis.LexlieuEvrak;

/** UYAP'a yük bindirmemek içindir, gevşetmeyin. Sayılar bizim seçimimizdir, UYAP'ın yayımladığı bir sınır yoktur. */
const WAIT_MS = 4000;
const SELECTION_LIMIT = 20;

let opened = null; // { dosyaId, pages: Map<sayfa no, evrak[]>, total }
let target = null;
let running = false;
let stopRequested = false;
let message = '';
const selected = new Set();
/** İşlem sürerken portalda açılan listeler; işlem bitince uygulanır. */
const queued = [];

class PortalError extends Error {}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const today = () => new Date().toLocaleDateString('sv');

async function readUsage() {
  const { usage } = await chrome.storage.local.get('usage');
  return usage?.day === today() ? usage : { day: today(), count: 0, locked: false, last: usage?.last ?? 0, dosyaId: usage?.dosyaId };
}

async function lockToday() {
  await chrome.storage.local.set({ usage: { ...(await readUsage()), locked: true } });
}

/** Tüm UYAP istekleri buradan geçer: günlük sınır, kilit, dosya molası, bekleme ve yanıt denetimi. */
async function request(file, path, init) {
  const before = await readUsage();
  const reason = refusal(before, file.dosyaId, Date.now());
  if (reason) throw new PortalError(reason);
  await wait(Math.max(0, before.last + WAIT_MS - Date.now()));
  if (stopRequested) throw new PortalError('Aktarım durduruldu.');
  const usage = { ...before, count: before.count + 1, dosyaId: file.dosyaId };
  await chrome.storage.local.set({ usage: { ...usage, last: Date.now() } });

  let response;
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init });
  } finally {
    await chrome.storage.local.set({ usage: { ...usage, last: Date.now() } });
  }
  const code = response.headers.get('uyapfc_rc');
  if (isSignedOut(response.status, response.redirected, code)) throw new PortalError('UYAP oturumunuz kapanmış. Yeniden giriş yapıp dosyayı tekrar açın.');
  if (!response.ok || (code && code !== 'SUCCESS')) await refuse(code ?? response.status);
  return response;
}

async function refuse(detail) {
  await lockToday();
  throw new PortalError(`UYAP isteği kabul etmedi (${detail}). Eklenti bugün yeniden çalışmayacak, evrakı elle indirebilirsiniz.`);
}

async function loadMissingPages(file) {
  for (let page = 1; page <= file.total; page += 1) {
    if (file.pages.has(page)) continue;
    message = `Evrak listesi okunuyor: sayfa ${page}/${file.total}`;
    render();
    const response = await request(file, '/list_dosya_evraklar.ajx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dosyaId: file.dosyaId, pageNumber: page }),
    });
    const data = await response.json().catch(() => null);
    if (!data) await refuse('evrak listesi okunamadı');
    file.pages.set(page, readList(data));
  }
}

const listed = (file) => {
  const byId = new Map([...file.pages].sort(([a], [b]) => a - b).flatMap(([, items]) => items).map((item) => [item.id, item]));
  return nameAll([...byId.values()]);
};

/** Belgeyi indirir. UYAP'ta yüklü olmayan evrak için null döner. */
async function download(file, item) {
  const response = await request(file, `/download_document_brd.uyap?${new URLSearchParams({ evrakId: item.id, dosyaId: file.dosyaId })}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const type = extension(response.headers.get('content-disposition'), bytes);
  if (type === 'bin') {
    const text = new TextDecoder().decode(bytes.slice(0, 2000));
    if (/sistemine yüklenmemiş/i.test(text)) return null;
    await refuse('belge yerine başka bir yanıt geldi');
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

/** Aynı anda tek işlem çalışır; kilit, açık olan diğer UYAP sekmelerini de kapsar. */
async function run(work) {
  running = true;
  stopRequested = false;
  render();
  try {
    message = await navigator.locks.request('lexlieu-uyap', { ifAvailable: true }, (lock) => {
      if (!lock) throw new PortalError('Başka bir UYAP sekmesinde aktarım sürüyor.');
      return work();
    });
  } catch (cause) {
    message = cause instanceof PortalError ? cause.message : 'Bağlantı koptu, işlem durdu.';
  }
  running = false;
  const result = message;
  queued.splice(0).forEach(applyList);
  message = result;
  render();
}

async function transfer() {
  const file = opened;
  const destination = target;
  const items = listed(file).filter((item) => selected.has(item.id));
  const count = { done: 0, skipped: 0, failed: 0 };
  const summary = () => `${count.done} eklendi, ${count.skipped} zaten vardı, ${count.failed} eklenemedi.`;
  try {
    for (const [index, item] of items.entries()) {
      message = `${index + 1}/${items.length}: ${item.name}`;
      render();
      const document = await download(file, item);
      selected.delete(item.id);
      if (!document) {
        count.failed += 1;
        continue;
      }
      const result = await chrome.runtime.sendMessage({
        type: 'file',
        targetId: destination.id,
        file: { name: document.name, base64: await toBase64(document.bytes) },
      });
      if (!result || result.state === 'stopped') throw new PortalError(result?.note ?? 'Lexlieu ile bağlantı koptu.');
      count[result.state] += 1;
      if (result.state !== 'failed') destination.fileNames.push(document.name);
    }
  } catch (cause) {
    throw new PortalError(`${cause instanceof PortalError ? cause.message : 'Bağlantı koptu, aktarım durdu.'} ${summary()}`);
  }
  return `Aktarım bitti. ${summary()}`;
}

// Panel, UYAP'ın stillerinden etkilenmemesi için gölge ağaçta durur.
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'closed' });
root.innerHTML = `
  <style>
    section { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 340px; padding: 16px; box-sizing: border-box;
      border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; color: #0f172a; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 8px 24px #0003; }
    h2 { margin: 0 0 8px; font-size: 15px; } p { margin: 0 0 10px; overflow-wrap: anywhere; }
    ul { max-height: 220px; margin: 0 0 10px; padding: 0; overflow-y: auto; list-style: none; border: 1px solid #e2e8f0; border-radius: 8px; }
    li + li { border-top: 1px solid #e2e8f0; } label { display: flex; gap: 8px; padding: 7px 9px; overflow-wrap: anywhere; } ul:empty { display: none; }
    #pages { margin-bottom: 8px; background: #e2e8f0; color: #0f172a; } [hidden] { display: none; }
    button { width: 100%; padding: 9px; border: 0; border-radius: 8px; background: #1d4ed8; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
    button:disabled { background: #94a3b8; cursor: default; }
    button:focus-visible { outline: 3px solid #93c5fd; }
  </style>
  <section aria-label="Lexlieu evrak aktarımı">
    <h2>Lexlieu’ya aktar</h2>
    <p>Dava: <strong id="case"></strong></p>
    <p id="status" role="status"></p>
    <ul id="list" aria-label="Aktarılacak evrak"></ul>
    <button id="pages" type="button"></button>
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
  const items = opened ? listed(opened) : [];
  const missing = opened ? opened.total - opened.pages.size : 0;
  element('status').textContent =
    message || (opened ? 'Bu dosyanın yukarıdaki davaya ait olduğunu kontrol edin ve gereken evrakı seçin.' : 'Dosyayı açıp evrak listesini görüntüleyin.');
  renderList(items);
  element('pages').hidden = running || missing < 1;
  element('pages').textContent = `Listenin kalan ${missing} sayfasını getir`;
  const action = element('action');
  if (running) action.textContent = stopRequested ? 'Durduruluyor...' : 'Durdur';
  else action.textContent = selected.size ? `Seçilen ${selected.size} evrakı aktar` : 'Evrak seçin';
  action.disabled = running ? stopRequested : !selected.size;
}

let drawn = '';
function renderList(items) {
  const rows = items.map((item) => ({ ...item, present: isPresent(item, target?.fileNames ?? []) }));
  const full = selected.size >= SELECTION_LIMIT;
  // Değişmeyen liste yeniden çizilmez; kaydırma yeri ve klavye odağı korunur.
  const state = JSON.stringify(rows.map((row) => [row.id, row.name, row.present]));
  if (state !== drawn) {
    drawn = state;
    element('list').replaceChildren(
      ...rows.map((row) => {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = row.id;
        box.addEventListener('change', () => {
          if (box.checked) selected.add(row.id);
          else selected.delete(row.id);
          message = selected.size >= SELECTION_LIMIT ? `Bir seferde en çok ${SELECTION_LIMIT} evrak seçilebilir.` : '';
          render();
        });
        const label = document.createElement('label');
        label.append(box, row.present ? `${row.name} (davada var)` : row.name);
        const line = document.createElement('li');
        line.append(label);
        return line;
      }),
    );
  }
  const present = new Set(rows.filter((row) => row.present).map((row) => row.id));
  for (const box of element('list').querySelectorAll('input')) {
    box.checked = selected.has(box.value);
    box.disabled = running || present.has(box.value) || (full && !box.checked);
  }
}

element('action').addEventListener('click', (event) => {
  if (!event.isTrusted) return;
  if (running) {
    stopRequested = true;
    render();
  } else if (target && opened && selected.size) {
    void run(transfer);
  }
});

element('pages').addEventListener('click', (event) => {
  if (!event.isTrusted || running || !opened) return;
  void run(async () => {
    await loadMissingPages(opened);
    return '';
  });
});

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'lexlieu-uyap-list') return;
  if (typeof event.data.dosyaId !== 'string') return;
  if (running) {
    queued.push(event.data);
    return;
  }
  applyList(event.data);
  void refreshTarget();
});

function applyList({ dosyaId, page, data }) {
  if (opened?.dosyaId !== dosyaId) {
    opened = { dosyaId, pages: new Map(), total: 1 };
    message = '';
    selected.clear();
  }
  opened.pages.set(Number(page) || 1, readList(data));
  opened.total = Math.max(opened.total, pageTotal(data));
}

async function refreshTarget() {
  if (running) return;
  const next = await chrome.runtime.sendMessage({ type: 'target' }).catch(() => null);
  if (running) return;
  if (next?.caseId !== target?.caseId) {
    message = '';
    selected.clear();
  }
  target = next;
  render();
}

window.addEventListener('focus', () => void refreshTarget());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refreshTarget();
});
void refreshTarget();
