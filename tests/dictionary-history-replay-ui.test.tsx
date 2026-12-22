import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import ts from "typescript";
import * as React from "react";
import {JSDOM} from "jsdom";
import {IDBFactory} from "fake-indexeddb";
import * as learning from "../lib/learningStorage";
import * as history from "../lib/standaloneDictionaryHistory";
import * as cache from "../lib/standaloneDictionaryCache";
import * as snapshots from "../lib/dictionaryResultSnapshot";
import * as events from "../lib/accountEvents";
import * as stream from "../lib/dictionaryStream";
import * as spelling from "../lib/dictionarySpelling";
import * as pronunciation from "../lib/dictionaryPronunciation";
import {requiresCurrentFormPhonetic} from "../lib/pronunciation";

test("a completed new lookup replays after remount with no model/quota request; partial and missing histories cannot auto-generate",async()=>{
  const dom=new JSDOM("",{url:"https://context-reader.com"});
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,CustomEvent:dom.window.CustomEvent,StorageEvent:dom.window.StorageEvent,IS_REACT_ACT_ENVIRONMENT:true}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  Object.defineProperty(dom.window,"indexedDB",{value:new IDBFactory()});
  const source=readFileSync(new URL("../components/BookDictionary.tsx",import.meta.url),"utf8");
  const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
  const modules:Record<string,unknown>={"react":React,
    "./LearningLookup": { default: () => null },
    "./LoadingStatus":{LoadingStatus:({children}:{children:React.ReactNode})=><span role="status">{children}</span>},
    "@/lib/accountUsageNavigation":{openAccountUsage(){},isQuotaMessage(){return false;}},
    "@/components/PronunciationButtons":{PronunciationButtons:()=>null},
    "@/components/AccountProvider":{useAccount:()=>({loading:false,account:{profile:null},localAccount:null})},
    "@/components/ClearableField":{default:({children}:{children:React.ReactNode})=><div>{children}</div>},
    "@/lib/learningStorage":learning,"@/lib/accountEvents":events,"@/lib/dictionaryStream":stream,
    "@/lib/dictionarySpelling":spelling,"@/lib/standaloneDictionaryCache":cache,
    "@/lib/dictionaryResultSnapshot":snapshots,"@/lib/standaloneDictionaryHistory":history,
    "@/lib/dictionaryPronunciation":pronunciation,"@/lib/pronunciation":{requiresCurrentFormPhonetic},
    "@/lib/lookupCancellationClient":{notifyLookupCancellation(){}},
    "@/lib/clientErrorReporting":{validateStandaloneDictionaryInput(){return "";},describeCaughtRequestError:()=>"",describeApiFailure:()=>""},
    "./BookDictionary.module.css":{default:{}},
  };
  const context={exports:{},React,require:(key:string)=>{if(!(key in modules))throw Error(key);return modules[key];},
    window:dom.window,StorageEvent:dom.window.StorageEvent,AbortController,TextDecoder,crypto,
    ResizeObserver:class{observe(){}disconnect(){}},console,fetch:(...args:Parameters<typeof fetch>)=>globalThis.fetch(...args)};
  const Component=runInNewContext(output+"\nexports.BookDictionary",context) as React.ComponentType;
  const originalFetch=globalThis.fetch,calls:string[]=[];
  let complete=true;
  globalThis.fetch=async(input,init)=>{
    calls.push(String(input));
    if(String(input).includes("dictionary-history"))return Response.json({dictionary:null},{status:404});
    assert.equal(init?.method,"POST");
    const query=JSON.parse(String(init?.body)).query;
    return new Response([
      JSON.stringify({type:"head",query,lemma:query,direction:"en_to_cn",inputStatus:"valid"}),
      JSON.stringify({type:"usage",essence:"把东西留住。",value:"原本有的东西，过一段时间还留得住。"}),
      JSON.stringify({type:"sense",partOfSpeech:"noun",meaning:"完整释义",patterns:["water retention","heat retention"],usageNote:"water retention → 水分留在体内",exampleEnglish:"The full example.",exampleChinese:"完整例句",additionalExamples:[{exampleEnglish:"The full example.",exampleChinese:"重复例句"},{exampleEnglish:"Oats aid water retention in the soil.",exampleChinese:"燕麦有助于土壤保水。"},{exampleEnglish:"The lid improves heat retention.",exampleChinese:"盖子有助于保温。"},{exampleEnglish:"An unneeded fourth example.",exampleChinese:"超出上限"}]}),
      JSON.stringify({type:"sense",partOfSpeech:"noun",meaning:"留任",usageNote:"staff retention → 员工留下来",exampleEnglish:"Better pay improved staff retention.",exampleChinese:"加薪提高了员工留任率。"}),
      JSON.stringify({type:"synonym",word:"preservation",difference:"侧重保护"}),
      ...(complete?[JSON.stringify({type:"done"})]:[]),
    ].join("\n")+"\n");
  };
  const {render,cleanup,waitFor,act}=await import("@testing-library/react");
  const {default:userEvent}=await import("@testing-library/user-event");
  try{
    await learning.initializeLearningStorage();const user=userEvent.setup({document:dom.window.document});
    let ui=render(<Component/>);
    await waitFor(()=>assert.ok(ui.getByRole("combobox")));
    await user.type(ui.getByRole("combobox"),"retention");
    await user.click(ui.getByRole("button",{name:"深度查询"}));
    await waitFor(()=>assert.ok(ui.getByRole("button",{name:"retention"})));
    await learning.flushLearningStorage();
    assert.equal(calls.length,1);
    ui.unmount();window.sessionStorage.clear();
    ui=render(<Component/>);
    await waitFor(()=>assert.ok(ui.getByRole("button",{name:"retention"})));
    await user.click(ui.getByRole("button",{name:"retention"}));
    await waitFor(()=>assert.ok(ui.getByText("完整例句")));
    assert.ok(ui.getByText("核心感觉"));
    assert.equal(ui.getByText("把东西留住。").closest("details"),null);
    assert.equal(ui.getByText(/water retention · heat retention/).closest("details"),null);
    assert.ok(ui.getByText("原本有的东西，过一段时间还留得住。"));
    assert.ok(ui.getByText("staff retention → 员工留下来"));
    assert.equal(ui.getByText("完整例句").closest("details"),null);
    assert.equal(ui.getByText("加薪提高了员工留任率。").closest("details"),null);
    const more=ui.getByText("燕麦有助于土壤保水。").closest("details")!;
    assert.equal(more.open,false);
    assert.equal(ui.getByText("盖子有助于保温。").closest("details"),more);
    assert.equal(ui.queryByText("重复例句"),null);
    assert.equal(ui.queryByText("超出上限"),null);
    await user.click(ui.getByText("更多例句（2）"));
    assert.equal(more.open,true);
    assert.equal(ui.getByText("更多用法与辨析").closest("details"),null);
    assert.equal(ui.getByText("侧重保护").closest("details"),null);
    assert.equal(calls.length,1,"historical replay must not hit the generation API");
    await user.clear(ui.getByRole("combobox"));await user.type(ui.getByRole("combobox"),"militia");
    await user.click(ui.getByRole("button",{name:"深度查询"}));
    await waitFor(()=>assert.equal(history.readStandaloneDictionaryHistory()[0]?.query,"militia"));
    await user.click(ui.getByRole("button",{name:"retention"}));
    await waitFor(()=>assert.equal(history.readStandaloneDictionaryHistory()[0]?.query,"retention"));
    assert.equal(calls.length,2,"cached history replay updates recency without another provider call");
    complete=false;await user.clear(ui.getByRole("combobox"));await user.type(ui.getByRole("combobox"),"partial");
    await user.click(ui.getByRole("button",{name:"深度查询"}));
    await waitFor(()=>assert.ok(ui.getByText("词典结果没有完整生成，请重新查询。")));
    assert.ok(!history.readStandaloneDictionaryHistory().some(item=>item.query==="partial"));
    await act(async()=>{history.recordStandaloneDictionaryHistory("oldmissing");});
    await waitFor(()=>assert.ok(ui.getByRole("button",{name:"oldmissing"})));
    await user.click(ui.getByRole("button",{name:"oldmissing"}));
    await waitFor(()=>assert.ok(ui.getByText(/这条旧历史未保存完整结果/)));
    assert.equal(calls.length,3,"missing guest history also must not trigger generation");
  }finally{
    cleanup();globalThis.fetch=originalFetch;await learning.flushLearningStorage();
    const storage=learning.getLearningStorage();if(learning.isLearningStorage(storage))storage.close();dom.window.close();
  }
});

