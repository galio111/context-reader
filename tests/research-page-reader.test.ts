import assert from "node:assert/strict";
import test from "node:test";
import {acquirePdfSlot} from "../lib/documentClient";
import {createResearchPageReader} from "../lib/researchPageReader";
import {annotationType,type Entry} from "../lib/researchLibrary";

test("a remote last page opens without a first-page or whole-original request",async()=>{
  const fetchOriginal=globalThis.fetch,requests:string[]=[];
  globalThis.fetch=async(input)=>{requests.push(String(input));return new Response(new Uint8Array([1,2,3]));};
  const stub={getDocument:()=>({promise:Promise.resolve({getPage:async()=>({pageNumber:1})}),destroy:async()=>{}})};
  const reader=createResearchPageReader(stub as never,{} as never,null,"research:"+"1".repeat(64),"/private?format=pdf",13,new AbortController().signal,()=>true);
  try {
    await Promise.all([reader.reader.getPage(13),reader.reader.getPage(13)]);
    assert.deepEqual(requests,["/private?format=pdf&page=13&reading=compact"]);
    assert.equal(reader.reader.numPages,13);
    assert.match(reader.reader.thumbnailUrl!(13),/reading=thumbnail$/);
  } finally {globalThis.fetch=fetchOriginal;await reader.destroy();}
});
test("legacy underlines and textual notes retain distinct tools",()=>{
  const entry=(detail:string):Entry=>({id:"entry",kind:"note",paper:"paper",created_at:"",data:{text:"selection",detail}});
  assert.equal(annotationType(entry("")),"underline");
  assert.equal(annotationType(entry("我的说明")),"comment");
  assert.equal(annotationType({...entry(""),data:{text:"word",detail:"",annotationType:"comment"}}),"comment");
});

test("concurrent documents receive independent PDF.js module scopes and closed slots are reused", () => {
  const local = acquirePdfSlot();
  const remote = acquirePdfSlot();
  assert.notEqual(local.scope, remote.scope);
  local.release();
  const next = acquirePdfSlot();
  assert.equal(next.scope, local.scope);
  next.release();
  remote.release();
});
