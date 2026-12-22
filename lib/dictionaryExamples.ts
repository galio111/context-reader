import type { DictionaryExample } from "@/types/dictionary";

export function parseAdditionalDictionaryExamples(value: unknown, primaryEnglish: string): DictionaryExample[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set([primaryEnglish.trim().toLowerCase()]);
  const examples: DictionaryExample[] = [];
  for (const item of value) {
    const exampleEnglish = typeof item?.exampleEnglish === "string" ? item.exampleEnglish.trim() : "";
    const exampleChinese = typeof item?.exampleChinese === "string" ? item.exampleChinese.trim() : "";
    const key = exampleEnglish.toLowerCase();
    if (!exampleEnglish || !exampleChinese || seen.has(key)) continue;
    seen.add(key);
    examples.push({ exampleEnglish, exampleChinese });
    if (examples.length === 2) break;
  }
  return examples.length ? examples : undefined;
}
