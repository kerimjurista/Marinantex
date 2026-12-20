import {expect,vi,it} from 'vitest';
const from = vi.hoisted(()=>vi.fn());
vi.mock('@/utils/supabase/server',()=>({createClient:async()=>({from,auth:{getUser:async()=>({data:{user:{id:'test'}}})}})}));
vi.mock('@/lib/hukuk-ai/quota.server',()=>({dailyQuota:()=>10}));
import {PATCH} from '../app/api/dashboard/profile/route';
it.each([{role:'lawyer'},{bureau_id:'other'}])('rejects protected changes %o',async fields=>{
 const res=await PATCH(new Request('http://localhost/api/dashboard/profile',{method:'PATCH',body:JSON.stringify({fullName:'Test User',...fields})}));
 expect(res.status).toBe(400);
 expect(from).not.toHaveBeenCalled();
});
