// Senecea kapatıldı — FAZ 1.5
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  createClient: vi.fn(),
  resolveBureauContext: vi.fn(),
  resolveRequestedMatterId: vi.fn(),
  validateMatterScope: vi.fn(),
  enforceSeneceaRouteRateLimit: vi.fn(),
  fetchSeneceaBackend: vi.fn(),
  getSeneceaBackendForLogs: vi.fn(),
}));

vi.mock('@/utils/supabase/server', () => ({
  createClient: mocked.createClient,
}));

vi.mock('@/app/api/senecea/_lib/bureau-context', () => ({
  resolveBureauContext: mocked.resolveBureauContext,
}));

vi.mock('@/app/api/senecea/_lib/matter-policy', () => ({
  resolveRequestedMatterId: mocked.resolveRequestedMatterId,
  validateMatterScope: mocked.validateMatterScope,
}));

vi.mock('@/app/api/senecea/_lib/rate-limit', () => ({
  enforceSeneceaRouteRateLimit: mocked.enforceSeneceaRouteRateLimit,
}));

vi.mock('@/app/api/senecea/_lib/senecea-backend', () => ({
  fetchSeneceaBackend: mocked.fetchSeneceaBackend,
  getSeneceaBackendForLogs: mocked.getSeneceaBackendForLogs,
}));

import { POST as postUpload } from '@/app/api/senecea/upload/route';
import { POST as postSave } from '@/app/api/senecea/save/route';

function makeSupabaseForFlags(globalRows: Array<{ flag_key: string; is_enabled: boolean }> = []) {
  let callIndex = 0;
  return {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockImplementation(() => {
        callIndex += 1;
        if (callIndex === 1) {
          return Promise.resolve({ data: globalRows });
        }
        return Promise.resolve({ data: [] });
      }),
    })),
  };
}

describe.skip('Senecea proxy routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.resolveBureauContext.mockResolvedValue({
      bureauId: 'bureau-1',
      userId: 'user-1',
      accessLevel: 'OWNER',
    });
    mocked.resolveRequestedMatterId.mockReturnValue(null);
    mocked.validateMatterScope.mockReturnValue(null);
    mocked.enforceSeneceaRouteRateLimit.mockResolvedValue({ limited: false, response: null });
    mocked.getSeneceaBackendForLogs.mockReturnValue(['http://127.0.0.1:8000']);
  });

  it('upload route forwards to /api/v1/senecea-v3/ingest', async () => {
    mocked.createClient.mockResolvedValue({});
    mocked.fetchSeneceaBackend.mockResolvedValue(
      new Response(
        JSON.stringify({
          document_id: 'doc-1',
          chunk_count: 2,
          doc_hash: 'hash-1',
          chunk_hashes: ['c1', 'c2'],
          warnings: [],
          contract_version: 'rag.v3.ingest.response.v1',
          schema_version: 'rag.v3.ingest.response.schema.v1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const response = await postUpload(
      new Request('http://localhost/api/senecea/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_name: 'ornek.txt',
          raw_text: 'ornek metin',
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocked.fetchSeneceaBackend).toHaveBeenCalledTimes(1);
    expect(mocked.fetchSeneceaBackend.mock.calls[0]?.[0]).toBe('/api/v1/senecea-v3/ingest');

    const body = await response.json();
    expect(body.doc_id).toBe('doc-1');
    expect(body.segments_created).toBe(2);
  });

  it('save route forwards to /api/v1/senecea/save', async () => {
    mocked.createClient.mockResolvedValue(makeSupabaseForFlags([]));
    mocked.fetchSeneceaBackend.mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          saved_output_id: 'output-1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const response = await postSave(
      new Request('http://localhost/api/senecea/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answer: 'test cevap',
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocked.fetchSeneceaBackend).toHaveBeenCalledTimes(1);
    expect(mocked.fetchSeneceaBackend.mock.calls[0]?.[0]).toBe('/api/v1/senecea/save');

    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.saved_output_id).toBe('output-1');
  });
});

