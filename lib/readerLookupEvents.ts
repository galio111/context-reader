import { getLearningStorage, isLearningStorage } from "./learningStorage";
import { notifyAccountDataChanged } from "./accountEvents";
import type { WordContext } from "@/types/reader";

export const READER_LOOKUPS_KEY = "context-reader:reader-lookups:v1";
export const READER_LOOKUP_PREFIX = "reader-lookup:v1:";
type Lookup = { id:string; at:string; word:string; sentence:string; previousSentence:string; nextSentence:string;
  articleId:string|null; articleTitle:string|null; source:"cached"|"generated" };

export function localReaderLookups(storage:Storage): Lookup[] {
  return isLearningStorage(storage) ? storage.getRecords(READER_LOOKUPS_KEY) as Lookup[]
    : Object.values(JSON.parse(storage.getItem(READER_LOOKUPS_KEY) || "{}"));
}

export function recordReaderLookup(owner:string, context:WordContext, articleId:string|null, articleTitle:string|null, source:Lookup["source"]) {
  const storage = getLearningStorage();
  if (!owner || owner === "guest" || storage.getItem("context-reader:local-account-owner:v1") !== owner) return;
  const { word, sentence, previousSentence, nextSentence } = context;
  const event:Lookup = {id:crypto.randomUUID(), at:new Date().toISOString(), word, sentence, previousSentence, nextSentence, articleId, articleTitle, source};
  if (isLearningStorage(storage)) storage.setRecord(READER_LOOKUPS_KEY,event.id,event);
  else storage.setItem(READER_LOOKUPS_KEY,JSON.stringify({...JSON.parse(storage.getItem(READER_LOOKUPS_KEY) || "{}"), [event.id]:event}));
  notifyAccountDataChanged(["preferences"]);
}
