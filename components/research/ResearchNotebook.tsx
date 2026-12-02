"use client";
import { useMemo, useState } from "react";
import { StudyVocabulary } from "@/components/StudyVocabulary";
import { StudyWordContent } from "@/components/StudyWord";
import study from "@/components/StudyPanel.module.css";
import type { Entry } from "@/lib/researchLibrary";
import type { VocabularyEntry } from "@/types/vocabulary";
import { researchVocabularyEntry } from "@/lib/researchVocabulary";
import { Dialog } from "./Dialog";

export default function ResearchNotebook({
  rows,
  openPaper,
}: {
  rows: Entry[];
  openPaper: (id: string) => void;
}) {
  const snapshot = useMemo(
    () => ({
      entries: rows.map(researchVocabularyEntry),
      cards: [],
      serverNow: new Date().toISOString(),
    }),
    [rows],
  );
  const [entry, setEntry] = useState<VocabularyEntry | null>(null);
  return (
    <>
      <div className={study.dialog + " rs-notebook"} data-vocabulary-scroll>
        <StudyVocabulary
          snapshot={snapshot}
          onOpen={setEntry}
          privateCollection
        />
      </div>
      {entry && (
        <Dialog title="生词详情" close={() => setEntry(null)}>
          <div className={study.dialog + " rs-word-details"}>
            <StudyWordContent
              entry={entry}
              onSource={() => {
                const row = rows.find((r) => r.id === entry.id);
                if (row?.paper) openPaper(row.paper);
              }}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
