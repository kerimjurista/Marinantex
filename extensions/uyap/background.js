// UYAP sekmesi ile Lexlieu sekmesi arasında köprü. Belge saklamaz, başka adrese istek göndermez.
// Hedef dava yalnızca tarayıcı açıkken, oturum belleğinde tutulur.

const readTarget = async () => (await chrome.storage.session.get('target')).target;

async function handle(message, sender) {
  const target = await readTarget();
  if (message.type === 'connect') {
    await chrome.storage.session.set({ target: { tabId: sender.tab.id, caseId: message.caseId, title: message.title, fileNames: message.fileNames } });
    return { ok: true };
  }
  if (message.type === 'disconnect') {
    if (target?.tabId === sender.tab.id) await chrome.storage.session.remove('target');
    return { ok: true };
  }
  if (message.type === 'target') {
    return target ? { caseId: target.caseId, title: target.title, fileNames: target.fileNames } : null;
  }
  if (message.type === 'file') {
    if (!target || target.caseId !== message.caseId) return { state: 'stopped', note: 'Lexlieu’da seçili dava değişti veya pencere kapandı.' };
    try {
      const result = await chrome.tabs.sendMessage(target.tabId, { type: 'file', file: message.file });
      // UYAP sekmesi yenilense de eklenmiş evrak yeniden indirilmesin.
      if (result?.state === 'done' || result?.state === 'skipped') {
        await chrome.storage.session.set({ target: { ...target, fileNames: [...target.fileNames, message.file.name] } });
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
