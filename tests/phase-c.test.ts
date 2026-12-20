import { it, expect, vi, afterEach } from 'vitest';
import { newsCopy } from '../lib/news/display';
import { GET } from '../app/api/dashboard/calendar/holidays/route';

afterEach(() => vi.unstubAllGlobals());
it('removes source and repeated sentences without dropping Turkish content',()=>{
  expect(newsCopy('EPDK - EPDK','Yeni karar açıklandı. Yeni karar açıklandı. Kaynak kurum: EPDK. Kaynak kurum: EPDK.','EPDK'))
    .toEqual({title:'EPDK',summary:'Yeni karar açıklandı.'});
  expect(newsCopy('Bülten - SPK','Bülten. Kaynak kurum: SPK. Duyuru yayımlandı.','SPK').summary)
    .toBe('Duyuru yayımlandı.');
});
it('keeps the inclusive judicial recess when the holiday service is offline',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));
  const result=await GET(new Request('https://example.org/?from=2026-07-19&to=2026-09-01'));
  const {items}=await result.json();
  expect(items).toHaveLength(43);
  expect(items[0].date).toBe('2026-07-20');
  expect(items[42].date).toBe('2026-08-31');
});

import { displayPortalText } from '../lib/portal/display-text';
it('only hides the internal prefix, preserving user-entered content',()=>{
  expect(displayPortalText('[PORTAL_DEMO_V2] Örnek')).toBe('Örnek');
  expect(displayPortalText('Alıntı [PORTAL_DEMO_V2]')).toBe('Alıntı [PORTAL_DEMO_V2]');
});
