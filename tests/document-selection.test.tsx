import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { documentSelectionMode, expandDocumentWordEdges, normalizeDocumentSelection, readDocumentSelection, documentSentenceAtOffset } from "../lib/documentSelection";
import { selectionTranslationBlocks, useDocumentSelectionTranslation } from "../components/DocumentSelectionTranslation";
import { initializeLearningStorage, getLearningStorage } from "../lib/learningStorage";
import { getCachedArticleTranslationForBlocks, setCachedArticleTranslationForBlocks } from "../lib/cache";
import type { ImportedArticle } from "../types/article";
import type { WordContext } from "../types/reader";
import { cacheDocument, readCachedDocument } from "../lib/documentBinaryCache";
import { observeSandboxedSelection } from "../lib/documentSelectionObserver";
import { retainPdfSelectionGeometry } from "../lib/pdfSelectionGeometry";

test("script-disabled frame selection submits without mouse callbacks, deduplicates and stops on cleanup", async () => {
  const dom = new JSDOM('<iframe></iframe>', { pretendToBeVisual: true });
  const frame = dom.window.document.querySelector("iframe")!;
  const doc = frame.contentDocument!;
  doc.body.textContent = "Solubilize the original compound at room temperature.";
  const node = doc.body.firstChild!;
  const selection = doc.getSelection()!;
  const select = (end: number) => { const r = doc.createRange(); r.setStart(node, 0); r.setEnd(node, end); selection.removeAllRanges(); selection.addRange(r); };
  let events = false;
  const calls: string[] = [];
  const stop = observeSandboxedSelection(frame, () => events, () => { calls.push(selection.toString()); select(10); });
  try {
    select(5);
    await new Promise(resolve => setTimeout(resolve, 420));
    assert.deepEqual(calls, ["Solub"]);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(calls.length, 1, "expanded highlight must not repeat the lookup");
    selection.removeAllRanges();
    await new Promise(resolve => setTimeout(resolve, 110));
    select(5);
    await new Promise(resolve => setTimeout(resolve, 420));
    assert.equal(calls.length, 2, "a fresh deliberate selection can submit again");
    events = true; select(24);
    await new Promise(resolve => setTimeout(resolve, 420));
    assert.equal(calls.length, 2, "mouse-event browsers must not double-submit");
    stop(); events = false; select(34);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(calls.length, 2);
  } finally { stop(); dom.window.close(); }
});

const text = "The original paper retains all figures and labels.";
const article = { document: { id: "a".repeat(64), format: "pdf", pageCount: 1, name: "paper.pdf" }, blocks: [{ id: "doc-p1-b0", type: "paragraph", text }] } as ImportedArticle;
const context = (word: string): WordContext => ({ word, sentence: text, previousSentence: "", nextSentence: "", paragraphIndex: 0, tokenIndex: 0 });

test("document selection expands word edges and applies the five-word boundary without invalid lexical requests", () => {
  assert.equal(documentSelectionMode("It led to markedly"), "lookup");
  assert.equal(documentSelectionMode("It led to markedly reduced"), "lookup");
  assert.equal(documentSelectionMode("It led to markedly reduced toxicity"), "translation");
  assert.equal(documentSelectionMode("It led to markedly reduced toxicity in normal tissues"), "translation");
  assert.equal(documentSelectionMode("Figure 3"), "translation");
  assert.equal(documentSelectionMode("… , [3]"), "ignore");
  const source = "targeting. It led to markedly reduced";
  const [start, end] = expandDocumentWordEdges(source, source.indexOf("It") + 1, source.indexOf("markedly") + 3);
  assert.equal(source.slice(start, end), "It led to markedly");
  const broken = "The antibac-\nterial treatment";
  const [left, right] = expandDocumentWordEdges(broken, broken.indexOf("terial") + 1, broken.indexOf("terial") + 3);
  assert.equal(normalizeDocumentSelection(broken.slice(left,right)), "antibacterial");
  assert.equal(normalizeDocumentSelection("colistin-\nassociated toxicity"), "colistin-associated toxicity");
});

test("only exact whole blocks reuse full-article translation identity and long selections are not truncated", () => {
  assert.deepEqual(selectionTranslationBlocks(text, article), article.blocks);
  assert.notEqual(selectionTranslationBlocks("The original paper retains all figures", article)[0].id, "doc-p1-b0");
  const large = "A long scientific sentence. ".repeat(2000);
  const blocks = selectionTranslationBlocks(large, article);
  assert.equal(blocks.map(b => b.text).join(""), large);
  assert.ok(blocks.every(b => b.text.length < 4100));
});

