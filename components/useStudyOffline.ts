"use client";
import {useCallback,useEffect,useRef} from "react";
import type {StudyAnswer,StudySnapshot} from "@/types/study";
import {updateStudyLocalRecord} from "@/lib/studyOfflineStore";
import {acknowledgeStudyEvent,canUndoStudy,localReceipt,projectStudyRecord,type StudyLocalEvent,type StudyLocalRecord,type StudyLocalAck} from "@/lib/studyOffline";

type RefreshResult = {unchanged:true;revision:string} | (Omit<StudySnapshot,"entries"> & {
  entries:StudySnapshot["entries"]|null;revision?:string;entryRevision?:string;
});

export function useStudyOffline(owner:string,network:<T>(body?:unknown)=>Promise<T>,accept:(s:StudySnapshot)=>void,active=true){
  const current=useRef<StudyLocalRecord|null>(null),alive=useRef(true),draining=useRef<Promise<void>|null>(null);
  const refreshing=useRef(false),refreshedAt=useRef(0);
  const refreshAfter=useRef(0),refreshFailures=useRef(0),visible=useRef(active);
  visible.current=active;
  const callbacks=useRef({network,accept});callbacks.current={network,accept};
  const drainRef=useRef<()=>Promise<void>>(async()=>{});
  const publish=(r:StudyLocalRecord)=>{current.current=r;if(alive.current)callbacks.current.accept(projectStudyRecord(r));};
  const drain=useCallback(async()=>{
    if(draining.current)return draining.current;
    if(!alive.current||!current.current||!navigator.onLine)return;
    const upload=async()=>{
      while(alive.current){
        const record=await updateStudyLocalRecord(owner,r=>r);if(!record)return;
        const event=record.events[0];if(!event)return;
        const response=await callbacks.current.network<{ack:StudyLocalAck}>({op:"local_event",event});
        if(response.ack?.id!==event.id||!Number.isFinite(Date.parse(response.ack.serverNow)))throw new Error("Invalid study acknowledgement");
        const merged=await updateStudyLocalRecord(owner,r=>r?acknowledgeStudyEvent(r,response.ack):null);
        if(merged)publish(merged);
      }
    };
    draining.current=upload().catch(()=>{/* Pending answers retry on reconnection. */});
    try{await draining.current;}finally{draining.current=null;}
  },[owner]);
  drainRef.current=drain;
  const refresh=useCallback(async()=>{
    if(!owner||!alive.current||!visible.current||refreshing.current||Date.now()<refreshAfter.current||!navigator.onLine||typeof indexedDB==="undefined")return;
    refreshing.current=true;
    try{
      const pendingUpload=draining.current;
      let before=await updateStudyLocalRecord(owner,r=>r);
      if(!before)return;
      if(before.events.length){
        current.current=before;
        await (pendingUpload??drainRef.current());
        before=await updateStudyLocalRecord(owner,r=>r);
        if(!before||before.events.length)return;
      }
      // An empty cache or another uploader must not consume the first foreground check.
      refreshAfter.current=Date.now()+10000;
      const baseTime=before.base.serverNow;
      const response=await callbacks.current.network<RefreshResult>({
        op:"local_refresh", knownRevision:before.revision??"", knownEntryRevision:before.entryRevision,
      });
      if("unchanged" in response){
        if(!before.revision||before.revision!==response.revision)throw new Error("学习版本不一致");
        // Another tab may already have downloaded this revision into our shared database.
        if(current.current?.base.serverNow!==before.base.serverNow){
          const latest=await updateStudyLocalRecord(owner,r=>r);
          if(latest)publish(latest);
        }
        refreshedAt.current=Date.now();refreshFailures.current=0;return;
      }
      const {revision,entryRevision,entries,...fields}=response;
      if(entries===null&&(!before.entryRevision||before.entryRevision!==entryRevision))throw new Error("词库版本不一致");
      const seed={...fields,entries:entries??before.base.entries};
      if(!alive.current)return;
      let applied=false;
      const merged=await updateStudyLocalRecord(owner,r=>{
        // Local answers and acknowledgements during this request win.
        // Retry later without replacing an unacknowledged answer.
        if(!r||r.events.length||r.base.serverNow!==baseTime||Date.parse(seed.serverNow)<Date.parse(r.base.serverNow))return r;
        applied=true;return {...r,base:seed,revision,entryRevision,clockOffset:Date.parse(seed.serverNow)-Date.now()};
      });
      if(applied&&merged){refreshedAt.current=Date.now();publish(merged);}
      refreshFailures.current=0;
    }catch(error){
      // A rejected revision probe must not become a tight background retry loop.
      // Preserve the local base/journal and honor the server's Retry-After.
      const delay=Math.min(60000,10000*2**Math.min(refreshFailures.current++,3));
      const retryAfter=(error as {retryAfterMs?:number})?.retryAfterMs;
      refreshAfter.current=Date.now()+Math.max(delay,Number.isFinite(retryAfter)?retryAfter!:0);
    }
    finally{refreshing.current=false;}
  },[owner]);
  useEffect(()=>{
    alive.current=true;
    const resume=()=>{void drainRef.current();};
    const timer=setInterval(resume,15000);window.addEventListener("online",resume);
    return()=>{alive.current=false;clearInterval(timer);window.removeEventListener("online",resume);};
  },[owner]);
  useEffect(()=>{
    if(!active)return;
    const check=()=>{if(document.visibilityState==="visible")void refresh();};
    check();
    const timer=setInterval(check,10000);
    window.addEventListener("focus",check);window.addEventListener("online",check);
    document.addEventListener("visibilitychange",check);
    return()=>{clearInterval(timer);window.removeEventListener("focus",check);window.removeEventListener("online",check);document.removeEventListener("visibilitychange",check);};
  },[active,refresh]);
  const api=useCallback(async<T,>(body?:unknown):Promise<T>=>{
    const b=body as Record<string,unknown>|undefined,op=b?.op;
    if(typeof indexedDB==="undefined")return callbacks.current.network<T>(body);
    if(op==="present"&&current.current?.base.offlinePermit)return {token:crypto.randomUUID()} as T;
    const mutation=op==="review"||op==="undo"||op==="settings"||op==="visit";
    let record=mutation&&current.current?current.current:await updateStudyLocalRecord(owner,r=>r);
    if(!record){
      const response=await callbacks.current.network<T>(body);
      const seed=response as StudySnapshot & {entryRevision?:string};
      if(seed?.offlinePermit&&Array.isArray(seed.cards)){
        record=await updateStudyLocalRecord(owner,r=>r??{owner,base:seed,entryRevision:seed.entryRevision,events:[],clockOffset:Date.parse(seed.serverNow)-Date.now()});current.current=record;
      }
      return response;
    }
    current.current=record;
    if(!op||op==="start"||op==="prepare"){
      // Return local state immediately. A background refresh may replace only
      // the base, never the unsent journal or the learner's displayed question.
      if(Date.now()-refreshedAt.current>=1000)void refresh();
      return projectStudyRecord(record) as T;
    }
    if(op==="present")return {token:crypto.randomUUID()} as T;
    if(mutation){
      let projected:StudySnapshot|undefined;
      const event:StudyLocalEvent={id:op==="review"?String(b!.id):crypto.randomUUID(),at:new Date(Date.now()+(record.clockOffset??0)).toISOString(),permit:record.base.offlinePermit!,
        ...(op==="review"?{kind:"review" as const,cardId:String(b!.cardId),answer:b!.answer as StudyAnswer,activeMs:Number(b!.activeMs)}:
          op==="visit"?{kind:"visit" as const}:op==="undo"?{kind:"undo" as const,reviewId:String(b!.id)}:{kind:"settings" as const,settings:b!.settings as Partial<StudySnapshot["settings"]>})};
      record=await updateStudyLocalRecord(owner,r=>{
        if(!r)throw new Error("本机学习记录无法读取，请重新打开。");
        const view=projectStudyRecord(r);
        if(event.kind==="undo"&&!canUndoStudy(view,event.reviewId,new Date(event.at)))throw new Error("这次作答已无法撤回。");
        if(event.kind==="review"&&!view.cards.some(c=>c.id===event.cardId&&!c.suspended))throw new Error("这个词已移除。");
        if(event.kind==="review"&&!r.events.some(e=>e.id===event.id)&&!r.base.reviews.some(e=>e.id===event.id)&&!view.today?.card_ids.includes(event.cardId))throw new Error("这个词不在今天的学习安排里。");
        const next={...r,events:r.events.some(e=>e.id===event.id)||r.base.reviews.some(e=>e.id===event.id)?r.events:[...r.events,event]};
        projected=projectStudyRecord(next);return next;
      });
      current.current=record;
      const snapshot=projected!;
      if(alive.current)callbacks.current.accept(snapshot);
      // The local durable acknowledgement is distinct from server credit.
      void drainRef.current();
      return (op==="review"?{saved:true,id:event.id,receipt:localReceipt(snapshot,event.id)}:snapshot) as T;
    }
    await drainRef.current();
    const response=await callbacks.current.network<T>(body);
    const envelope=response as {snapshot?:StudySnapshot};
    const seed=envelope?.snapshot??response as StudySnapshot;
    if(seed?.offlinePermit&&Array.isArray(seed.cards)){
      const merged=await updateStudyLocalRecord(owner,r=>r?{...r,base:seed,revision:undefined,entryRevision:undefined}:null);
      if(merged){current.current=merged;const projected=projectStudyRecord(merged);return (envelope.snapshot?{...envelope,snapshot:projected}:projected) as T;}
    }
    return response;
  },[owner,refresh]);
  return {api};
}
