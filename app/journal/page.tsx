import { validDay } from "@/lib/personalJournal";
import { JournalDayView } from "@/components/personal/JournalDayView";

export default async function Page({searchParams}: {searchParams: Promise<{day?: string}>}) {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const date = (await searchParams).day;
  const day = validDay(date) ? date : today;
  return <JournalDayView key={day} day={day} today={today}/>;
}
