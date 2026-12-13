"use client";

import { useEffect, useMemo, useState } from "react";
import { ACCOUNT_DATA_CHANGED_EVENT, ACCOUNT_DATA_MERGED_EVENT, accountDataEventKinds } from "@/lib/accountEvents";
import { getVocabularyEntries } from "@/lib/vocabularyRepository";
import { dictionaryHistoryOwner } from "@/lib/standaloneDictionaryHistory";
import type { VocabularyEntry } from "@/types/vocabulary";

/** Content can change while a question is open; its scheduling snapshot must not. */
export function useStudyVocabularyEntries(entries: VocabularyEntry[] | undefined, owner: string) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = (event: Event) => {
      const kinds = accountDataEventKinds(event);
      if (dictionaryHistoryOwner() !== owner || (kinds.length && !kinds.includes("vocabulary"))) return;
      setRevision(value => value + 1);
    };
    window.addEventListener(ACCOUNT_DATA_CHANGED_EVENT, changed);
    window.addEventListener(ACCOUNT_DATA_MERGED_EVENT, changed);
    return () => {
      window.removeEventListener(ACCOUNT_DATA_CHANGED_EVENT, changed);
      window.removeEventListener(ACCOUNT_DATA_MERGED_EVENT, changed);
    };
  }, [owner]);
  const hasEntries=Boolean(entries);
  const localById=useMemo(()=>{
    if(!hasEntries||dictionaryHistoryOwner()!==owner)return null;
    return new Map(getVocabularyEntries().map(entry=>[entry.id,entry]));
    // Rebuild the index on account vocabulary events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[owner,revision,hasEntries]);
  return useMemo(() => {
    if (!entries || !localById || dictionaryHistoryOwner() !== owner) return entries ?? [];
    const known=new Set(entries.map(entry=>entry.id));
    const added=[...localById.values()].filter(entry=>!known.has(entry.id));
    return [...entries.map(entry => {
      const local = localById.get(entry.id);
      if (!local || local.updatedAt < entry.updatedAt) return entry;
      // The full dictionary is read only for the visible card, not copied into every snapshot.
      return { ...local, dictionaryResult: undefined };
    }),...added.map(entry=>({...entry,dictionaryResult:undefined}))];
  }, [entries, owner, localById]);
}
