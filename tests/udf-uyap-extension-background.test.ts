import { beforeAll, expect, it, vi } from "vitest";

type Handler = (message: unknown, sender: unknown, respond: (answer: unknown) => void) => boolean;
let handler: Handler;
let store: Record<string, unknown> = {};
const sendToTab = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("chrome", {
    storage: { session: { get: async () => ({ ...store }), set: async (next: object) => void Object.assign(store, next), remove: async (key: string) => void delete store[key] } },
    runtime: { onMessage: { addListener: (next: Handler) => (handler = next) } },
    tabs: { sendMessage: sendToTab, onRemoved: { addListener: () => {} } },
  });
  // @ts-expect-error Eklenti dosyası düz tarayıcı betiğidir.
  await import("../extensions/uyap/background.js");
});

const ask = (message: unknown, tabId = 1) => new Promise<unknown>((resolve) => handler(message, { tab: { id: tabId } }, resolve));
const connect = (caseId: string, tabId: number) => ask({ type: "connect", connection: `baglanti-${caseId}`, caseId, title: caseId, fileNames: [] }, tabId);

it("yükleme sürerken bağlanan yeni dava korunur, eski aktarım durur", async () => {
  await connect("A", 1);
  const first = (await ask({ type: "target" })) as { id: string };
  let finish: (result: unknown) => void = () => {};
  sendToTab.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const upload = ask({ type: "file", targetId: first.id, file: { name: "karar.udf" } });
  await vi.waitFor(() => expect(sendToTab).toHaveBeenCalled());
  await connect("B", 2);
  finish({ state: "done" });
  await upload;
  expect(await ask({ type: "target" })).toMatchObject({ caseId: "B", fileNames: [] });
  expect(await ask({ type: "file", targetId: first.id, file: { name: "ek.udf" } })).toMatchObject({ state: "stopped" });
  expect(sendToTab).toHaveBeenCalledTimes(1);
});

it("eski pencerenin kapanması yeni bağlantıyı düşürmez", async () => {
  await connect("A", 1);
  await connect("B", 1);
  await ask({ type: "disconnect", connection: "baglanti-A" }, 1);
  expect(await ask({ type: "target" })).toMatchObject({ caseId: "B" });
  await ask({ type: "disconnect" }, 1);
  expect(await ask({ type: "target" })).toBeNull();
});

it("aynı anda tek UYAP sekmesine sıra verir", async () => {
  const take = (owner: string) => ask({ type: "take-turn", owner });
  expect(await Promise.all([take("avukat"), take("avukatbeta")])).toEqual([{ ok: true }, { ok: false }]);
  expect(await take("avukat")).toEqual({ ok: true });
  await ask({ type: "end-turn", owner: "avukatbeta" });
  expect(await take("avukatbeta")).toEqual({ ok: false });
  await ask({ type: "end-turn", owner: "avukat" });
  expect(await take("avukatbeta")).toEqual({ ok: true });
});

it("eklenen belgenin adını hedefe yazar", async () => {
  await connect("A", 1);
  const target = (await ask({ type: "target" })) as { id: string };
  sendToTab.mockResolvedValueOnce({ state: "done" });
  await ask({ type: "file", targetId: target.id, file: { name: "karar.udf" } });
  expect(await ask({ type: "target" })).toMatchObject({ fileNames: ["karar.udf"] });
});
