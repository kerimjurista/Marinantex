// Supabase Auth verifies ownership. This never grants an office role.
export function personalMember(
  user: {
    email_confirmed_at?: string | null;
    identities?: { provider: string }[];
  } | null,
) {
  return Boolean(
    user?.email_confirmed_at &&
    user.identities?.some(({ provider }) => provider === 'google' || provider === 'email'),
  );
}
