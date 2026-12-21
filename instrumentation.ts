// Do not serialize exceptions, messages, request objects or user context.
export async function onRequestError(){
 const dsn=process.env.SENTRY_DSN;
 if(!dsn)return;
 try{
  const url=new URL(dsn);
  if(url.protocol!=='https:'||!url.hostname.endsWith('.sentry.io')||!/^\/\d+$/.test(url.pathname)||!/^\w+$/.test(url.username))return;
  const endpoint=url.origin+'/api'+url.pathname+'/store/?sentry_version=7&sentry_key='+url.username;
  await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(1200),headers:{'content-type':'application/json'},body:JSON.stringify({event_id:crypto.randomUUID().replaceAll('-',''),level:'error',message:'Lexlieu server request failed',platform:'javascript'})});
 }catch{ /* telemetry must not affect the request */ }
}
