import {it, expect, vi, afterEach} from 'vitest';
const mock=vi.hoisted(()=>({admit:vi.fn(), verify:vi.fn(), rpc:vi.fn()}));
vi.mock('@/lib/config/env.server',()=>({serverEnv:{SUPABASE_SERVICE_KEY:'fixture'}}));
vi.mock('@/lib/office/team-access',()=>({requireInternalOfficeUser:async()=>({ok:true,userId:'fixture'})}));
vi.mock('@/utils/supabase/server',()=>({}));
vi.mock('@/lib/hukuk-ai/sources',()=>({}));
vi.mock('@/lib/hukuk-ai/rate.server',()=>({admitsQuestion: mock.admit}));
vi.mock('@/lib/security/bot-check',()=>({botCheck:mock.verify}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({
 from:()=>({select:()=>({throwOnError:async()=>({data:[]})})}),
 rpc:mock.rpc
})}));
import {POST as member} from '@/app/api/hukuk-ai/workspace/route';
import {POST as visitor} from '@/app/api/visitor/noblerai/route';
const ask=()=>new Request('https://example.org/',{method:'POST',headers:{
 'content-type':'application/json','x-lexlieu-local':'anonymous','x-vercel-forwarded-for':'192.0.2.7'
},body:JSON.stringify({action:'ask',question:'Örnek soru',mode:'Hukuki soru sor',anonymous:true,request:crypto.randomUUID()})});
afterEach(()=>{vi.useRealTimers(); vi.clearAllMocks();});
it('restores verification and shares rate enforcement across both routes',async()=>{
 vi.useFakeTimers().setSystemTime(new Date('2026-12-27T12:30:00Z'));
 for(const route of [member, visitor]){
  mock.admit.mockResolvedValue(false);
  expect((await route(ask())).status).toBe(429);
  mock.admit.mockResolvedValue(true);
  mock.verify.mockResolvedValue(false);
  expect((await route(ask())).status).toBe(403);
 }
 expect(mock.verify).toHaveBeenCalledTimes(2);
 expect(mock.rpc).not.toHaveBeenCalled();
});
it('keeps exhausted visitors blocked during the pause',async()=>{
 vi.useFakeTimers().setSystemTime(new Date('2026-12-27T12:29:59Z'));
 mock.admit.mockResolvedValue(true);
 mock.rpc.mockReturnValue({throwOnError:async()=>({data:-1})});
 expect((await visitor(ask())).status).toBe(429);
 expect(mock.rpc).toHaveBeenCalledWith('noblerai_slot',expect.objectContaining({op:'take'}));
 expect(mock.verify).not.toHaveBeenCalled();
});
