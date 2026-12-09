import JSZip from "jszip";
import { detachedEdits, type JournalDay } from "./personalJournal";
const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R="http://schemas.openxmlformats.org/package/2006/relationships";
const docType="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
function blank() {
  const zip=new JSZip();
  zip.file("[Content_Types].xml",'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels",'<Relationships xmlns="'+R+'"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml",'<w:document xmlns:w="'+W+'"><w:body><w:sectPr/></w:body></w:document>');
  return zip;
}
export async function exportJournal(doc:JournalDay, request: (url: string, init?: RequestInit) => Promise<Response>, originalUrl?: string) {
  let zip=blank();
  if(doc.original) {
    const res=await request(originalUrl ?? "/api/personal/journal/file/"+doc.original,{cache:"no-store"});
    if(!res.ok) throw Error("original");
    zip=await JSZip.loadAsync(await res.arrayBuffer());
  }
  const xml=new DOMParser().parseFromString(await zip.file("word/document.xml")!.async("string"),"application/xml");
  const body=xml.getElementsByTagNameNS(W,"body")[0];
  const paragraphs=doc.day==="experiment"?Array.from(body.getElementsByTagNameNS(W,"p")):Array.from(body.children).filter(p=>p.namespaceURI===W&&p.localName==="p");
  function addRun(p:Element,value:string) {
    const run=xml.createElementNS(W,"w:r"); p.appendChild(run);
    value.split("\n").forEach((line,i)=>{
      if(i) run.appendChild(xml.createElementNS(W,"w:br"));
      const t=xml.createElementNS(W,"w:t");t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");t.textContent=line;run.appendChild(t);
    });
  }
  function append(value:string) {
    const p=xml.createElementNS(W,"w:p"); addRun(p,value);body.insertBefore(p,body.getElementsByTagNameNS(W,"sectPr")[0]?.parentNode===body?body.getElementsByTagNameNS(W,"sectPr")[0]:null);
  }
  if(!doc.original) append(doc.day==="experiment"?"实验日志":doc.day+" 日记");
  for(const b of doc.blocks) {
    const p=paragraphs[b.p];
    if(!p || b.text===undefined || doc.edits[b.id]===undefined) continue;
    for(const tag of ["t","br","cr","tab"]) Array.from(p.getElementsByTagNameNS(W,tag)).forEach(n=>n.remove());
    addRun(p,doc.edits[b.id]);
  }
  for(const [,value] of detachedEdits(doc)) append(value);
  if(doc.note) doc.note.split("\n").forEach(append);
  zip.file("word/document.xml",new XMLSerializer().serializeToString(xml));
  const blob=await zip.generateAsync({type:"blob",mimeType:docType,compression:"DEFLATE"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=doc.day==="experiment"?"实验日志.docx":doc.day+".docx";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
