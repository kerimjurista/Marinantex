import {requiresAIChallenge} from '@/lib/hukuk-ai/challenge';
export function GET(req:Request){
 const cookie=req.headers.get('cookie')?.match(/(?:^|;\s*)noblerai-check=(\d+)\./);
 return Response.json({required:requiresAIChallenge() && !(Number(cookie?.[1])>Date.now())},{headers:{'cache-control':'private,no-store'}});
}