test("study hints reveal only distinct English examples and fall back to the saved card",async()=>{
  const {renderToStaticMarkup}=await import("react-dom/server");
  const source=readFileSync(new URL("../components/StudyDictionaryHint.tsx",import.meta.url),"utf8");
  const output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
  const example="The trailer created a buzz before the movie even opened.";
  const senses=[example,example,"  "].map(exampleEnglish=>({exampleEnglish,exampleChinese:"中文答案",usageNote:"中文解释",additionalExamples:[{exampleEnglish:"Hidden example.",exampleChinese:"附加译文"}]}));
  const modules:Record<string,unknown>={
    "./useStudyDictionary":{useStudyDictionary:()=>({result:{senses},loading:false})},
    "./LoadingStatus":{LoadingStatus:()=>null},
    "./StudyPanel.module.css":{default:{}},
  };
  const Hint=runInNewContext(output+"\nexports.StudyDictionaryHint",{exports:{},React,require:(key:string)=>modules[key]});
  const renderHint=(visible:boolean)=>renderToStaticMarkup(<Hint visible={visible} entry={{exampleEnglish:"We heard a buzz."}} onToggle={()=>{}}/>);
  assert.doesNotMatch(renderHint(false),/trailer|中文答案|中文解释/);
  assert.equal(renderHint(true).split(example).length,2);
  assert.doesNotMatch(renderHint(true),/中文答案|中文解释|We heard|Hidden example|附加译文/);
  senses.splice(0,2);
  assert.match(renderHint(true),/We heard a buzz/);
});
