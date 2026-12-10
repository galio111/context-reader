export type LogHit={key:string;start:number;end:number};
export type JournalSearchPage = {matches: {day:string; before:string; match:string; after:string}[]; next:string|null};
export function literalJournalPattern(query: string) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), "giu");
}
export function experimentHits(fields:{key:string;text:string}[],query:string):LogHit[]{
  if(!query.trim())return [];
  const pattern=literalJournalPattern(query);
  return fields.flatMap(({key,text})=>Array.from(text.matchAll(pattern),m=>({key,start:m.index!,end:m.index!+m[0].length})));
}
