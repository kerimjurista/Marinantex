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
// RFC 5545: özel karakterler kaçırılır, 75 baytı aşan satır bölünür.
const calendarLine=(name:string,text:string)=>{
 const line=name+':'+text.replace(/[\\;,]/g,c=>'\\'+c).replace(/\s+/g,' ').trim();
 const parts:string[]=[];let part='',size=0;
 for(const char of line){
  const bytes=new TextEncoder().encode(char).length;
  if(size+bytes>74){parts.push(part);part='';size=0;}
  part+=char;size+=bytes;
 }
 return [...parts,part].join('\r\n ');
};
export function calendarFile(iso:string,id:string,title='',caseTitle=''){
 const stamp=(d:Date)=>d.toISOString().replace(/[-:]|\.\d{3}/g,'');
 const start=new Date(iso);
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lexlieu//Calendar TR//TR','BEGIN:VEVENT',
 'UID:'+id.replace(/[^a-z0-9-]/gi,'')+'@lexlieu','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),
 'DTEND:'+stamp(new Date(start.getTime()+3600000)),calendarLine('SUMMARY',title.trim()||'Takvim kaydı'),...(caseTitle?[calendarLine('DESCRIPTION','Dosya: '+caseTitle)]:[]),'END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
export function historyLabels(title:string):string[]{
 return title.toLocaleLowerCase('tr-TR').split(/\s+/u).filter(s=>/^[#+]\p{L}[\p{L}\d_-]{0,29}$/u.test(s));
}
const clock=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'});
const dayMonth=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'short'});
const withYear=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'short',year:'numeric'});
const isoDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'});
/** Geçmiş satırındaki tarih: bugün saat, dün "Dün", daha eskisi "27 Ara"; bir yıla yaklaşan kayıtta yıl da yazılır. */
export function threadDate(iso:string,now=new Date()):string{
 const date=new Date(iso);
 const age=(Date.parse(isoDay.format(now))-Date.parse(isoDay.format(date)))/86400000;
 return age<1?clock.format(date):age<2?'Dün':(age<330?dayMonth:withYear).format(date);
}
