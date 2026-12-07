import { JournalWorkspace } from "@/components/personal/JournalWorkspace";

export default function Page() {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  return <JournalWorkspace today={today}/>;
}
