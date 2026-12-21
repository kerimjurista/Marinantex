import {prepareAttachment} from './context';
export function differences(a:string,b:string){
 function only(from:string,to:string){
 const lines=(s:string)=>s.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
 const counts=new Map<string,number>();
 for(const line of lines(to))counts.set(line,(counts.get(line)||0)+1);
 return lines(from).filter(t=>{
  const count=counts.get(t)||0;
  if(!count)return true;
  counts.set(t,count-1);
  return false;
 });
 }
 const added=only(b,a),removed=only(a,b);
 const changed=[...added,...removed].join(' ').toLocaleLowerCase('tr-TR');
 return {added,removed,check:['süre','bedel','fesih','ceza','faiz','teminat','ödeme'].filter(w=>changed.includes(w))};
}
export function redactDocument(text:string){
 return prepareAttachment(text.replace(/(?:^|\n)[ \t]*(?:açık\s+)?adres\s*[:=][^\n]+/giu,'\n[ADRES-MASKELİ]'));
}
export function calendarFile(iso:string,id:string){
 const stamp=(d:Date)=>d.toISOString().replace(/[-:]|\.\d{3}/g,'');
 const start=new Date(iso);
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lexlieu//Calendar TR//TR','BEGIN:VEVENT',
 'UID:'+id.replace(/[^a-z0-9-]/gi,'')+'@lexlieu','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),
 'DTEND:'+stamp(new Date(start.getTime()+3600000)),'SUMMARY:Takvim kaydı','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
export function historyLabels(title:string):string[]{
 return title.toLocaleLowerCase('tr-TR').split(/\s+/u).filter(s=>/^[#+]\p{L}[\p{L}\d_-]{0,29}$/u.test(s));
}
