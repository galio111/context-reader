export type Kind="daily"|"delay"|"fixed"|"context";
export type Score={day:string;kind:Kind;total:number;hits:number};
export type Check={kind:"fixed"|"context";question:string;word:string;sentence?:string;answer:string;choices:string[]};
const panel=[
 ["reluctant","不情愿的","可靠的","易变的","宽容的"],
 ["distinguish","辨别","分配","消除","限制"],
 ["subtle","微妙的","严厉的","充足的","突然的"],
 ["retain","保留","放弃","揭示","恢复"],
 ["constraint","限制条件","可能性","优先事项","共同点"],
 ["ambiguous","含义不明的","雄心勃勃的","前后一致的","显而易见的"],
 ["anticipate","预料","参加","提议","忽视"],
 ["consequence","后果","顺序","一致性","意识"]
];
export function fixedAnswer(i:number){return panel[i]?.[1];}
function shuffle(list:string[]){
 const a=list.slice();
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
export type Example={question:string;word:string;sentence:string;answer:string;pos:string};
export function nextCheck(kind:Check["kind"],examples:Example[],seen:Set<string>,today:string):Check|null{
 if(kind==="fixed"){
  const i=panel.findIndex((_,i)=>!seen.has(today+":"+i));
  if(i<0)return null;
  const [word,...options]=panel[i];
  return {kind,question:today+":"+i,word,answer:options[0],choices:shuffle(options)};
 }
 for(const {word,sentence,question,answer,pos} of examples){
  if(seen.has(question))continue;
  const wrong=[...new Set(examples.filter(e=>e.word!==word && !answer.includes(e.answer) && !e.answer.includes(answer))
    .sort((a,b)=>Number(b.pos===pos)-Number(a.pos===pos)).map(e=>e.answer))];
  if(wrong.length>=3)return {kind,question,word,sentence,answer,choices:shuffle([answer,...wrong.slice(0,3)])};
 }
 return null;
}
export function summarize(rows:Score[],kind:Kind,from:string,to:string){
 const selected=rows.filter(r=>r.kind===kind&&r.day>=from&&r.day<=to);
 const hits=selected.reduce((n,r)=>n+r.hits,0),total=selected.reduce((n,r)=>n+r.total,0);
 return {hits,total,percent:total?Math.round(100*hits/total):null};
}
