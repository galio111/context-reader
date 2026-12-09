import "server-only";
import { accountFetch } from "./accountStore";
import { emptyDay, type JournalDay } from "./personalJournal";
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
