import {isReport,reportNames,todoReport} from "./todoReports";
import "server-only";
import {experimentLog} from "./personalJournalServer";
import { watchRecords,type ActivitySummary } from "./personalWatch";
import { watchValues,wellnessFields,activityFields } from "./watchMetrics";
import { accountFetch } from "./accountStore";
import { explanationFromSync } from "./explanationSyncIdentity";
import { dayText, type JournalDay, validDay } from "./personalJournal";
import { recentSleep } from "./personalContext";
import { readPrivateTodo } from "./privateTodoStore";
import { dotTodo } from "./dotTodo";
import { isoDay, plusDays } from "@/components/todo/planner-model";
import type { StudyAnswer, StudyReview } from "@/types/study";
import type { VocabularyEntry } from "@/types/vocabulary";
import type { WordExplanation } from "@/types/reader";

export const archiveLabels = {
  ...reportNames,tasks:"待办与每日任务", completions:"逐次完成历史", events:"日程",
  reviews:"逐次背词记录", words:"生词本与收藏句", readingDays:"每天的阅读与查词证据",
  lookups:"阅读划词明细", explanations:"已同步的语境解释", dictionary:"独立词典查词历史", dictionaryEvents:"独立词典逐次查询",
  articles:"保存的英语文章", readingState:"文章阅读进度", articleNotes:"阅读笔记", documentQuestions:"阅读文档问答",
  papers:"论文目录与 DOI", paperNotes:"论文批注、摘词和问答", diary:"日记",experiment:"实验日志", sleep:"睡眠",wellness:"每日健康指标",workouts:"运动摘要"
} as const;
export type Group = keyof typeof archiveLabels;
export type DotGrant = {owner_id:string;include_sleep:boolean;include_health?:boolean;include_health_summary?:boolean};
type Row = Record<string,unknown>;
type ObjectRow<T> = {object_key:string;payload:T;updated_at:string};
type Options = {days?:number;offset?:number;limit?:number;date?:string;paper?:string;before?:string;now?:number};
export type ArchivePage = {records:unknown[];next:string|null};
export function archiveURL(section:Group,opts:Options={}) {
  const query = new URLSearchParams({section});
  if(opts.days)query.set("days",String(opts.days));
  if (opts.offset) query.set("offset",String(opts.offset));
  if (opts.date) query.set("date",opts.date);
  if (opts.paper) query.set("paper",opts.paper);
  if (opts.before) query.set("before",opts.before);
  return "/dots?"+query;
}
export function visibleGroup(group:unknown,grant:DotGrant):group is Group {
  return typeof group==="string" && Object.hasOwn(archiveLabels,group) && (group!=="sleep" || grant.include_sleep) && ((group!=="wellness" && group!=="workouts") || grant.include_health===true);
}

const ratingNames:Record<number,string>={1:"Again · 需要重学",2:"Hard · 困难",3:"Good · 记得",4:"Easy · 熟悉"};
const answerNames:Record<StudyAnswer,string>={forgot:"忘记或答错",unsure_wrong:"不确定，答错",unsure_right:"不确定，答对",remembered:"记得，答对",familiar:"熟悉，答对"};
const states=["新卡","学习中","复习中","重新学习"];
const wordFields=["word","lemma","entryKind","sentenceStudyEnabled","phonetic","partOfSpeech","basicMeaning","contextMeaning","sourceSentence","previousSentence","nextSentence","sentenceTranslation","sourceArticle","usageNote","collocation","exampleEnglish","exampleChinese","difficulty","createdAt","updatedAt"];
const payloadFields=(fields:string[])=>fields.map(k=>k+":payload->"+k).join(",");
const selection=payloadFields(wordFields);
const ownerFilter=(owner:string)=>"user_id=eq."+encodeURIComponent(owner);
const workspaceFilter=(owner:string)=>"owner_id=eq."+encodeURIComponent(owner);
const activeObjects=(owner:string,kind:string)=>ownerFilter(owner)+"&deleted_at=is.null&kind=eq."+kind;
const stampFilter=(column:string,day?:string)=>day?"&"+column+"=gte."+encodeURIComponent(day+"T00:00:00+08:00")+
  "&"+column+"=lt."+encodeURIComponent(plusDays(day,1)+"T00:00:00+08:00"):"";

