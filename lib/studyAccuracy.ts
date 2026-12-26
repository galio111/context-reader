export type Kind="daily"|"delay"|"fixed"|"context";
export type Score={day:string;kind:Kind;total:number;hits:number};
export type Check={kind:"fixed"|"context";question:string;word:string;sentence?:string;pos?:string;slot:number;choices:string[];prompt?:string;grade?:number;assisted?:boolean;reference?:{translation:string;meaning:string;reasoning:string}};
export type Report={recheck?:{id:string;word:string;meaning:string};levels?:{day:string;assisted:boolean;grade:number;n:number}[];today?:string;nextDayAt?:string;days:Score[];legacy:number;ready?:{ai:number;total:number}};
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
 return label+" · "+score.percent+(kind==="context"?"% · 达标 ":"% · 答对 ")+score.hits+"/"+score.total+partial;
}

export const comprehensionGrades=[
 ["没读懂","主旨或关键关系判断错了"],
 ["只懂局部","认出部分词句，没串起逻辑"],
 ["基本理解","主旨和关键关系正确，遗漏细节"],
 ["完全理解","主旨、逻辑和关键细节都对"]
];
export function readingBreakdown(levels:Report["levels"],day:string){
 const counts=[0,0,0,0];let assisted=0,helpedHits=0;
 for(const r of levels??[]){
  if(r.day!==day)continue;
  if(!r.assisted)counts[r.grade-1]+=r.n;
  else{assisted+=r.n;if(r.grade>=3)helpedHits+=r.n;}
 }
 return {counts,assisted,helpedHits};
}