test("selected translation replays exact cache, cancels stale selection and hides previous owner results", async () => {
  const dom = new JSDOM("", { url: "https://context-reader.com" });
  const keys = ["window", "document", "navigator", "CustomEvent", "IS_REACT_ACT_ENVIRONMENT", "indexedDB"];
  const saved = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const key of keys) Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:key === "IS_REACT_ACT_ENVIRONMENT" ? true : (dom.window as unknown as Record<string,unknown>)[key]});
  Object.defineProperty(dom.window,"indexedDB",{value:new IDBFactory()});
  Object.defineProperty(globalThis,"indexedDB",{configurable:true,value:dom.window.indexedDB});
  const { renderHook, act, cleanup } = await import("@testing-library/react");
  const oldFetch = globalThis.fetch;
  const requests: { signal: AbortSignal; block: {id:string; text:string}; contextBlocks: unknown[]; resolve: (r:Response)=>void }[] = [];
  globalThis.fetch = async (_, options) => new Promise(resolve => {
    const body = JSON.parse(String(options!.body));
    requests.push({signal: options!.signal as AbortSignal, block: body.blocks[0], contextBlocks: body.contextBlocks, resolve});
  });
  const finish = (index: number, translation: string) => requests[index].resolve(new Response(JSON.stringify({type:"translation",translation:{id:requests[index].block.id,translation}})+"\n"));
  try {
    await initializeLearningStorage(); getLearningStorage().setItem("context-reader:local-account-owner:v1","A");
    const original = new TextEncoder().encode("%PDF-original-source").buffer as ArrayBuffer;
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("context-reader-private-documents-v1", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("originals", { keyPath: "key" });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction("originals", "readwrite");
        tx.objectStore("originals").put({ key:"A:legacy", owner:"A", id:"legacy", bytes:original, touched:1 });
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
    });
    assert.deepEqual(new Uint8Array((await readCachedDocument("A", "legacy"))!), new Uint8Array(original), "cache metadata upgrade preserves existing original bytes");
    const privateId = "research:" + "1".repeat(64);
    getLearningStorage().removeItem("context-reader:local-account-owner:v1");
    await cacheDocument("A", privateId, original, "A");
    assert.deepEqual(new Uint8Array((await readCachedDocument("A",privateId,"A"))!),new Uint8Array(original));
    assert.equal(await readCachedDocument("B",privateId,"B"), null);
    assert.equal(await readCachedDocument("A",privateId), null);
    getLearningStorage().setItem("context-reader:local-account-owner:v1","B");
    assert.equal(await readCachedDocument("A",privateId,"A"), null);
    getLearningStorage().setItem("context-reader:local-account-owner:v1","A");
    const pendingOriginal = cacheDocument("A","source-id",original);
    const immediate = (await readCachedDocument("A","source-id"))!;
    assert.deepEqual(new Uint8Array(immediate),new Uint8Array(original), "import opens from its local bytes before persistence completes");
    structuredClone(immediate, { transfer: [immediate] });
    assert.equal(immediate.byteLength, 0);
    await pendingOriginal;
    assert.deepEqual(new Uint8Array((await readCachedDocument("A","source-id"))!),new Uint8Array(original));
    assert.equal(await readCachedDocument("B","source-id"),null);
    setCachedArticleTranslationForBlocks(selectionTranslationBlocks(text,article),[{id:"doc-p1-b0",translation:"已有整段译文"}]);
    const ui = renderHook(({selected,owner})=>useDocumentSelectionTranslation(selected,article,owner,false), {initialProps:{selected:context(text),owner:"A"}});
    assert.equal(ui.result.current.text,"已有整段译文"); assert.equal(requests.length,0);
    await act(async()=>ui.rerender({selected:context("The original paper retains all figures"),owner:"A"}));
    assert.equal(ui.result.current.text,""); assert.equal(requests.length,1);
    assert.deepEqual(requests[0].contextBlocks, [requests[0].block]);
    assert.equal(requests[0].block.text, "The original paper retains all figures");
    assert.match(requests[0].block.id, /^selection-v2-/);
    await act(async()=>ui.rerender({selected:context("The original paper retains all figures and"),owner:"A"}));
    assert.equal(requests[0].signal.aborted,true);
    await act(async()=>{finish(0,"不应出现的旧译文"); finish(1,"当前选区译文"); await new Promise(r=>setTimeout(r,10));});
    assert.equal(ui.result.current.text,"当前选区译文");
    const oldContext = context("A pending result must never cross account boundaries");
    await act(async()=>ui.rerender({selected:oldContext,owner:"A"}));
    // Storage can switch before React renders the new profile. A ref alone is
    // insufficient: the response must check prepared storage at the write point.
    getLearningStorage().setItem("context-reader:local-account-owner:v1","B");
    assert.equal(await readCachedDocument("A","source-id"),null);
    await cacheDocument("A","late-source",original);
    assert.equal(await readCachedDocument("B","late-source"),null);
    await act(async()=>{finish(2,"旧账号译文");await new Promise(r=>setTimeout(r,10));});
    assert.deepEqual(getCachedArticleTranslationForBlocks(selectionTranslationBlocks(oldContext.word,article)),[]);
    await act(async()=>ui.rerender({selected:context("Another selection with more than five words"),owner:"B"}));
    assert.equal(ui.result.current.text,"");
    await act(async()=>{ requests.at(-1)!.resolve(Response.json({error:"请求缺少 word、sentence 或 word 格式不正确。"},{status:400})); await new Promise(r=>setTimeout(r,10)); });
    assert.equal(ui.result.current.notice,"暂时未能取得译文，稍后可以重试。");
    assert.equal(ui.result.current.text,"");
    await act(async()=>ui.result.current.retry()); ui.unmount();
    assert.equal(requests.at(-1)!.signal.aborted,true);
  } finally {
    cleanup(); globalThis.fetch=oldFetch; dom.window.close();
    for(const [key,descriptor] of saved) { if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key); }
  }
});