async function matchingRows<T>(prefix:string,column:string,ids:string[]) {
  const unique=[...new Set(ids)];
  const result:T[]=[];
  for(let i=0;i<unique.length;i+=12) {
    const values=unique.slice(i,i+12).map(id=>JSON.stringify(id)).join(",");
    result.push(...await accountFetch<T[]>(prefix+"&"+column+"=in."+encodeURIComponent("("+values+")")));
  }
  return result;
}
async function reviewItems(owner:string,ids:string[],fields:string) {
  const cards=await matchingRows<{id:string;entry_id:string;mode:string}>("study_cards?"+ownerFilter(owner)+"&select=id,entry_id,mode","id",ids);
  const entries=await matchingRows<Partial<VocabularyEntry>&{object_key:string}>("user_data_objects?"+activeObjects(owner,"vocabulary")+"&select=object_key,"+fields,"object_key",cards.map(c=>c.entry_id));
  return {byCard:new Map(cards.map(c=>[c.id,c])),byEntry:new Map(entries.map(e=>[e.object_key,e]))};
}
async function detailedReviews(owner:string,query:string) {
  const reviews=await accountFetch<StudyReview[]>("study_reviews?"+ownerFilter(owner)+"&undone=eq.false&select=id,card_id,answer,rating,reviewed_at,active_ms,previous,next"+query);
  const {byCard,byEntry}=await reviewItems(owner,reviews.map(r=>r.card_id),selection);
  return reviews.map(r=>{
    const card=byCard.get(r.card_id), entry=card&&byEntry.get(card.entry_id);
    return {id:r.id,reviewedAt:r.reviewed_at,shanghaiDay:isoDay(Date.parse(r.reviewed_at)),cardId:r.card_id,entryId:card?.entry_id??null,
      word:entry?.word??null,entryKind:entry?.entryKind??(entry?"word":null),mode:card?.mode??null,answer:r.answer,answerMeaning:answerNames[r.answer],
      rating:r.rating,ratingMeaning:ratingNames[r.rating],activeMs:r.active_ms,
      sourceSentence:entry?.sourceSentence||null,sentenceTranslation:entry?.sentenceTranslation||null,
      meaning:entry?.contextMeaning||entry?.basicMeaning||null,sourceArticle:entry?.sourceArticle??null,
      before:r.previous,after:r.next,beforeState:states[r.previous.state],afterState:states[r.next.state],
      nextDueAtAfterThisReview:r.next.due,wordSource:entry?"目前的生词条":"原词条缺失"};
  });
}

export async function dotDayStats(owner:string,day:string) {
  const attemptsByCard=new Map<string,number>(),ratings:Record<string,number>={};
  let attempts=0,activeMs=0;
  for(let offset=0;;offset+=500) {
    const batch=await accountFetch<Pick<StudyReview,"card_id"|"rating"|"active_ms">[]>("study_reviews?"+ownerFilter(owner)+
      "&undone=eq.false&select=card_id,rating,active_ms"+stampFilter("reviewed_at",day)+"&order=reviewed_at.desc,id.asc&limit=500&offset="+offset);
    for(const r of batch){attemptsByCard.set(r.card_id,(attemptsByCard.get(r.card_id)??0)+1);attempts++;activeMs+=r.active_ms;const label=ratingNames[r.rating];ratings[label]=(ratings[label]??0)+1;}
    if(batch.length<500) break;
  }
  const {byCard,byEntry}=await reviewItems(owner,[...attemptsByCard.keys()],payloadFields(["word","entryKind"]));
  const reviewedItems=[...attemptsByCard].map(([cardId,attemptCount])=>{
    const id=byCard.get(cardId)?.entry_id,entry=id?byEntry.get(id):undefined;
    return {cardId,entryId:id??null,word:entry?.word??null,kind:entry?.entryKind??(entry?"word":null),attemptCount};
  });
  return {shanghaiDay:day,validReviewAttempts:attempts,distinctCards:reviewedItems.length,activeMs,ratings,reviewedItems};
}

