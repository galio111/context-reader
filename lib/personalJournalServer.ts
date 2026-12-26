import "server-only";
import { accountFetch } from "./accountStore";
import { emptyDay, journalFields, type JournalDay } from "./personalJournal";
import { literalJournalPattern, type JournalSearchPage } from "./experimentSearch";
export async function journalDates(owner:string) {
  const dates:string[]=[];
  for(let offset=0;;offset+=500) {
    const rows=await accountFetch<{day:string}[]>("personal_journal_days?select=day&owner_id=eq."+encodeURIComponent(owner)+"&order=day.desc&limit=500&offset="+offset);
    dates.push(...rows.map(r=>r.day));
    if(rows.length<500) return dates;
  }
}
export async function journalDay(owner:string,day:string) {
  const [row]=await accountFetch<JournalDay[]>("personal_journal_days?select=day,revision,original,blocks,edits,note&owner_id=eq."+encodeURIComponent(owner)+"&day=eq."+encodeURIComponent(day));
  return row??emptyDay(day);
}
export function recentJournals(owner:string) {
  return accountFetch<JournalDay[]>("personal_journal_days?select=day,revision,original,blocks,edits,note&owner_id=eq."+encodeURIComponent(owner)+"&order=day.desc&limit=7");
}

export async function experimentLog(owner:string):Promise<JournalDay> {
  const [row]=await accountFetch<Omit<JournalDay,"day">[]>("personal_experiment_log?select=revision,original,blocks,edits,note&owner_id=eq."+encodeURIComponent(owner));
  return row?{...row,day:"experiment"}:emptyDay("experiment");
}

export async function searchJournal(owner: string, query: string, before: string | null, signal: AbortSignal): Promise<JournalSearchPage> {
  const pattern = literalJournalPattern(query);
  const matches: JournalSearchPage["matches"] = [];
  const batchSize = 40;
  for (let batch = 0; batch < 4; batch++) {
    const dateFilter = before ? "&day=lt." + encodeURIComponent(before) : "";
    const rows = await accountFetch<JournalDay[]>(
      "personal_journal_days?select=day,blocks,edits,note&owner_id=eq." + encodeURIComponent(owner) +
      dateFilter + "&order=day.desc&limit=" + (batchSize + 1), {signal});
    for (const [index, doc] of rows.slice(0, batchSize).entries()) {
      before = doc.day;
      for (const {text} of journalFields(doc)) {
        pattern.lastIndex = 0;
        const hit = pattern.exec(text);
        if (!hit) continue;
        const start = Math.max(0, hit.index - 40), end = hit.index + hit[0].length;
        matches.push({day: doc.day, before: (start ? "…" : "") + text.slice(start, hit.index), match: hit[0],
          after: text.slice(end, end + 55) + (end + 55 < text.length ? "…" : "")});
        break;
      }
      if (matches.length === 20) return {matches, next: index + 1 < rows.length ? before : null};
    }
    if (rows.length <= batchSize) return {matches, next: null};
  }
  return {matches, next: before};
}

export async function journalIndex(owner:string) {
  const docs:JournalDay[]=[];
  for(let offset=0;;offset+=100) {
    const rows=await accountFetch<JournalDay[]>("personal_journal_days?select=day,revision,original,blocks,edits,note&owner_id=eq."+owner+"&order=day.desc&limit=100&offset="+offset);
    docs.push(...rows);
    if(rows.length<100) return docs;
  }
}
