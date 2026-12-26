import "server-only";
import {createHash, randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import JSZip from "jszip";
import {JSDOM} from "jsdom";
import type {JournalBlock, JournalDay} from "./personalJournal";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const relNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
const relationships = "word/_rels/document.xml.rels";
export const digestOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// Add a native Word drawing to the original package. Existing pending paragraph edits
// remain overlays, so both the Windows client and the browser can keep applying them.
export async function insertJournalPicture(doc: JournalDay, original: Buffer | null, image: Buffer,
  width: number, height: number, field: string, offset: number) {
  const zip = await JSZip.loadAsync(original ?? await readFile(process.cwd() + "/ops/mainland/journal-word-template.docx"));
  const xml = (text: string) => new JSDOM(text, {contentType:"application/xml"});
  const main = xml(await zip.file("word/document.xml")!.async("string"));
  const rels = xml(await zip.file(relationships)?.async("string") ?? '<Relationships xmlns="'+relNamespace+'"/>');
  const types = xml(await zip.file("[Content_Types].xml")!.async("string"));
  try {
    const document = main.window.document;
    const body = document.getElementsByTagNameNS(W,"body")[0];
    if (!original) {
      for (const t of Array.from(body.getElementsByTagNameNS(W,"t"))) {
        if (t.textContent?.includes("YYYY-MM-DD")) t.textContent = doc.day === "experiment" ? "实验日志" : doc.day;
      }
    }
    const paragraphs = () => doc.day === "experiment" ? Array.from(body.getElementsByTagNameNS(W,"p"))
      : Array.from(body.children).filter(p => p.localName === "p" && p.namespaceURI === W);
    const anchor = doc.blocks.find(b => b.id === field);
    const anchorParagraph = anchor && paragraphs()[anchor.p];
    const parent = anchorParagraph?.parentElement ?? body;
    const next = anchorParagraph ? anchorParagraph.nextSibling : Array.from(body.children).find(n => n.localName === "sectPr") ?? null;
    const old = paragraphs();
    const blocks = doc.blocks.map(b => ({...b}));
    const appended: JournalBlock[] = [];
    let note = doc.note;
    if (field === "note") {
      const split = Math.min(note.length, offset);
      const prefix = note.slice(0, split);
      note = note.slice(split);
      if (prefix) {
        const p = document.createElementNS(W,"w:p");
        const run = p.appendChild(document.createElementNS(W,"w:r"));
        prefix.split("\n").forEach((line,i) => {
          if (i) run.appendChild(document.createElementNS(W,"w:br"));
          const t = run.appendChild(document.createElementNS(W,"w:t"));
          t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
          t.textContent = line;
        });
        parent.insertBefore(p,next);
        appended.push({id:randomUUID().replaceAll("-","")+"-1",kind:"text",text:prefix,p:paragraphs().indexOf(p)});
      }
    }
    const digest = digestOf(image);
    const id = "cr" + randomUUID().replaceAll("-","");
    const ext=image[0]===255?"jpeg":"png";
    const filename = "cr-" + digest + "."+ext;
    zip.file("word/media/" + filename, image,{compression:"STORE"});
    const rel = rels.window.document.createElementNS(relNamespace,"Relationship");
    rel.setAttribute("Id",id); rel.setAttribute("Type",R+"/image"); rel.setAttribute("Target","media/"+filename);
    rels.window.document.documentElement.appendChild(rel);
    const typeRoot = types.window.document.documentElement;
    if (!Array.from(typeRoot.children).some(el => el.getAttribute("Extension")?.toLowerCase() === ext)) {
      const entry = types.window.document.createElementNS(typeRoot.namespaceURI,"Default");
      entry.setAttribute("Extension",ext); entry.setAttribute("ContentType","image/"+ext); typeRoot.appendChild(entry);
    }
    const scale = Math.min(1, 560 / width);
    const cx = Math.round(width*scale*9525), cy = Math.round(height*scale*9525);
    const drawingId = Array.from(document.getElementsByTagNameNS(WP,"docPr")).reduce((n,e)=>Math.max(n,Number(e.getAttribute("id")) || 0),0)+1;
    // Only locally generated identifiers and integer dimensions enter this XML.
    const picture = xml(`<w:p xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${drawingId}" name="图片 ${drawingId}"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="${filename}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
    const paragraph = document.importNode(picture.window.document.documentElement,true);
    picture.window.close();
    parent.insertBefore(paragraph,next);
    const indices = new Map(paragraphs().map((p,i)=>[p,i]));
    for (const block of blocks) block.p = indices.get(old[block.p]) ?? block.p;
    appended.push({id,kind:"image",file:digest,p:indices.get(paragraph)!});
    zip.file("word/document.xml",main.serialize());
    zip.file(relationships,rels.serialize());
    zip.file("[Content_Types].xml",types.serialize());
    const word = await zip.generateAsync({type:"nodebuffer",compression:"DEFLATE"});
    return {word, blocks:[...blocks,...appended].sort((a,b)=>a.p-b.p), note, digest};
  } finally {
    main.window.close(); rels.window.close(); types.window.close();
  }
}

// Preserve paragraph positions for pending text edits. Match the occurrence even
// when several drawings share the same Word relationship or paragraph.
export async function removeJournalPicture(doc:JournalDay,original:Buffer|null,id:string) {
  const target=doc.blocks.find(b=>b.id===id && b.kind==="image");
  if(!target?.file || !original) throw Error("Missing image");
  const zip=await JSZip.loadAsync(original);
  const main=new JSDOM(await zip.file("word/document.xml")!.async("string"),{contentType:"application/xml"});
  const rels=new JSDOM(await zip.file(relationships)!.async("string"),{contentType:"application/xml"});
  try {
    const document=main.window.document;
    const p=Array.from(document.getElementsByTagNameNS(W,"body")[0].children).filter(e=>e.namespaceURI===W&&e.localName==="p")[target.p];
    let skip=doc.blocks.slice(0,doc.blocks.indexOf(target)).filter(b=>b.p===target.p&&b.file===target.file&&b.kind==="image").length;
    for(const im of Array.from(p.getElementsByTagNameNS(A,"blip"))) {
      const rid=im.getAttributeNS(R,"embed");
      const links=Array.from(rels.window.document.documentElement.children);
      const link=links.find(e=>e.getAttribute("Id")===rid);
      const path=link?.getAttribute("Target");
      if(!path || !/^media\/[^/]+$/.test(path)) continue;
      const file=zip.file("word/"+path);
      if(!file || digestOf(await file.async("nodebuffer"))!==target.file) continue;
      if(skip>0){skip--;continue;}
      let drawing:Element|null=im;
      while(drawing && drawing.localName!=="drawing") drawing=drawing.parentElement;
      if(!drawing || drawing.getElementsByTagNameNS(A,"blip").length!==1) break;
      drawing.remove();
      if(!Array.from(document.getElementsByTagNameNS(A,"blip")).some(e=>e.getAttributeNS(R,"embed")===rid)){
        link?.remove();
        if(path.startsWith("media/cr-") && !links.some(e=>e!==link&&e.getAttribute("Target")===path)) zip.remove("word/"+path);
      }
      zip.file("word/document.xml",main.serialize());
      zip.file(relationships,rels.serialize());
      const word=await zip.generateAsync({type:"nodebuffer",compression:"DEFLATE"});
      return {word,blocks:doc.blocks.filter(b=>b!==target),note:doc.note,digest:target.file};
    }
    throw Error("Cannot identify drawing safely");
  } finally {main.window.close();rels.window.close();}
}
