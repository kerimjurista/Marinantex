import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { SHORT_SESSION, isShortSession, sessionOptions } from '@/lib/auth/remember';
import { clientEnv } from '@/lib/config/env.client';

const supabaseUrl = clientEnv.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function createClient() {
  if (!supabaseUrl) {
    throw new Error('Missing environment variable: NEXT_PUBLIC_SUPABASE_URL');
  }

  if (!supabaseAnonKey) {
    throw new Error('Missing environment variable: NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => (typeof document === 'undefined' ? [] : parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? '' }))),
      setAll(cookiesToSet) {
        if (typeof document === 'undefined') return;
        const short = parseCookieHeader(document.cookie).some(({ name, value }) => name === SHORT_SESSION && isShortSession(value));
        cookiesToSet.forEach(({ name, value, options }) => {
          document.cookie = serializeCookieHeader(name, value, sessionOptions(short, name, options));
        });
      },
    },
  });
}
