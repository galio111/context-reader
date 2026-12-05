import { redirect } from "next/navigation";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { journalDates,journalDay } from "@/lib/personalJournalServer";
import { validDay } from "@/lib/personalJournal";
import { JournalWorkspace } from "@/components/personal/JournalWorkspace";
export default async function Page({searchParams}:{searchParams:Promise<{day?:string}>}) {
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner") redirect("/login?next=/journal");
  const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const date=(await searchParams).day;
  const active=validDay(date)?date:today;
  const [dates,doc]=await Promise.all([journalDates(a.id),journalDay(a.id,active)]);
  return <JournalWorkspace key={active} dates={dates} initial={doc} today={today}/>;
}
