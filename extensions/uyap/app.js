// Lexlieu sekmesinde çalışır: sayfadaki aktarım penceresi ile eklenti arasında mesaj taşır.

const waiting = new Map();
const toPage = (message) => window.postMessage({ source: 'lexlieu-uyap-extension', ...message }, location.origin);

// Eklenti güncellenince eski sekmedeki kopyanın bağlantısı kopar; sayfa "kurulu değil" uyarısını gösterir.
const toExtension = async (message) => {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return null;
  }
};

window.addEventListener('message', async (event) => {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'lexlieu-app') return;
  const { type, connection } = event.data;
  if (type === 'connect') {
    const answer = await toExtension({ type, connection: String(connection), caseId: String(event.data.caseId), title: String(event.data.title), fileNames: event.data.fileNames });
    if (answer?.ok) toPage({ type: 'connected', connection });
  } else if (type === 'disconnect') {
    await toExtension({ type, connection });
  } else if (type === 'result') {
    waiting.get(event.data.id)?.({ state: event.data.state, note: event.data.note });
    waiting.delete(event.data.id);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message.type !== 'file') return false;
  const id = crypto.randomUUID();
  const timer = setTimeout(() => {
    waiting.delete(id);
    respond({ state: 'stopped', note: 'Lexlieu yanıt vermedi. Aktarım penceresinin açık olduğunu kontrol edin.' });
  }, 90_000);
  waiting.set(id, (result) => {
    clearTimeout(timer);
    respond(result);
  });
  toPage({ type: 'file', id, connection: message.connection, file: message.file });
  return true;
});

// Sayfa yenilendiyse önceki hedef geçersizdir.
void toExtension({ type: 'disconnect' });
