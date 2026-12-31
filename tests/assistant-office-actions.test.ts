import { afterEach, describe, expect, it, vi } from 'vitest';
import { planOfficeAction } from '@/lib/assistant/office-actions';
import { clampBubble, keepCorner, loadPosition, loadSettings, saveSettings, snapBubble } from '@/lib/assistant/bubble';
import { guestSource, sample } from '@/components/guest/data';
import { buildEndOfDaySignal, istanbulHour, summarizeDay } from '@/lib/assistant/proactive';

const caseId = '11111111-1111-4111-8111-111111111111';
afterEach(() => vi.unstubAllGlobals());

describe('büro işlemleri', () => {
  it('dosyasız görevi kişisel göreve, dosyalı görevi dosyaya gönderir', () => {
    expect(planOfficeAction('task', { title: ' Dilekçe ', when: '', priority: 'high' })).toMatchObject({
      ok: true, url: '/api/dashboard/tasks', body: { title: 'Dilekçe', priority: 'high' },
    });
    expect(planOfficeAction('task', { title: 'Dilekçe', when: '2027-01-04T10:30', caseId })).toMatchObject({
      url: '/api/dashboard/cases/tasks', body: { caseId, dueAt: '2027-01-04T07:30:00.000Z', priority: 'normal' },
    });
  });
  it('eksik alanları kayıttan önce söyler', () => {
    expect(planOfficeAction('task', { title: 'ab' })).toEqual({ ok: false, problems: { title: expect.any(String) } });
    expect(planOfficeAction('event', {})).toEqual({
      ok: false, problems: { title: expect.any(String), caseId: expect.any(String), when: expect.any(String) },
    });
    expect(planOfficeAction('note', { note: '  ' })).toEqual({
      ok: false, problems: { caseId: expect.any(String), note: expect.any(String) },
    });
  });
  it('duruşmayı İstanbul saatiyle, notu müvekkile kapalı kaydeder', () => {
    expect(planOfficeAction('event', { title: 'Ön inceleme', when: '2027-01-04T09:00', caseId, eventKind: 'uydurma' })).toMatchObject({
      url: '/api/dashboard/calendar', body: { eventKind: 'hearing', scheduledAt: '2027-01-04T06:00:00.000Z' },
    });
    expect(planOfficeAction('note', { note: 'Müvekkil arandı', caseId })).toMatchObject({ body: { isPublicToClient: false } });
  });
});

describe('misafir ve bürosuz üye', () => {
  it('üç kayıt da sekmedeki verilere eklenir, sunucuya gitmez', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const data = sample();
    const guest = guestSource(data, () => {});
    const file = data.cases[0].id;
    for (const plan of [
      planOfficeAction('task', { title: 'Kişisel iş' }, true),
      planOfficeAction('task', { title: 'Dosya işi', caseId: file, when: '2027-01-04T10:00' }, true),
      planOfficeAction('event', { title: 'Keşif günü', caseId: file, when: '2027-01-05T10:00' }, true),
      planOfficeAction('note', { note: 'Tanık arandı', caseId: file }, true),
    ]) {
      if (!plan.ok) throw new Error('plan');
      expect((await guest.request(plan.url, { method: 'POST', body: JSON.stringify(plan.body) })).ok).toBe(true);
    }
    const tasks = guest.events().filter((item) => item.source === 'task_deadline');
    expect(tasks.find((item) => item.title === 'Kişisel iş')).toMatchObject({ dueAt: null, caseTitle: '' });
    expect(tasks.find((item) => item.title === 'Dosya işi')?.caseId).toBe(file);
    expect(guest.events().find((item) => item.title === 'Keşif günü')?.eventKind).toBe('hearing');
    expect(data.notes[0].message).toBe('Tanık arandı');
    expect(network).not.toHaveBeenCalled();
  });
});

describe('ahtapotun yeri ve ayarları', () => {
  const screen = { width: 1280, height: 850 };
  it('en yakın köşeye oturur ve ekrandan çıkmaz', () => {
    expect(snapBubble({ x: 900, y: 700 }, 72, screen)).toEqual({ x: 1196, y: 766 });
    expect(snapBubble({ x: 100, y: 90 }, 72, screen)).toEqual({ x: 12, y: 12 });
    expect(clampBubble({ x: 5000, y: -40 }, 72, screen)).toEqual({ x: 1196, y: 12 });
  });
  it('pencere büyüyünce veya küçülünce aynı köşede kalır', () => {
    const phone = { width: 600, height: 700 };
    const right = clampBubble({ x: Infinity, y: Infinity }, 72, phone);
    expect(keepCorner(right, phone, 72, screen)).toEqual({ x: 1196, y: 766 });
    expect(keepCorner({ x: 1196, y: 766 }, screen, 72, phone)).toEqual(right);
    expect(keepCorner({ x: 12, y: 12 }, phone, 72, screen)).toEqual({ x: 12, y: 12 });
  });
  it('bozuk kayıtta varsayılana döner, izin yoksa kaydetmez', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    saveSettings({ size: 'large', motion: false, alerts: false });
    expect(store.size).toBe(0);
    store.set('lexlieu.preferences.v1', '{"version":1,"functional":true}');
    saveSettings({ size: 'large', motion: false, alerts: false });
    expect(loadSettings()).toEqual({ size: 'large', motion: false, alerts: false });
    store.set('babylexit_assistant_settings_v1', '{"size":"dev"');
    store.set('babylexit_assistant_bubble_position_v2', 'bozuk');
    expect(loadSettings().size).toBe('small');
    expect(loadPosition(72, screen)).toEqual({ x: 1196, y: 766 });
  });
});

describe('gün sonu uyarısı', () => {
  const now = new Date('2027-01-04T15:30:00Z');
  it('saati İstanbul’a göre okur', () => expect(istanbulHour(now)).toBe(18));
  it('yalnız bugün bitenleri sayar ve günde bir kez çıkar', () => {
    const day = summarizeDay([
      { status: 'done', due_at: null, updated_at: '2027-01-04T08:00:00Z' },
      { status: 'done', due_at: null, updated_at: '2026-12-01T08:00:00Z' },
      { status: 'open', due_at: '2027-01-02T08:00:00Z', updated_at: null },
      { status: 'open', due_at: null, updated_at: null },
    ], now);
    expect(day).toEqual({ completed: 1, open: 2, overdue: 1 });
    expect(buildEndOfDaySignal(now, day).id).toBe(buildEndOfDaySignal(new Date('2027-01-04T17:30:00Z'), day).id);
  });
});
