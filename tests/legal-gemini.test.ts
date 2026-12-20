import {it,expect,vi} from 'vitest';
import { POST } from '@/app/api/hukuk-ai/chat/route';
import {renderAnswer} from '../lib/hukuk-ai/markdown';
it('retires the direct model route without forwarding anything',async()=>{
 const api=vi.spyOn(globalThis,'fetch');
 try {
  expect((await POST()).status).toBe(410);
  expect(api).not.toHaveBeenCalled();
 } finally {api.mockRestore();}
});
it('formats Markdown without active HTML or remote content',()=>{
 const html=renderAnswer('**Dayanak** <script>alert(1)</script> ![x](https://example.org/file)');
 expect(html).toContain('<strong>Dayanak</strong>');
 expect(html).not.toMatch(/<script|<img|<a /);
});
