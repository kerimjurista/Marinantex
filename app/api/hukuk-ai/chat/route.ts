// Legacy clients must reload to use the shared consent, quota and verification flow.
export async function POST() {
  return Response.json({error:'Noblerai güncellendi. Lütfen sayfayı yenileyin.'}, {status:410});
}