test("late selected terms resolve their own sentence rather than the abstract opening", async () => {
 const {documentSentenceContext}=await import("../lib/documentSelection");
 const source="Natural polymeric hydrogels are soft. "+"An introductory sentence explains the method. ".repeat(20)+"High-density crosslinking endowed the PMS hydrogels with strength. The mechanical properties depended on ethanol aqueous coagulation. The final sentence discusses applications.";
 assert.equal(documentSentenceContext(source,"ethanol").sentence,"The mechanical properties depended on ethanol aqueous coagulation.");
 assert.equal(documentSentenceContext(source,"the PMS hydrogels").sentence,"High-density crosslinking endowed the PMS hydrogels with strength.");
 assert.equal(documentSentenceContext("First ethanol was added. Later ethanol was removed.","ethanol","Later ethanol was removed.").sentence,"Later ethanol was removed.");
});

// A blank gutter must not invoke the browser's nearest-caret fallback.
test("PDF blank-space hit testing cannot jump to a distant paragraph",async()=>{
 const {documentCaretAtPoint}=await import('../lib/documentSelection');
 const dom=new JSDOM('<div id="root"><div class="textLayer"><span class="pdfGlyph">word</span></div><p>Unrelated later paragraph</p></div>');
 const doc=dom.window.document,root=doc.getElementById('root')!,layer=root.querySelector('.textLayer')!,glyph=root.querySelector('.pdfGlyph')!;
 let fallbackCalls=0;
 Object.defineProperty(doc,'elementFromPoint',{value:()=>layer,configurable:true});
 Object.defineProperty(doc,'caretRangeFromPoint',{value:()=>{fallbackCalls++;const r=doc.createRange();r.setStart(root.querySelector('p')!.firstChild!,0);return r;}});
 assert.equal(documentCaretAtPoint(root,500,500),null);assert.equal(fallbackCalls,0);
 Object.defineProperty(doc,'elementFromPoint',{value:()=>glyph,configurable:true});
 Object.defineProperty(glyph,'getBoundingClientRect',{value:()=>({left:10,top:10,width:30,height:15,right:40,bottom:25})});
 assert.equal(documentCaretAtPoint(root,12,12)?.startContainer,glyph.firstChild);
 const run=doc.createElement("span");run.textContent="paper";layer.append(run);
 Object.defineProperty(run,'getBoundingClientRect',{value:()=>({left:12.3,right:38.4,top:10.2,bottom:20.4})});
 Object.defineProperty(doc,'elementFromPoint',{value:()=>run,configurable:true});
 assert.ok(documentCaretAtPoint(root,12,15),"a rounded mouse coordinate can still hit the first glyph");
 assert.equal(fallbackCalls,1);
 assert.equal(documentCaretAtPoint(root,9,15),null);

 dom.window.close();
});


