export function signupMode(value=process.env.SIGNUP_MODE){
 return !value || value==='open'?'open':value==='invite'?'invite':'closed';
}
export function pageLabel(path:string){
 const allowed=['dashboard','tasks','cases','calendar','clients','time-billing','settings','profile','invites','news','office','editor','tools','hukuk-ai','dilekce-sihirbazi','arac-sihirbazi','kaynak-ictihat-arama','udf','sure-hesaplayici','signup','login','bilgi','forgot-password','reset-password'];
 return '/'+path.split(/[?#]/)[0].split('/').filter(Boolean).slice(0,3).map(part=>allowed.includes(part)?part:'_').join('/');
}
