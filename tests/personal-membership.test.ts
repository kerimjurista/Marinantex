import {beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({bot:vi.fn(),otp:vi.fn(),oauth:vi.fn()}));
vi.mock('@/lib/security/bot-check',()=>({botCheck:s.bot}));
vi.mock('@/lib/security/rate-limit',()=>({checkDistributedRateLimit:async()=>({allowed:true})}));
vi.mock('next/headers',()=>({headers:async()=>new Headers({origin:'https://lexlieu.vercel.app'})}));
vi.mock('@/utils/supabase/admin',()=>({createAdminClient:()=>{throw Error('No bureau access')}}));
vi.mock('@/utils/supabase/server',()=>({createClient:async()=>({auth:{signInWithOtp:s.otp,signInWithOAuth:s.oauth}})}));
vi.mock('@/lib/portal/session',()=>({}));
import {joinPersonal} from '@/app/(auth)/actions';
beforeEach(()=>{vi.clearAllMocks();s.bot.mockResolvedValue(true)});
it('starts Google OAuth without an email or a Turnstile token',async()=>{
 s.bot.mockResolvedValue(false);
 s.oauth.mockResolvedValue({data:{url:'https://example.org/auth'},error:null});
 expect((await joinPersonal('google','','','/')).kind).toBe('oauth');
 expect(s.bot).not.toHaveBeenCalled();
 expect(s.otp).not.toHaveBeenCalled();
});
it.each(['email'] as const)('rejects invalid Turnstile before %s',async method=>{
 s.bot.mockResolvedValue(false);
 expect((await joinPersonal(method,'test@example.org','invalid','/')).kind).toBe('blocked');
 expect(s.bot).toHaveBeenCalledWith('invalid','signup');
 expect(s.otp).not.toHaveBeenCalled();expect(s.oauth).not.toHaveBeenCalled();
});
it('allows a new email account without a role and refuses external redirects',async()=>{
 s.otp.mockResolvedValue({error:null});
 expect((await joinPersonal('email','test@example.org','proof','//foreign.example')).kind).toBe('sent');
 expect(s.otp).toHaveBeenCalledWith({email:'test@example.org',options:{shouldCreateUser:true,emailRedirectTo:'https://lexlieu.vercel.app/auth/callback'}});
});
it('returns new members to the page they came from',async()=>{
 s.otp.mockResolvedValue({error:null});
 await joinPersonal('email','test@example.org','proof','/tools/arac-sihirbazi/pdf-birlestir');
 const back=new URL(s.otp.mock.calls[0][0].options.emailRedirectTo);
 expect(back.searchParams.get('next')).toBe('/tools/arac-sihirbazi/pdf-birlestir');
});
it('reports failed delivery',async()=>{
 s.otp.mockResolvedValue({error:{status:429}});
 expect((await joinPersonal('email','test@example.org','proof','/')).kind).toBe('error');
});
