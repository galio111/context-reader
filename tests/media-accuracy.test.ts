import test from "node:test";
import assert from "node:assert/strict";
import {insertJournalPicture,removeJournalPicture} from "../lib/journalPicture";
import {emptyDay,journalCounts} from "../lib/personalJournal";
import {openJournalVisit,hasJournalVisit} from "../lib/journalVisits";
import {summarize,comparableScores} from "../lib/studyAccuracy";

import JSZip from "jszip";
import sharp from "sharp";
test("remove one duplicate without affecting the other Word drawing or note",async()=>{
 const img=await sharp({create:{width:10,height:10,channels:3,background:"green"}}).jpeg().toBuffer();
 const doc={...emptyDay("2026-12-26"),note:"测试。 word"};
 const a=await insertJournalPicture(doc,null,img,10,10,"note",2);
 const b=await insertJournalPicture({...doc,...a},a.word,img,10,10,"note",0);
 const first=b.blocks.find(v=>v.kind==="image")!;
 const c=await removeJournalPicture({...doc,...b},b.word,first.id);
 assert.deepEqual(journalCounts({...doc,...c}),{words:6,images:1});
 const zip=await JSZip.loadAsync(c.word);
 assert.equal((await zip.file("word/document.xml")!.async("string")).match(/<a:blip /g)?.length,1);
 assert.ok(zip.file("word/media/cr-"+a.digest+".jpeg"));
 const d=await removeJournalPicture({...doc,...c},c.word,c.blocks.find(v=>v.kind==="image")!.id);
 assert.equal((await JSZip.loadAsync(d.word)).file("word/media/cr-"+a.digest+".jpeg"),null);
});
test("visit expires after five minutes",t=>{
 t.mock.timers.enable({apis:["Date"],now:1});
 const key=openJournalVisit("a");t.mock.timers.tick(300001);assert.equal(hasJournalVisit("a",key),false);
});
test("weighted totals, missing values and incomplete tests",async()=>{
 const day="2026-12-25";
 assert.equal(summarize([],"delay",day,day).percent,null);
 assert.equal(summarize([{day,kind:"daily",total:1,hits:0},{day:"2026-12-26",kind:"daily",total:9,hits:9}],"daily",day,"2026-12-26").percent,90);
 const rows=comparableScores([{day,kind:"fixed",total:7,hits:7},{day,kind:"fixed",total:8,hits:5},{day,kind:"context",total:1,hits:0}]);
 assert.equal(summarize(rows,"fixed",day,day).total,8);
 assert.equal(summarize(rows,"context",day,day).percent,0);
});

test("all charts distinguish zero, missing and incomplete attempts at the learning-day boundary",async()=>{
 const {scoreTip}=await import("../lib/studyAccuracy");
 const {shanghaiDay}=await import("../lib/studyScheduler");
 const day=shanghaiDay(new Date("2026-12-27T00:04:20+08:00"));
 assert.equal(day,"2026-12-26");
 assert.equal(shanghaiDay(new Date("2026-12-27T01:00:00+08:00")),"2026-12-27");
 for(const kind of ["daily","fixed","delay","context"] as const){
  const score=summarize([{kind,day,total:8,hits:8}],kind,day,day);
  assert.equal(scoreTip(day,kind,score),"12 月 26 日 · 100% · "+(kind==="context"?"达标":"答对")+" 8/8");
  assert.match(scoreTip(day,kind,summarize([],kind,day,day)),/暂无记录/);
  assert.match(scoreTip(day,kind,{hits:0,total:1,percent:0}),/0% · (答对|达标) 0\/1/);
 }
 assert.match(scoreTip(day,"fixed",{hits:2,total:3,percent:67}),/未完成/);
});
test("assisted reading and independent four-level self ratings stay separate",async()=>{
 const {readingBreakdown}=await import("../lib/studyAccuracy");
 const day="2026-12-26";
 assert.deepEqual(readingBreakdown([{day,grade:3,n:2,assisted:false},{day,grade:4,n:3,assisted:true},{day,grade:1,n:2,assisted:true}],day),
 {counts:[0,0,2,0],assisted:5,helpedHits:3});
});
