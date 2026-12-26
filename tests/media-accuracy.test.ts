import test from "node:test";
import assert from "node:assert/strict";
import {insertJournalPicture,removeJournalPicture} from "../lib/journalPicture";
import {emptyDay,journalCounts} from "../lib/personalJournal";
import {openJournalVisit,hasJournalVisit} from "../lib/journalVisits";
import {summarize,nextCheck} from "../lib/studyAccuracy";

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
test("weighted totals, missing values and fixed check exhaustion",async()=>{
 const day="2026-12-25";
 assert.equal(summarize([],"delay",day,day).percent,null);
 assert.equal(summarize([{day,kind:"daily",total:1,hits:0},{day:"2026-12-26",kind:"daily",total:9,hits:9}],"daily",day,"2026-12-26").percent,90);
 const seen=new Set<string>();
 for(let i=0;i<8;i++){
  const check=await nextCheck("fixed",[],seen,day);
  assert.ok(check?.choices.includes(check.answer));seen.add(check!.question);
 }
 assert.equal(await nextCheck("fixed",[],seen,day),null);
});

test("context quiz discards answered examples and never duplicates the right choice",()=>{
 const examples=["树枝","上升","依赖","季节","上升","树枝的末端"].map((answer,i)=>({
   question:String(i),word:"word"+i,answer,pos:"n",sentence:"Example "+i
 }));
 const check=nextCheck("context",examples,new Set(["0"]),"2026-12-26");
 assert.equal(check?.question,"1");
 assert.equal(check?.answer,"上升");
 assert.equal(new Set(check?.choices).size,4);
 assert.equal(nextCheck("context",examples.slice(0,2),new Set(),"2026-12-26"),null);
});
