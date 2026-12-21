import {z} from 'zod';
import {createClient} from '@/utils/supabase/server';
import {createAdminClient} from '@/utils/supabase/admin';
import {checkDistributedRateLimit} from '@/lib/security/rate-limit';
import {pageLabel} from '@/lib/launch';
import {blocked} from '@/lib/hukuk-ai/context';
const schema=z.object({
 category:z.enum(['Arayüz','Noblerai','Erişim','Diğer']),
 description:z.string().trim().min(8).max(1200),page:z.string().max(200),
 screenshot:z.string().max(350000).regex(/^data:image\/png;base64,iVBORw0KGgo[a-zA-Z0-9+/]+=*$/).optional()
}).strict();
export async function POST(req:Request){
 const fail=(error:string,status=400)=>Response.json({error},{status});
 if(!req.headers.get('content-type')?.includes('application/json')||req.headers.get('sec-fetch-site')==='cross-site'||Number(req.headers.get('content-length'))>360000)return fail('Geçersiz istek.');
 const {data:{user}}=await (await createClient()).auth.getUser();
 if(!user)return fail('Bildirim için giriş yapın.',401);
 const rate=await checkDistributedRateLimit({key:'report:'+user.id,limit:4,windowMs:600000});
 if(!rate.allowed)return fail('Daha sonra tekrar deneyin.',429);
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success||blocked(parsed.data.description,true))return fail('Açıklama 8–1200 karakter olmalı. Kişisel bilgileri kaldırın.');
 const {error}=await createAdminClient().from('lex_issue_reports').insert({...parsed.data,owner:user.id,page:pageLabel(parsed.data.page)});
 return error?fail('Bildirim kaydedilemedi.',503):Response.json({ok:true});
}
