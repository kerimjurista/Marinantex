const key = (s:string) => s.trim().toLocaleLowerCase('tr-TR').replace(/[.!?…]+$/u, '').replace(/\s+/gu,' ');

export function newsCopy(headline:string, text:string, source:string){
  const parts=headline.split(/\s+[–—-]\s+/u);
  while(parts.length>1 && key(parts[parts.length-1])===key(source))parts.pop();
  while(parts.length>1 && key(parts[0])===key(source))parts.shift();
  const title = parts.join(' – ').trim() || source;
  const seen = new Set([key(title),key(headline),key(source),key('Kaynak kurum: '+source)]);
  const sentences = text.split(/(?<=[.!?…])\s+/u).filter(sentence=>{
    const id=key(sentence);
    if(!id || seen.has(id))return false;
    seen.add(id);
    return true;
  });
  return {title,summary:sentences.join(' ').trim() || 'Ayrıntılar için kaynak metni açın.'};
}
