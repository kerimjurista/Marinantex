// UYAP sekmesi ile Lexlieu sekmesi arasında köprü. Belge saklamaz, başka adrese istek göndermez.
// Hedef dava yalnızca tarayıcı açıkken, oturum belleğinde tutulur.

const readTarget = async () => (await chrome.storage.session.get('target')).target;

/** İki UYAP adresi dahil aynı anda tek sekme istek gönderebilir. Kapanan sekmenin sırası bu sürede düşer. */
const TURN_MS = 4 * 60_000;
let turnQueue = Promise.resolve();

function takeTurn(owner) {
  const taken = turnQueue.then(async () => {
    const { turn } = await chrome.storage.session.get('turn');
    if (turn && turn.owner !== owner && turn.until > Date.now()) return { ok: false };
    await chrome.storage.session.set({ turn: { owner, until: Date.now() + TURN_MS } });
    return { ok: true };
  });
  turnQueue = taken.catch(() => {});
  return taken;
}

async function endTurn(owner) {
  const { turn } = await chrome.storage.session.get('turn');
  if (turn?.owner === owner) await chrome.storage.session.remove('turn');
  return { ok: true };
}

async function handle(message, sender) {
  if (message.type === 'take-turn') return takeTurn(message.owner);
  if (message.type === 'end-turn') return endTurn(message.owner);
  const target = await readTarget();
  if (message.type === 'connect') {
    await chrome.storage.session.set({ target: { id: message.connection, tabId: sender.tab.id, caseId: message.caseId, title: message.title, fileNames: message.fileNames } });
    return { ok: true };
  }
  if (message.type === 'disconnect') {
    // Sayfa yenilenince bağlantı kimliği gelmez; o zaman sekmenin bağlantısı kapanır.
    if (target?.tabId === sender.tab.id && (!message.connection || message.connection === target.id)) await chrome.storage.session.remove('target');
    return { ok: true };
  }
  if (message.type === 'target') {
    return target ? { id: target.id, caseId: target.caseId, title: target.title, fileNames: target.fileNames } : null;
  }
  if (message.type === 'file') {
    if (!target || target.id !== message.targetId) return { state: 'stopped', note: 'Lexlieu’da seçili dava değişti veya pencere kapandı.' };
    try {
      const result = await chrome.tabs.sendMessage(target.tabId, { type: 'file', connection: target.id, file: message.file });
      // UYAP sekmesi yenilense de eklenmiş evrak yeniden indirilmesin.
      // Yükleme sürerken başka dava bağlandıysa yeni hedefin üzerine yazılmaz.
      const current = await readTarget();
      if (current?.id === target.id && (result?.state === 'done' || result?.state === 'skipped')) {
        await chrome.storage.session.set({ target: { ...current, fileNames: [...current.fileNames, message.file.name] } });
      }
      return result;
    } catch {
      return { state: 'stopped', note: 'Lexlieu sekmesine ulaşılamadı.' };
    }
  }
  return null;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  handle(message, sender).then(respond, () => respond(null));
  return true;
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if ((await readTarget())?.tabId === tabId) await chrome.storage.session.remove('target');
});
