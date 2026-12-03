import type { ImportedArticle } from "@/types/article";
import type { DocumentPenRect, DocumentPenColor } from "./documentPen";

export type ResearchNode = {
  id: string;
  parent: string | null;
  kind: "folder" | "pdf" | "docx";
  name: string;
  created_at: string;
  coverVersion?: string | null;
  openingText?: string | null;
  document?: ImportedArticle["document"];
};
export type Settings = {
  shortcut: "Control" | "Alt" | "Shift" | "Meta";
  questions: string[];
};
export const defaults: Settings = {
  shortcut: "Control",
  questions: [
    "这篇文章的研究思路是什么？",
    "文章的创新点在哪里，证据有多强？",
    "作者做了哪些测试，各自验证了什么？",
  ],
};
export type Entry = {
  id: string;
  paper: string;
  kind: "note" | "word" | "chat";
  created_at: string;
  data: {
    text: string;
    detail: string;
    annotationType?: "comment" | "underline";
    color?: DocumentPenColor;
    rects?: DocumentPenRect[];
    phonetic?: string;
    sentence?: string;
    entryKind?: "sentence";
    importedLearning?: Partial<import("@/types/vocabulary").VocabularyEntry>;
  };
};
export function annotationType(entry:Entry) {
  return entry.data.annotationType ?? (entry.data.detail?.trim() ? "comment" : "underline");
}
export type Paper = { article: ImportedArticle; entries: Entry[] };
export function breadcrumbs(nodes: ResearchNode[], id: string | null) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const result: ResearchNode[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const n = byId.get(id);
    if (!n) break;
    result.unshift(n);
    id = n.parent;
  }
  return result;
}
export function validSettings(value: unknown): value is Settings {
  const s = value as Partial<Settings> | null;
  return (
    !!s &&
    ["Control", "Alt", "Shift", "Meta"].includes(String(s.shortcut)) &&
    Array.isArray(s.questions) &&
    s.questions.length <= 12 &&
    s.questions.every(
      (q) => typeof q === "string" && q.trim().length > 0 && q.length <= 300,
    )
  );
}
export function researchEvidence(
  article: ImportedArticle,
  question: string,
  quote: string,
) {
  const all = article.blocks.flatMap((b) =>
    b.text ? [{ id: b.id, type: "paragraph" as const, text: b.text }] : [],
  );
  if (all.length <= 240 && all.reduce((n, b) => n + b.text.length, 0) <= 60000)
    return all;
  const terms = Array.from(
    new Set(
      (question + " " + quote)
        .toLowerCase()
        .match(/[a-z0-9-]{3,}|[\u3400-\u9fff]{2,}/g) ?? [],
    ),
  );
  // The reader asks in Chinese even when the methods and results are in English.
  const sections: [RegExp, string[]][] = [
    [/方法|测试|实验|表征|测量/, ["method", "characterization", "measured", "analysis", "experimental", "spectroscop"]],
    [/创新|贡献|优势|对照/, ["novel", "compared", "control", "previous", "improved", "contrast"]],
    [/思路|主旨|结论|局限/, ["abstract", "objective", "hypothes", "conclusion", "limitation", "demonstrate"]],
  ];
  for (const [pattern,words] of sections) if(pattern.test(question))terms.push(...words);
  const relevance = all
    .map((b, i) => ({
      i,
      score: terms.reduce(
        (n, t) => n + (b.text.toLowerCase().includes(t) ? 1 : 0),
        0,
      ),
    }))
    .filter((b) => b.score)
    .sort((a, b) => b.score - a.score);
  const chosen = new Set<number>();
  let used = 0;
  function add(i: number) {
    const b = all[i];
    if (
      b &&
      !chosen.has(i) &&
      chosen.size < 240 &&
      used + b.text.length <= 60000
    ) {
      chosen.add(i);
      used += b.text.length;
    }
  }
  for (const r of relevance.slice(0, 14)) add(r.i);
  for (let i = 0; i < 6; i++) {
    add(i);
    add(all.length - 1 - i);
  }
  for (let i = 0; i < 80; i++) add(Math.floor((i * (all.length - 1)) / 79));
  for (const r of relevance) {
    add(r.i);
    add(r.i - 1);
    add(r.i + 1);
  }
  all.forEach((_, i) => add(i));
  return [...chosen].sort((a, b) => a - b).map((i) => all[i]);
}
