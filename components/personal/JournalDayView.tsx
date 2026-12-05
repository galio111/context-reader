"use client";

import { useEffect, useState } from "react";
import type { JournalDay } from "@/lib/personalJournal";
import { JournalWorkspace } from "./JournalWorkspace";
import { useJournalAccess } from "./JournalGate";
import s from "./Journal.module.css";

type JournalData = {dates: string[]; doc: JournalDay; media: Record<string, string>};
export function JournalDayView({day, today}: {day: string; today: string}) {
  const {request, generation} = useJournalAccess();
  const [data, setData] = useState<JournalData | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setFailed(false);
      try {
        const response = await request("/api/personal/journal?day=" + day, {signal: controller.signal});
        if (!response.ok) throw new Error();
        const result: JournalData = await response.json();
        if (!controller.signal.aborted) setData(result);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load();
    return () => controller.abort();
  }, [day, request, generation, retry]);
  if (data) return <JournalWorkspace dates={data.dates} initial={data.doc} today={today} media={data.media}/>;
  return <main className={s.gate}><div role="status">{failed ? <>无法读取日记。 <button onClick={() => setRetry(n => n + 1)}>重试</button></> : "正在打开日记…"}</div></main>;
}
