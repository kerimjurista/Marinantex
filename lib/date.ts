export const timeZone = 'Europe/Istanbul';
const keyFormat = new Intl.DateTimeFormat('sv-SE', {timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const display = new Intl.DateTimeFormat('tr-TR', {timeZone,day:'2-digit',month:'2-digit',year:'numeric'});
export function istanbulDate(value:Date|string){
  if(value instanceof Date)return value;
  if(/^\d{4}-\d\d-\d\d$/.test(value))return new Date(value+'T12:00:00+03:00');
  if(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(value))return new Date(value+'+03:00');
  return new Date(value);
}
export function todayKey(value:Date|string=new Date()){
 const d=istanbulDate(value);
 return Number.isFinite(d.getTime())?keyFormat.format(d):'';
}
export function formatDateTR(value:Date|string){
 const d=istanbulDate(value);
 return Number.isFinite(d.getTime())?display.format(d):'—';
}
// "Bugün", "Dün", "3 gün önce"; 30 günden eski kayıtlarda tam tarih. Gün farkı İstanbul takvimine göredir.
export function relativeDayTR(value:Date|string,now:Date|string=new Date()){
 const day=todayKey(value),today=todayKey(now);
 if(!day||!today)return '—';
 const days=Math.round((Date.parse(today)-Date.parse(day))/86400000);
 if(days===0)return 'Bugün';
 if(days===1)return 'Dün';
 return days>1&&days<=30?days+' gün önce':formatDateTR(value);
}
export function calendarLabel(key:string){
 return istanbulDate(key).toLocaleDateString('tr-TR',{timeZone,weekday:'long',year:'numeric',month:'long',day:'numeric'});
}
export function calendarDates(when:string,allDay:boolean){
 const d=istanbulDate(when);
 if(allDay){
  const start=todayKey(d);
  const end=todayKey(new Date(istanbulDate(start).getTime()+86400000));
  return (start+'/'+end).replaceAll('-','');
 }
 const stamp=(v:Date)=>v.toISOString().replace(/-|:|\.\d{3}/g,'');
 return stamp(d)+'/'+stamp(new Date(d.getTime()+3600000));
}
