export type Kind="daily"|"delay"|"fixed"|"context";
export type Score={day:string;kind:Kind;total:number;hits:number};
export type Check={kind:"fixed"|"context";question:string;word:string;sentence?:string;pos?:string;slot:number;choices:string[]};
export type Report={today?:string;nextDayAt?:string;days:Score[];legacy:number;ready?:{ai:number;total:number}};
export function comparableScores(rows:Score[]){
 return rows.filter(row=>row.kind!=="fixed"||row.total===8);
}
export function summarize(rows:Score[],kind:Kind,from:string,to:string){
 const selected=rows.filter(r=>r.kind===kind&&r.day>=from&&r.day<=to);
 const hits=selected.reduce((n,r)=>n+r.hits,0),total=selected.reduce((n,r)=>n+r.total,0);
 return {hits,total,percent:total?Math.round(100*hits/total):null};
}

export function scoreTip(day:string,kind:Kind,score:ReturnType<typeof summarize>){
 const label=day.slice(5).replace("-"," 月 ")+" 日";
 if(!score.total)return label+" · 暂无记录";
 const partial=kind==="fixed"&&score.total<8?" · 未完成":"";
 return label+" · "+score.percent+"% · 答对 "+score.hits+"/"+score.total+partial;
}
