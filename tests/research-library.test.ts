import { strict as assert } from "node:assert";
import test from "node:test";
import { breadcrumbs,defaults,validSettings,researchEvidence,type ResearchNode } from "../lib/researchLibrary";
import type {ImportedArticle} from "../types/article";
test("folder ancestry keeps nested destinations distinct and handles stale parent IDs",()=>{
 const node=(id:string,parent:string|null):ResearchNode=>({id,parent,kind:"folder",name:id,created_at:""});
 assert.deepEqual(breadcrumbs([node("a",null),node("b","a")],"b").map(n=>n.id),["a","b"]);
 assert.deepEqual(breadcrumbs([],"missing"),[]);
});
test("shortcut and editable suggestions are bounded; removing all suggestions is valid",()=>{
 assert.ok(validSettings(defaults));assert.ok(validSettings({shortcut:"Meta",questions:[]}));
 assert.equal(validSettings({shortcut:"Enter",questions:[]}),false);
 assert.equal(validSettings({shortcut:"Control",questions:[" "]}),false);
});
test("a methods question in Chinese retrieves English evidence deep in a long paper",()=>{
 const article:ImportedArticle={title:"Paper",url:"",siteName:"PDF",text:"",blocks:Array.from({length:900},(_,i)=>({id:"doc-p"+(i+1)+"-b0",type:"paragraph",text:"Background. ".repeat(30)}))};
 article.blocks[527].text="Experimental characterization used a calibrated spectroscope.";
 const selected=researchEvidence(article,"作者做了什么测试？","");
 assert.ok(selected.some(b=>b.id==="doc-p528-b0"));assert.ok(selected.length<=240);
 assert.ok(selected.reduce((n,b)=>n+b.text.length,0)<=60000);
 assert.deepEqual(researchEvidence({...article,blocks:article.blocks.slice(0,2)},"","").length,2);
});
