import { expect, it, vi } from 'vitest';
import { PART_BYTES } from '@/lib/dashboard/document-parts';
import { readText, saveText, writePdf, readPdf, removeAttachment } from '@/lib/hukuk-ai/documents.server';

const parts = vi.hoisted(() => new Map<string,Blob[]>());
vi.mock('@/lib/dashboard/appwrite-documents', () => ({localDocuments: () => ({
  write(id:string, size:number, index:number, blob:Blob) {
    const files = parts.get(id) ?? [];
    files[index] = blob;
    parts.set(id, files);
  },
  read(id:string) { if (!parts.has(id)) throw Error(); return new Blob(parts.get(id)); },
  verify(id:string, size:number) { if (new Blob(parts.get(id)).size !== size) throw Error(); },
  remove(id:string) { parts.delete(id); },
})}));
const scope = {owner:'user', bureau:'office', thread:'chat', id:'document'};
it('eski metni yerinde okur, onaysız orijinali kabul etmez', async()=>{
  expect(await readText(scope,'Önceki')).toBe('Önceki');
  const marker = await saveText(scope,'Metin');
  expect(marker).not.toContain('Metin');
  expect(await readText(scope, marker)).toBe('Metin');
  await expect(writePdf(scope,marker,0,new Blob(['%PDF-']))).rejects.toThrow();
  await expect(readText({...scope,owner:'someone'}, marker)).rejects.toThrow();
});
it('çok parçalı PDF’yi doğrular, başka büroya açmaz ve sadece bağlı eki kaldırır', async()=>{
  const other = {...scope,id:'other'};
  const original = new Blob(['%PDF-',new Uint8Array(PART_BYTES),'%%EOF']);
  const marker = await saveText(other,'Belge',original.size);
  await expect(writePdf(other,marker,0,new Blob([new Uint8Array(PART_BYTES)]))).rejects.toThrow();
  expect(await writePdf(other,marker,0,original.slice(0, PART_BYTES))).toBe(false);
  await expect(readPdf(other,marker)).rejects.toThrow();
  expect(await writePdf(other,marker,1,original.slice(PART_BYTES))).toBe(true);
  const ready = marker.replace('pending','ready');
  await expect(readPdf({...other,bureau:'elsewhere'},ready)).rejects.toThrow();
  const result = await readPdf(other,ready);
  expect(Buffer.compare(Buffer.from(await result.arrayBuffer()),Buffer.from(await original.arrayBuffer()))).toBe(0);
  await removeAttachment(other,ready);
  await expect(readPdf(other,ready)).rejects.toThrow();
  expect(await readText(scope,await saveText(scope,'Yeni'))).toBe('Yeni');
});
