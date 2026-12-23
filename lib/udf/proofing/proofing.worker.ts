import { checkParagraph } from './check';
import { createSpeller, type HunspellModule } from './hunspell';
import { SpellChecker } from './spelling';
import type { ProofingReply, ProofingRequest } from './client';

const scope = self as unknown as { onmessage: ((event: MessageEvent<ProofingRequest>) => void) | null; postMessage: (reply: ProofingReply) => void };
const FOLDER = `${self.location.origin}/yazim`;

async function unpack(name: string): Promise<Uint8Array> {
  const response = await fetch(`${FOLDER}/${name}`);
  if (!response.ok || !response.body) throw new Error(`${name} alınamadı.`);
  return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

async function start(): Promise<SpellChecker> {
  const [engine, aff, dic] = await Promise.all([
    import(/* webpackIgnore: true */ `${FOLDER}/hunspell.js`).then((module: { default: () => Promise<HunspellModule> }) => module.default()),
    unpack('tr.aff.gz'),
    unpack('tr.dic.gz'),
  ]);
  return new SpellChecker(createSpeller(engine, aff, dic));
}

const checker = start();
checker.catch(() => scope.postMessage({ type: 'failed' }));

/** Sıradaki paragraflar; yeni istek gelirse aralarda ona da yer açılır. */
const queue: string[] = [];
let running = false;

async function work() {
  if (running) return;
  running = true;
  try {
    const spelling = await checker;
    for (let text = queue.shift(); text !== undefined; text = queue.shift()) {
      scope.postMessage({ type: 'checked', text, issues: checkParagraph(text, spelling) });
      // Bekleyen mesajlar işlensin: kullanıcının şu an yazdığı paragraf öne geçer.
      await new Promise((resolve) => setTimeout(resolve));
    }
    scope.postMessage({ type: 'idle' });
  } catch {
    queue.length = 0;
  } finally {
    running = false;
  }
}

scope.onmessage = ({ data }) => {
  queue.unshift(...data.texts);
  void work();
};
