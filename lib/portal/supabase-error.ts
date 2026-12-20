export function getSupabaseErrorCode(error: unknown): string | null {
  const code = (error as { code?: string } | null | undefined)?.code;
  return typeof code === 'string' && code.length > 0 ? code : null;
}

export function isSupabaseMissingTableError(error: unknown): boolean {
  const code = getSupabaseErrorCode(error);
  return code === '42P01' || code === 'PGRST205' || code === 'PGRST204';
}

