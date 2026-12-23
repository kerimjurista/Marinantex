import { describe, expect, it } from 'vitest';
import { BUILTIN_ASSISTANT_COMMAND_COUNT, resolveDeterministicAssistantCommand } from '@/lib/assistant/command-router';

describe('assistant command router', () => {
  it('ships with at least 50 built-in commands', () => {
    expect(BUILTIN_ASSISTANT_COMMAND_COUNT).toBeGreaterThanOrEqual(50);
  });

  it('resolves mail navigation command', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Mail sayfasını aç',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('app.navigate');
    expect(plan?.actions[0]?.toolName).toBe('app.navigate');
    expect(plan?.actions[0]?.params.route).toBe('/dashboard/mail');
  });

  it('matches command regardless of uppercase/lowercase', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'MAİL SAYFASINI AÇ',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('app.navigate');
    expect(plan?.actions[0]?.params.route).toBe('/dashboard/mail');
  });

  it('matches command with common typo', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'mail sayfasni ac',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('app.navigate');
    expect(plan?.actions[0]?.params.route).toBe('/dashboard/mail');
  });

  it('resolves file open command with editor navigation and search', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Kira sözleşmesi dosyasını aç',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('files.open');
    expect(plan?.actions.map((item) => item.toolName)).toEqual(['app.navigate', 'files.search']);
    expect(String(plan?.actions[0]?.params.route ?? '')).toContain('/tools/udf?q=');
    expect(plan?.actions[1]?.params.query).toBe('kira sozlesmesi');
  });

  it('matches file open command with typo', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'kira sozlesmesi dosyasni ac',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('files.open');
    expect(plan?.actions[0]?.toolName).toBe('app.navigate');
    expect(plan?.actions[1]?.toolName).toBe('files.search');
  });

  it('resolves client message command with confirmation', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Müvekkil Kerime mesaj at "Duruşma saatimiz 14:00"',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('clients.message.send');
    expect(plan?.needsConfirmation).toBe(true);
    expect(plan?.actions[0]?.toolName).toBe('clients.message.send');
    expect(plan?.actions[0]?.params.clientName).toBe('kerim');
    expect(plan?.actions[0]?.params.body).toBe('Duruşma saatimiz 14:00');
  });

  it('resolves live support handoff command', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Bunu canlı desteğe aktar',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('support.handoff');
    expect(plan?.needsConfirmation).toBe(false);
    expect(plan?.actions[0]?.toolName).toBe('support.handoff');
  });

  it('asks for message body when client message text is empty', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Müvekkil Kerime mesaj at ""',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('clients.message.compose');
    expect(plan?.actions).toHaveLength(0);
  });

  it('resolves natural task command with tomorrow time and title', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'görev oluştur yarın 12.00 da adliyede olacağım',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.create');
    expect(plan?.needsConfirmation).toBe(false);
    expect(plan?.actions[0]?.toolName).toBe('tasks.create');
    expect(plan?.actions[0]?.params.title).toBe('Adliyede olacagim');

    const dueAt = String(plan?.actions[0]?.params.dueAt ?? '');
    expect(Number.isNaN(Date.parse(dueAt))).toBe(false);
  });

  it('resolves task complete command with confirmation', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'görevi tamamla dilekçe taslağı',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.complete');
    expect(plan?.needsConfirmation).toBe(true);
    expect(plan?.actions[0]?.toolName).toBe('tasks.complete');
    expect(String(plan?.actions[0]?.params.query ?? '')).toContain('dilekce');
  });

  it('resolves task start command', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'görevi başlat dilekçe taslağı',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.start');
    expect(plan?.needsConfirmation).toBe(false);
    expect(plan?.actions[0]?.toolName).toBe('tasks.start');
    expect(String(plan?.actions[0]?.params.query ?? '')).toContain('dilekce');
  });

  it('resolves task reschedule command with due date', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'görevi ertele "Dilekçe taslağı" 06.04.2026 11:45',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.reschedule');
    expect(plan?.needsConfirmation).toBe(true);
    expect(plan?.actions[0]?.toolName).toBe('tasks.reschedule');
    expect(plan?.actions[0]?.params.query).toBe('Dilekçe taslağı');
    expect(Number.isNaN(Date.parse(String(plan?.actions[0]?.params.dueAt ?? '')))).toBe(false);
  });

  it('resolves task delete command with confirmation', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'görevi sil kira sözleşmesi kontrolü',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.delete');
    expect(plan?.needsConfirmation).toBe(true);
    expect(plan?.actions[0]?.toolName).toBe('tasks.delete');
  });

  it('resolves priority tasks command', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'öncelikli görevleri göster',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.priority');
    expect(plan?.actions[0]?.toolName).toBe('tasks.priority');
  });

  it('resolves upcoming tasks command with possessive wording', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Yaklaşan görevlerimi göster',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('tasks.upcoming');
    expect(plan?.actions[0]?.toolName).toBe('tasks.upcoming');
  });

  it('resolves task summary command', () => {
    const plan = resolveDeterministicAssistantCommand({
      message: 'Görevi özetle',
      userName: 'Kerim',
    });

    expect(plan).not.toBeNull();
    expect(plan?.intent).toBe('office.summary');
    expect(plan?.actions[0]?.toolName).toBe('office.summary');
  });
});
