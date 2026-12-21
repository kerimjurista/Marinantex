import {createHmac,randomUUID} from 'node:crypto';

export function guestId(req:Request, secret:string) {
  const digest=(value:string)=>createHmac('sha256',secret).update(value).digest('hex');
  const key='noblerai-visitor-v2';
  const raw=req.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(key+'='))?.slice(key.length+1);
  const [id,signature]=raw?.split('.')??[];
  const sign=(id:string)=>digest('guest-cookie:'+id);
  const valid=id && /^[a-f0-9-]{36}$/.test(id) && signature===sign(id);
  const token=valid?id:randomUUID();
  return {
    fingerprint:digest('guest-meter:'+token),
    cookie:valid?null:key+'='+token+'.'+sign(token)+'; Path=/api/visitor; Max-Age=31536000; HttpOnly; SameSite=Lax'+(new URL(req.url).protocol==='https:'?'; Secure':''),
  };
}
