export type JournalBlock = {id:string;kind:"text"|"heading"|"image"|"video";p:number;text?:string;file?:string};
export type JournalDay = {day:string;revision:number;original:string|null;blocks:JournalBlock[];edits:Record<string,string>;note:string};
export function validDay(day:unknown):day is string {
  if(typeof day!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const time=Date.parse(day+"T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===day;
}
export function emptyDay(day:string):JournalDay { return {day,revision:0,original:null,blocks:[],edits:{},note:""}; }
export function detachedEdits(doc:JournalDay) {
  const current=new Set(doc.blocks.map(b=>b.id));
  return Object.entries(doc.edits).filter(([key,value])=>!current.has(key)&&value);
}
export function journalFields(doc: JournalDay) {
  return [
    ...doc.blocks.filter(b => b.kind === "text" || b.kind === "heading").map(b => ({key: b.id, text: doc.edits[b.id] ?? b.text ?? ""})),
    ...detachedEdits(doc).map(([key, text]) => ({key, text})),
    {key: "note", text: doc.note},
  ];
}
export function dayText(doc:JournalDay) {
  return journalFields(doc).map(field => field.text).filter(Boolean).join("\n");
}
export function validJournalEdit(input:unknown, experiment=false):input is Pick<JournalDay,"day"|"revision"|"edits"|"note"> {
  if(!input || typeof input!=="object") return false;
  const d=input as JournalDay;
  return (experiment ? d.day==="experiment" : validDay(d.day))&&Number.isSafeInteger(d.revision)&&d.revision>=0&&typeof d.note==="string"&&d.note.length<=300000&&
    !!d.edits&&typeof d.edits==="object"&&!Array.isArray(d.edits)&&Object.entries(d.edits).every(([k,v])=>/^[0-9a-f]{32}-[1-9][0-9]{0,5}$/.test(k)&&typeof v==="string"&&v.length<=300000);
}

export function journalCounts(doc:JournalDay) {
  return {
    words:dayText(doc).match(/[\p{L}\p{N}]/gu)?.length ?? 0,
    images:doc.blocks.filter(b=>b.kind==="image").length
  };
}
