import { describe, expect, it, vi } from 'vitest';
import { withRetries, type Result } from '@/lib/hukuk-ai/providers';

const failed = (reason: string): Result => ({ state: 'failed', answer: '', fallbacks: 0, reason });
const done: Result = { state: 'done', answer: 'Yanıt', fallbacks: 0 };

describe('Noblerai yeniden deneme', () => {
  it('geçici hatadan sonra en fazla iki kez daha dener', async () => {
    const run = vi.fn().mockResolvedValueOnce(failed('network')).mockResolvedValueOnce(failed('http_503')).mockResolvedValueOnce(done);
    const result = await withRetries(run, new AbortController().signal);
    expect(result.state).toBe('done');
    expect(run).toHaveBeenCalledTimes(3);
  });
  it('yarım kalan yanıtı yeniden dener', async () => {
    const partial: Result = { state: 'partial', answer: '{"Hukuki', fallbacks: 0, reason: 'invalid' };
    const run = vi.fn().mockResolvedValueOnce(partial).mockResolvedValueOnce(done);
    const result = await withRetries(run, new AbortController().signal);
    expect(result.state).toBe('done');
    expect(run).toHaveBeenCalledTimes(2);
  });
  it('üç denemeden sonra durur', async () => {
    const run = vi.fn().mockResolvedValue(failed('network'));
    const result = await withRetries(run, new AbortController().signal);
    expect(result.state).toBe('failed');
    expect(run).toHaveBeenCalledTimes(3);
  });
  it('kota ve içerik engelinde yeniden denemez', async () => {
    for (const reason of ['blocked', 'daily', 'rate']) {
      const run = vi.fn().mockResolvedValue(failed(reason));
      await withRetries(run, new AbortController().signal);
      expect(run).toHaveBeenCalledTimes(1);
    }
  });
  it('süre bütçesi dolunca zaman aşımı olarak döner', async () => {
    const run = vi.fn((signal: AbortSignal) => new Promise<Result>((resolve) => signal.addEventListener('abort', () => resolve(failed('cancelled')))));
    const result = await withRetries(run, new AbortController().signal, 50);
    expect(result.reason).toBe('timeout');
    expect(run).toHaveBeenCalledTimes(1);
  });
});
