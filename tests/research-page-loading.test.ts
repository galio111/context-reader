import assert from "node:assert/strict";
import test from "node:test";
import { createPageReader } from "../lib/documentPageReader";

test("the prefetched first-page preview cannot replace the full resolution first page",async()=>{
  const preview=Uint8Array.of(1).buffer, original=Uint8Array.of(2).buffer;
  const inputs:number[]=[],requests:string[]=[];
  const library={getDocument:({data}:{data:ArrayBuffer})=>{
    inputs.push(new Uint8Array(data)[0]);
    return {promise:Promise.resolve({getPage:async()=>({})}),destroy:async()=>{}};
  }};
  const previous=globalThis.fetch;
  globalThis.fetch=async input=>{requests.push(String(input));return new Response(original);};
  try{
    const {reader,destroy}=createPageReader(library as never,{} as never,null,"paper","/original?format=pdf",3,new AbortController().signal,Promise.resolve(preview));
    await reader.getPage(1);
    await reader.getFullPage!(1);
    await destroy();
    assert.deepEqual(inputs,[1,2]);
    assert.deepEqual(requests,["/original?format=pdf&page=1"]);
  }finally{globalThis.fetch=previous;}
});
