'use client';
import {useEffect,useState} from 'react';
import {AnswerCard} from './answer';

type Saved={id:string;title:string;text:string};
const key=(owner:string)=>'lexlieu.noblerai.documents.'+owner;
function read(owner:string):Saved[]{return JSON.parse(sessionStorage.getItem(key(owner))||'[]')}
export function saveDocument(owner:string,item:Saved){
 sessionStorage.setItem(key(owner),JSON.stringify([item,...read(owner).filter(d=>d.id!==item.id)]));
 window.dispatchEvent(new Event('noblerai-documents'));
}
export function SavedAnswers({owner}:{owner:string}){
 const [rows,set]=useState<Saved[]>([]);
 useEffect(()=>{
  function update(){try{set(read(owner))}catch{set([])}}
  update();window.addEventListener('noblerai-documents',update);
  return ()=>window.removeEventListener('noblerai-documents',update)
 },[owner]);
 return rows.length?<section className="mx-auto max-w-4xl space-y-3 rounded-xl bg-[var(--surface)] p-4">
 <h2>Noblerai belgeleri · Bu sekme</h2>
 {rows.map(row=><details key={row.id}><summary className="cursor-pointer py-2 font-semibold">{row.title}</summary>
 <AnswerCard text={row.text}/>
 <button type="button" className="my-2 rounded-lg border p-2" onClick={async()=>{await (await import('@/lib/hukuk-ai/files')).download(row.text,'docx',row.title)}}>Word indir</button>
 </details>)}</section>:null;
}
