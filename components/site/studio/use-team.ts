'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TeamCard, TeamData } from '@/lib/site/team';

type Answer = Partial<TeamData> & { error?: string; code?: string; team?: TeamData };

/** Ekip kayıtları. `owner` boşsa hiçbir istek gitmez. İşlemler hata metni ya da null döner. */
export function useTeam(owner: string | null) {
  const [data, setData] = useState<TeamData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');
  useEffect(() => {
    if (!owner) return;
    const stop = new AbortController();
    fetch('/api/site/team?owner=' + owner, { cache: 'no-store', signal: stop.signal })
      .then(async (response) => {
        const body = (await response.json()) as Answer;
        if (!response.ok) return setStatus(body.code === 'STORAGE_OFF' ? 'off' : 'error');
        setData(body as TeamData);
        setStatus('ready');
      })
      .catch(() => !stop.signal.aborted && setStatus('error'));
    return () => stop.abort();
  }, [owner]);

  const send = useCallback(async (method: 'POST' | 'PUT', body: object): Promise<string | null> => {
    try {
      const response = await fetch('/api/site/team?owner=' + owner, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const answer = (await response.json()) as Answer;
      const next = response.ok ? (answer as TeamData) : answer.team;
      if (next) setData(next);
      return response.ok ? null : (answer.error ?? 'İşlem yapılamadı.');
    } catch {
      return 'İşlem yapılamadı. Bağlantınızı kontrol edip yeniden deneyin.';
    }
  }, [owner]);
  const act = useCallback((body: { action: 'invite' | 'show' | 'hide' | 'remove' | 'decline' | 'order'; member?: string; site?: string; cardId?: string | null; members?: string[] }) => send('POST', body), [send]);

  /** Yeni fotoğraf, bilgilerden hemen önce gönderilir; ikisi birlikte onaylanır. */
  const saveCard = useCallback(async (site: string, card: TeamCard, photo: Blob | null): Promise<string | null> => {
    if (photo) {
      try {
        const response = await fetch(`/api/site/team/photo?site=${site}&owner=${owner}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: photo });
        if (!response.ok) return ((await response.json()) as Answer).error ?? 'Fotoğraf kaydedilemedi.';
      } catch {
        return 'Fotoğraf kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.';
      }
    }
    return send('PUT', { site, card });
  }, [owner, send]);
  return { data, status, act, saveCard };
}
