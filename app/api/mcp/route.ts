import { handle } from '@/lib/mcp/server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { extractRequestIp } from '@/lib/security/request-ip';

export const runtime = 'nodejs';

// Claude ve ChatGPT bütün kullanıcıları için aynı sunucu adreslerinden bağlanır; sınır bu yüzden geniştir.
const allowed = async (request: Request) =>
  (await checkDistributedRateLimit({ key: extractRequestIp(request), limit: 300, windowMs: 60_000, prefix: 'noblerai:mcp' })).allowed;
const answer = (request: Request) => handle(request, () => allowed(request));
export { answer as DELETE, answer as GET, answer as POST };
