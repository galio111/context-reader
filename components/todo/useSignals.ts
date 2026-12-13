"use client";
import {useEffect,useState} from "react";
import {applySignals,type Signals} from "./planning";
import type {TodoData} from "./planner-model";
import type {Change} from "./useTodoStore";
export function useSignals(s:TodoData|undefined,today:string,mutate:(c:Change)=>Promise<void>){
 const [result,set]=useState<Signals>();
 const key=JSON.stringify([s?.settings.sleepHint,s?.tasks.filter(t=>t.daily&&t.habit?.signal).map(t=>[t.id,t.habit])]);
 const enabled=!!(s?.settings.sleepHint||s?.tasks.some(t=>t.daily&&t.habit?.signal));
 useEffect(()=>{
   if(!enabled)return;
   const controller=new AbortController();
   let busy=false;
   async function refresh(){
     if(busy||document.hidden)return;
     busy=true;
     try{
       const r=await fetch("/api/todo/signals",{cache:"no-store",signal:controller.signal});
       if(!r.ok)throw Error();
       const data:Signals=await r.json();
       if(controller.signal.aborted||data.day!==today)return;
       set(data);await mutate(v=>applySignals(v,data,Date.now()));
     }catch{if(!controller.signal.aborted)set(undefined)}
     finally{busy=false}
   }
   void refresh();
   const timer=setInterval(refresh,120000);
   document.addEventListener("visibilitychange",refresh);
   return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
 },[enabled,key,today,mutate]);
 return enabled&&result?.day===today?result:undefined;
}
