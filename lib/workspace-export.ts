export function csv(rows: string[][]){
 return '\uFEFF'+rows.map(row=>row.map(cell=>{
  const text=String(cell||'');
  return '"'+(/^[\s\u0000-\u001f]*[=+@-]/u.test(text)?"'":'')+text.replaceAll('"','""')+'"';
 }).join(';')).join('\r\n');
}
