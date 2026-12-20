// Only a server-authenticated identity can receive this exception.
export function dailyQuota(userId: string, standard: number): number | null {
  const exempt = process.env.NOBLERAI_UNLIMITED_USER_ID?.trim();
  return exempt && userId === exempt ? null : standard;
}