test("PDF sentence context follows the selected occurrence through interleaved columns", () => {
  const dom = new JSDOM('<main><div data-document-page="1"><div class="textLayer"></div></div></main>');
  const doc = dom.window.document;
  const root = doc.querySelector("main")!;
  const layer = doc.querySelector(".textLayer")!;
  Object.defineProperty(dom.window.Range.prototype, "getClientRects", { value: () => [] });
  const rows = [
    { text: "The gel retained ethanol and", x: 10, y: 50 },
    { text: "The gel retained ethanol before freezing.", x: 325, y: 50 },
    { text: "water after drying. A new test followed.", x: 10, y: 64 },
    { text: "A different control followed.", x: 325, y: 64 },
  ];
  try {
    const spans = rows.map(({ text, x, y }) => {
      const span = doc.createElement("span");
      span.textContent = text;
      Object.defineProperty(span, "getBoundingClientRect", { value: () => ({
        left: x, right: x + text.length * 5, top: y, bottom: y + 11, height: 11, width: text.length * 5,
      }) });
      layer.append(span);
      return span;
    });
    const selection = doc.getSelection()!;
    const choose = (i: number) => {
      const range = doc.createRange();
      const offset = rows[i].text.indexOf("ethanol");
      range.setStart(spans[i].firstChild!, offset + 1);
      range.setEnd(spans[i].firstChild!, offset + 4);
      selection.removeAllRanges();
      selection.addRange(range);
      return readDocumentSelection(root, { ...article, blocks: [
        { id: "doc-p1-b0", type: "paragraph", text: rows[1].text },
        { id: "doc-p1-b1", type: "paragraph", text: "The gel retained ethanol and water after drying. A new test followed." },
      ] });
    };
    assert.equal(choose(0)?.word, "ethanol");
    assert.equal(choose(0)?.sentence, "The gel retained ethanol and water after drying.");
    assert.equal(choose(0)?.nextSentence, "A new test followed.");
    assert.equal(choose(1)?.sentence, "The gel retained ethanol before freezing.");
  } finally { dom.window.close(); }
});


test("scientific figure references retain the rest of the selected PDF sentence across lines", () => {
  const text = "The specimens were measured. Moreover, as shown in Fig.\nS19, the gel recovered after loading. An independent test followed.";
  const expected = "Moreover, as shown in Fig. S19, the gel recovered after loading.";
  for (const word of ["shown", "recovered"]) {
    const start = text.indexOf(word);
    assert.deepEqual(documentSentenceAtOffset(text, start, start + word.length), {
      sentence: expected,
      previousSentence: "The specimens were measured.",
      nextSentence: "An independent test followed.",
    });
  }
});

test("double-spaced and indented PDF sentences retain both sides of the selected word at every zoom", () => {
  for (const scale of [.7, 1, 2]) {
    const dom = new JSDOM('<main><div data-document-page="2"><div class="textLayer"></div></div></main>');
    const doc = dom.window.document, root = doc.querySelector("main")!, layer = root.querySelector(".textLayer")!;
    Object.defineProperty(dom.window.Range.prototype, "getClientRects", { value: () => [] });
    const rows = [
      { text: "The previous experiment ended.", x: 10, y: 10 },
      { text: "The trial constructs a polymer network that", x: 34, y: 50 },
      { text: "controls drug release kinetics and antibacterial", x: 10, y: 73.4 },
      { text: "activity, thereby accelerating tissue repair.", x: 10, y: 96.8 },
      { text: "A different kinetics result belongs to the other column.", x: 420, y: 73.4 },
      { text: "The next experiment starts.", x: 10, y: 140 },
    ];
    const spans = rows.map(({text,x,y}) => {
      const span = doc.createElement("span"); span.textContent = text;
      Object.defineProperty(span, "getBoundingClientRect", { value: () => ({left:x*scale,right:(x+text.length*5)*scale,top:y*scale,bottom:(y+12)*scale,height:12*scale,width:text.length*5*scale}) });
      layer.append(span); return span;
    });
    const range = doc.createRange(), start = rows[2].text.indexOf("kinetics");
    range.setStart(spans[2].firstChild!, start); range.setEnd(spans[2].firstChild!, start+8);
    doc.getSelection()!.addRange(range);
    const before = root.textContent;
    const selected = readDocumentSelection(root, article);
    assert.equal(selected?.word, "kinetics");
    assert.equal(selected?.sentence, rows.slice(1,4).map(r=>r.text).join(" "));
    assert.ok(!selected?.sentence.includes("other column"));
    assert.equal(root.textContent, before);
    dom.window.close();
  }
});

