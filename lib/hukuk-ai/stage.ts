/** Yanıt hazırlanırken gerçekten yapılan iş. Yanıt metni bu karelerde bulunmaz. */
export const stages = {
  kaynak: 'Madde metinleri aranıyor…',
  yazim: 'Yanıt yazılıyor…',
  denetim: 'Atıflar denetleniyor…',
} as const;
export type Stage = keyof typeof stages;
export const stageText = (value: unknown) => (typeof value === 'string' && Object.hasOwn(stages, value) ? stages[value as Stage] : '');

export const frame = (data: unknown) => 'data: ' + JSON.stringify(data) + '\n\n';
const failure = 'İstek tamamlanamadı. Lütfen tekrar deneyin.';
/**
 * İlk aşama bildirilene kadar olağan yanıt döner; ret ve sınır yanıtlarının durum kodu bozulmaz.
 * Aşama bildirildiyse akış açılır, sonuç hazır olunca (denetlenmiş hâliyle, tek parça) eklenir.
 */
export async function staged(request: AbortSignal, run: (stage: (name: Stage) => void, signal: AbortSignal) => Promise<Response>): Promise<Response> {
  const abort = new AbortController();
  const waiting: string[] = [];
  let push = (text: string) => void waiting.push(text);
  let open = () => {};
  const started = new Promise<null>((resolve) => { open = () => resolve(null); });
  const result = run((name) => {
    push(frame({ stage: name }));
    open();
  }, AbortSignal.any([request, abort.signal]));
  const early = await Promise.race([result, started]);
  if (early) return early;
  const encoder = new TextEncoder();
  let left = false;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      push = (text) => { if (!left) controller.enqueue(encoder.encode(text)); };
      waiting.forEach(push);
      try {
        const response = await result;
        push(response.ok ? await response.text() : frame({ error: (await response.json()).error }));
      } catch {
        push(frame({ error: failure }));
      }
      if (!left) controller.close();
    },
    cancel() {
      left = true;
      abort.abort();
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
