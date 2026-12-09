export type LogHit={key:string;start:number;end:number};
export function experimentHits(fields:{key:string;text:string}[],query:string):LogHit[]{
  if(!query.trim())return [];
  const escape=query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const pattern=new RegExp(escape,"giu");
  return fields.flatMap(({key,text})=>Array.from(text.matchAll(pattern),m=>({key,start:m.index!,end:m.index!+m[0].length})));
}