export function identifyDOI(metadata:string|null, url:string|null, text:string) {
  const doi=/^10\.\d{4,9}\/[a-z0-9._;()/:+%-]+$/i;
  function clean(value:string) {
    let s=value.replace(/[.,;:]+$/g,"");
    while(s.endsWith(")") && s.split(")").length>s.split("(").length) s=s.slice(0,-1);
    return doi.test(s)?s:null;
  }
  const direct=metadata?.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"");
  if(direct && clean(direct)) return {doi:clean(direct),doiSource:"文献元数据"};
  const fromUrl=url?.match(/^https?:\/\/(?:dx\.)?doi\.org\/([^?#\s]+)/i)?.[1];
  if(fromUrl && clean(fromUrl)) return {doi:clean(fromUrl),doiSource:"原文 DOI 链接"};
  const header=text.slice(0,6000).split(/(?:^|\n)\s*(?:references|bibliography|参考文献)\s*(?:\n|$)/i)[0];
  const matches=[...header.matchAll(/(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi\s*:\s*)(10\.\d{4,9}\/[a-z0-9._;()/:+%-]+)/gi)].map(m=>clean(m[1])).filter(Boolean);
  const values=[...new Set(matches.map(v=>v!.toLowerCase()))];
  return values.length===1 ? {doi:matches[0],doiSource:"文首明确标记"} : {doi:null,doiSource:null};
}

export async function archivePage(grant:DotGrant,section:Group,options:Options={}):Promise<ArchivePage> {
  if(!visibleGroup(section,grant)) throw Error("未授权的数据组");
  const owner=grant.owner_id, offset=options.offset??0;
  const limit = options.limit ?? ({papers: 8, lookups: 12, experiment: 3} as Partial<Record<Group, number>>)[section] ?? 24;
  const date=validDay(options.date)?options.date:undefined;
  const page="&limit="+(limit+1)+"&offset="+offset;
  const objects=(kind:string,select:string,extra="")=>"user_data_objects?"+activeObjects(owner,kind)+"&select="+select+extra+"&order=updated_at.desc,object_key.asc"+page;
  let rows:unknown[];
  if(isReport(section)){
    const todo=await readPrivateTodo(owner);
    rows=todo?todoReport(todo.state,section,options.now??Date.now(),options.days).slice(offset,offset+limit+1):[];
  } else if(section==="tasks"||section==="completions"||section==="events") {
    const todo=await readPrivateTodo(owner);
    rows=todo?dotTodo(todo.state,options.now??Date.now())[section].slice(offset,offset+limit+1):[];
  } else if(section==="reviews") {
    rows=await detailedReviews(owner,stampFilter("reviewed_at",date)+"&order=reviewed_at.desc,id.asc"+page);
  } else if(section==="words") {
    rows=await accountFetch(objects("vocabulary","object_key,"+selection));
  } else if(section==="readingDays") {
    rows=await accountFetch("study_reading_days?"+ownerFilter(owner)+"&select=day,verified_seconds,active_seconds,words,articles,last_tick"+(date?"&day=eq."+date:"")+"&order=day.desc"+page);
  } else if(section==="explanations") {
    const records=await accountFetch<ObjectRow<unknown>[]>(objects("explanation","object_key,payload,updated_at"));
    rows=records.map(r=>{
      const {cacheKey,explanation}=explanationFromSync(r.object_key,r.payload);
      const e=explanation as Partial<WordExplanation>|null;
      const i=cacheKey.indexOf("::");
      return {word:e?.word??(i<0?null:cacheKey.slice(0,i)),normalizedSourceSentence:i<0?null:cacheKey.slice(i+2),
        lemma:e?.lemma,meaning:e?.contextMeaning,basicMeaning:e?.basicMeaning,sentenceTranslation:e?.sentenceTranslation,
        difficulty:e?.difficulty,usageNote:e?.usageNote,collocation:e?.collocation,cacheWrittenAt:e?.cacheUpdatedAt??null,syncedAt:r.updated_at};
    });
  } else if(section==="dictionaryEvents") {
    const events="user_data_objects?"+activeObjects(owner,"preferences")+"&object_key=like.dictionary-history-event:v1:*";
    type Event={id:string;at:string;query:string;normalizedQuery:string;observedDeletes:string[]};
    const dayFilter=date?"&payload->>at=gte."+new Date(date+"T00:00:00+08:00").toISOString()+"&payload->>at=lt."+new Date(plusDays(date,1)+"T00:00:00+08:00").toISOString():"";
    const raw=await accountFetch<ObjectRow<Event>[]>(events+"&payload->>kind=eq.query&select=payload"+dayFilter+"&order=payload->>at.desc,object_key.asc"+page);
    const batch=raw.slice(0,limit).map(r=>r.payload);
    const deletes=await matchingRows<{id:string;normalizedQuery:string}>(events+"&payload->>kind=eq.delete&select=id:payload->>id,normalizedQuery:payload->>normalizedQuery","payload->>normalizedQuery",batch.map(e=>e.normalizedQuery));
    const visible=batch.filter(e=>deletes.every(d=>d.normalizedQuery!==e.normalizedQuery || e.observedDeletes.includes(d.id)));
    return {records:visible.map(({id,at,query,normalizedQuery})=>({id,at,query,normalizedQuery})),
      next:raw.length>limit?archiveURL(section,{...options,offset:offset+limit}):null};
  } else if(section==="lookups"||section==="dictionary"||section==="articleNotes") {
    const config={lookups:["reader-lookup:v1:",["id","at","word","sentence","previousSentence","nextSentence","articleId","articleTitle","source"]],
      dictionary:["standalone-dictionary-history:",["query","normalizedQuery","lastLookedUpAt"]],
      articleNotes:["article-note:v1:",["id","articleKey","text","createdAt"]]} as const;
    const [prefix,fields]=config[section];
    const timeField=section==="lookups"?"at":section==="dictionary"?"lastLookedUpAt":"createdAt";
    // ISO UTC strings inside JSON have a single canonical format.
    const dayFilter=date?"&payload->>"+timeField+"=gte."+new Date(date+"T00:00:00+08:00").toISOString()+"&payload->>"+timeField+"=lt."+new Date(plusDays(date,1)+"T00:00:00+08:00").toISOString():"";
    const records=await accountFetch<Row[]>("user_data_objects?"+activeObjects(owner,"preferences")+"&object_key=like."+prefix+"*&select="+payloadFields([...fields])+dayFilter+"&order=payload->>"+timeField+".desc,object_key.asc"+page);
    rows=section==="dictionary"?records.map(r=>({...r,lastLookedUpAt:String(r.lastLookedUpAt).startsWith("2000-01-01")?null:r.lastLookedUpAt})):records;
  } else if(section==="articles") {
    const records=await accountFetch<(Row & {object_key:string})[]>(objects("article","object_key,"+payloadFields(["title","summary","createdAt","updatedAt","lastOpenedAt","readingProgress"])+",byline:payload->importedArticle->>byline,site:payload->importedArticle->>siteName"));
    rows=records.map(r=>({...r,full:"/dots?article="+encodeURIComponent(r.object_key)}));
  } else if(section==="documentQuestions") {
    rows=await accountFetch(objects("preferences","documentId:payload->>documentId,id:payload->turn->>id,createdAt:payload->turn->>createdAt,question:payload->turn->>question,answer:payload->turn->>answer","&object_key=like.document-question:v1:*"));
  } else if(section==="readingState") {
    rows=await accountFetch(objects("reading_state",payloadFields(["articleId","lastOpenedAt","updatedAt","readingProgress"])));
  } else if(section==="papers") {
    const records=await accountFetch<{id:string;parent:string|null;kind:string;name:string;created_at:string;text:string|null;doi:string|null;url:string|null;pages:number|null}[]>(
      "research_nodes?"+workspaceFilter(owner)+"&kind=neq.folder&select=id,parent,kind,name,created_at,text:article->>text,doi:article->>doi,url:article->>url,pages:article->document->pageCount&order=created_at.desc,id.asc"+page);
    rows=records.map(({text,url,doi,...p})=>({...p,...identifyDOI(doi,url,text??""),full:"/dots?document="+p.id,entries:archiveURL("paperNotes",{paper:p.id})}));
  } else if(section==="paperNotes") {
    const filter=options.paper?"&paper=eq."+encodeURIComponent(options.paper):"";
    const records=await accountFetch<(Row&{paper:string})[]>("research_entries?"+workspaceFilter(owner)+filter+
      "&select=id,paper,kind,created_at,text:data->>text,detail:data->>detail,sentence:data->>sentence,phonetic:data->>phonetic,entryKind:data->>entryKind,annotationType:data->>annotationType&order=created_at.desc,id.asc"+page);
    rows=records.map(r=>({...r,document:"/dots?document="+r.paper}));
  } else if(section==="experiment") {
    const log=await experimentLog(owner);
    const blocks=dayText(log).match(/[\s\S]{1,8000}/gu)??[];
    rows=blocks.slice(offset,offset+limit+1).map((text,i)=>({part:offset+i+1,parts:blocks.length,revision:log.revision,text}));
  } else if(section==="diary") {
    const docs=await accountFetch<JournalDay[]>("personal_journal_days?"+workspaceFilter(owner)+"&select=day,revision,blocks,edits,note&order=day.desc"+page);
    rows=docs.map(d=>({day:d.day,revision:d.revision,text:dayText(d).slice(0,3000),full:"/dots?day="+d.day}));
  } else if(section==="wellness"||section==="workouts"){
    const records=await watchRecords(owner,section==="wellness"?"days":"workouts",{date,offset,limit:limit+1});
    rows=records.map(r=>{
      if(section==="wellness")return {day:r.day,source:"Intervals.icu",measurements:watchValues(r.metrics,wellnessFields).filter(m=>grant.include_sleep||!/sleep/i.test(m.key))};
      const workout=r as ActivitySummary;
      return {day:r.day,startLocal:workout.start_local,sport:workout.kind,source:"Intervals.icu",measurements:watchValues(r.metrics,activityFields)};
    });
  } else {
    const sleep=await recentSleep(owner,limit+1,options.before);
    return {records:sleep.slice(0,limit),next:sleep.length>limit?archiveURL("sleep",{before:sleep[limit-1].wake_day}):null};
  }
  return {records:rows.slice(0,limit),next:rows.length>limit?archiveURL(section,{...options,offset:offset+limit}):null};
}

export async function dotDocument(owner:string,id:string,paper:boolean,part:number) {
  if(id.length>500) return null;
  const records=await accountFetch<{title:string;body:string|null;text:string|null;doi?:string;url?:string}[]>(paper
    ?"research_nodes?"+workspaceFilter(owner)+"&kind=neq.folder&id=eq."+encodeURIComponent(id)+"&select=title:name,text:article->>text,doi:article->>doi,url:article->>url&limit=1"
    :"user_data_objects?"+activeObjects(owner,"article")+"&object_key=eq."+encodeURIComponent(id)+"&select=title:payload->>title,body:payload->>body,text:payload->importedArticle->>text&limit=1");
  const row=records[0]; if(!row) return null;
  const body=row.body||row.text||"",size=12000, start=part*size;
  return {title:row.title,part:part+1,parts:Math.max(1,Math.ceil(body.length/size)),text:body.slice(start,start+size),
    ...(paper?{...identifyDOI(row.doi??null,row.url??null,body),entries:archiveURL("paperNotes",{paper:id})}:{}),
    next:start+size<body.length?"/dots?"+new URLSearchParams({[paper?"document":"article"]:id,part:String(part+1)}):null};
}