test("PDF run splits preserve small word spaces and overlapping punctuation without splitting hyphens", () => {
  const dom = new JSDOM('<main><div data-document-page="2"><div class="textLayer"></div></div></main>');
  const doc = dom.window.document, root = doc.querySelector("main")!, layer = root.querySelector(".textLayer")!;
  Object.defineProperty(dom.window.Range.prototype, "getClientRects", { value: () => [] });
  const runs = [
    {text:"The material",x:10,width:65}, {text:"controls",x:76,width:35},
    {text:"kinetics,",x:112,width:45}, {text:"with",x:154,width:20},
    {text:"gelatin",x:180,width:35}, {text:"-",x:213,width:4}, {text:"based repairs.",x:217,width:80},
  ];
  const spans = runs.map(({text,x,width}) => {
    const span=doc.createElement("span");span.textContent=text;
    Object.defineProperty(span,"getBoundingClientRect",{value:()=>({left:x,right:x+width,top:10,bottom:22,height:12,width})});
    layer.append(span);return span;
  });
  const range=doc.createRange();range.setStart(spans[2].firstChild!,0);range.setEnd(spans[2].firstChild!,8);doc.getSelection()!.addRange(range);
  assert.equal(readDocumentSelection(root,article)?.sentence,"The material controls kinetics, with gelatin-based repairs.");
  dom.window.close();
});

test("a later repeated word stays in its own sentence through missing PDF spaces and genus initials", () => {
  const text="The efficacy of a different dressing was reported. Another fact was understood.Two systems were compared for therapeutic efficacy in a murine S. aureus-infected wound model.Despite identical loading, they differed.";
  const start=text.indexOf("efficacy in a murine");
  const result=documentSentenceAtOffset(text,start,start+8);
  assert.equal(result.sentence,"Two systems were compared for therapeutic efficacy in a murine S. aureus-infected wound model.");
  assert.equal(result.previousSentence,"Another fact was understood.");
  assert.equal(result.nextSentence,"Despite identical loading, they differed.");
});

test("native PDF advances retain mixed-font fragments even when CSS font boxes overlap or change height", () => {
  for (const scale of [.7, 1, 2]) {
    const dom=new JSDOM('<main><div data-document-page="4"><div class="textLayer"></div></div></main>');
    const doc=dom.window.document,root=doc.querySelector("main")!,layer=doc.querySelector<HTMLElement>(".textLayer")!;
    Object.defineProperty(dom.window.Range.prototype,"getClientRects",{value:()=>[]});
    Object.defineProperty(layer,"getBoundingClientRect",{value:()=>({left:0,top:0,width:600*scale,height:800*scale})});
    const rows=[
      {text:"Two systems were",x:30,y:50,width:140},
      {text:"compared for therapeutic efficacy in a murine",x:10,y:73.4,width:260},
      {text:"S.",x:275,y:73.4,width:10},
      {text:"aureus-infected wound model.",x:290,y:73.4,width:160},
    ];
    const spans=rows.map((r,i)=>{const el=doc.createElement("span");el.textContent=r.text;Object.defineProperty(el,"getBoundingClientRect",{value:()=>({left:r.x*scale,right:(r.x+r.width+(i%2?150:0))*scale,top:(r.y-i*2)*scale,bottom:(r.y+12+i*2)*scale,height:(12+i*4)*scale,width:(r.width+150)*scale})});layer.append(el);return el;});
    const items=rows.map(r=>({str:r.text,width:r.width,height:12,transform:[12,0,0,12,r.x,800-r.y-12]}));
    retainPdfSelectionGeometry(layer,{textDivs:spans},{items},{width:600,height:800,scale:1,convertToViewportPoint:(x,y)=>[x,800-y]});
    const range=doc.createRange(),offset=rows[1].text.indexOf("efficacy");range.setStart(spans[1].firstChild!,offset);range.setEnd(spans[1].firstChild!,offset+8);doc.getSelection()!.addRange(range);
    assert.equal(readDocumentSelection(root,article)?.sentence,"Two systems were compared for therapeutic efficacy in a murine S. aureus-infected wound model.");
    dom.window.close();
  }
});
