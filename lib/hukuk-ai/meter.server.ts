import {createHmac,timingSafeEqual} from 'node:crypto';
import {cookies} from 'next/headers';
import type {SupabaseClient} from '@supabase/supabase-js';
import {serverEnv} from '@/lib/config/env.server';
import {botCheck} from '@/lib/security/bot-check';
import {requiresAIChallenge} from './challenge';

const digest=(v:string)=>createHmac('sha256',serverEnv.SUPABASE_SERVICE_KEY!).update('noblerai-v2:'+v).digest('hex');
export function windows(){
 const minute=Number(process.env.NOBLERAI_RPM || 10),day=Number(process.env.NOBLERAI_RPD || 200);
 if(![minute,day].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=100000))throw Error('limits');
 return {minute,day};
}
export async function meter(db:SupabaseClient,req:Request,user:string){
 const budget=Number(process.env.NOBLERAI_MONTHLY_CENTS||0);
 const reserve=Number(process.env.NOBLERAI_REQUEST_CENTS||(budget?0:1));
 if(!Number.isSafeInteger(budget)||budget<0||!Number.isSafeInteger(reserve)||reserve<=0)return 'budget';
 const {minute,day}=windows();
 const network=(req.headers.get('x-vercel-forwarded-for')||'local').split(',')[0].trim();
 const {data,error}=await db.rpc('noblerai_check',{actor:'u'+digest(user),network:'n'+digest(network),rpm:minute,rpd:day,budget,reserve});
 if(error||!['rate','near','ok','budget'].includes(data))return 'budget';
 if(data==='near')console.warn('Noblerai monthly reservation reached 80%');
 return data as string;
}
export async function challenge(req:Request,user:string){
 if(!requiresAIChallenge())return true;
 const key='noblerai-check';
 const sign=(until:string)=>digest('session:'+user+':'+until+':'+(req.headers.get('x-vercel-forwarded-for')||'local'));
 const [until,stamp]=(req.headers.get('cookie')?.split(/;\s*/).find(v=>v.startsWith(key+'='))?.slice(key.length+1)||'').split('.');
 if(Number(until)>Date.now() && /^[a-f0-9]{64}$/.test(stamp) && timingSafeEqual(Buffer.from(stamp),Buffer.from(sign(until))))return true;
 if(!(await botCheck(req.headers.get('x-turnstile-token'),'noblerai')))return false;
 const exp=String(Date.now()+1800000);
 (await cookies()).set(key,exp+'.'+sign(exp),{httpOnly:true,sameSite:'strict',secure:true,path:'/api'});
 return true;
}
