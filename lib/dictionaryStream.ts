import { parseAdditionalDictionaryExamples } from "./dictionaryExamples";
import type { DictionaryResult } from "@/types/dictionary";
import { normalizeDictionarySpelling } from "@/lib/dictionarySpelling";
import { pronunciationTargetMatches } from "@/lib/pronunciation";
import { normalizeDictionaryQuery, normalizeStandaloneDictionaryCacheItem, type StandaloneDictionaryCacheItem } from "./dictionaryResultSnapshot";

type DictionaryStreamEvent =
  | {
    type: "head";
    query?: string;
    lemma?: string;
    phonetic?: string;
    phoneticFor?: string;
    pronunciations?: DictionaryResult["pronunciations"];
    direction?: "en_to_cn" | "cn_to_en";
    inputStatus?: "valid" | "inflection" | "ambiguous" | "misspelled";
    suggestedQuery?: string;
  }
  | { type: "sense"; headword?: string; headwordNote?: string; partOfSpeech?: string; meaning?: string; phonetic?: string; register?: string; patterns?: unknown; usageNote?: string; exampleEnglish?: string; exampleChinese?: string; additionalExamples?: unknown }
  | { type: "verbForms"; pastTense?: string; pastParticiple?: string; presentParticiple?: string }
  | { type: "usage"; essence?: string; value?: string }
  | { type: "collocation"; phrase?: string; meaning?: string; exampleEnglish?: string; value?: string }
  | { type: "wordFamily"; word?: string; partOfSpeech?: string; meaning?: string; value?: string }
  | { type: "synonym"; word?: string; difference?: string; value?: string }
  | { type: "mistake"; value?: string }
  | { type: "memory"; value?: string }
  | { type: "done" }
  | { type: "savedDictionary"; snapshot?: unknown };

export interface ParsedDictionaryStream {
  result: DictionaryResult;
  complete: boolean;
  eventCount: number;
  savedSnapshot?: StandaloneDictionaryCacheItem;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseEvent(line: string): DictionaryStreamEvent | null {
  const candidate = line.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  if (!candidate.startsWith("{") || !candidate.endsWith("}")) return null;
  try {
    const value = JSON.parse(candidate) as { type?: unknown };
    return typeof value.type === "string" ? value as DictionaryStreamEvent : null;
  } catch {
    return null;
  }
}

export function parseDictionaryStream(text: string, fallbackQuery: string): ParsedDictionaryStream {
  const result: DictionaryResult = {
    query: fallbackQuery,
    lemma: fallbackQuery,
    phonetic: "",
    phoneticFor: "",
    direction: /[\u3400-\u9fff\uf900-\ufaff]/u.test(fallbackQuery) ? "cn_to_en" : "en_to_cn",
    inputStatus: "valid",
    suggestedQuery: "",
    senses: [],
    verbForms: null,
    usageGuide: "",
    collocations: [],
    wordFamily: [],
    synonyms: [],
    commonMistakes: [],
    memoryTip: "",
  };
  let complete = false;
  let eventCount = 0;
  let savedSnapshot: StandaloneDictionaryCacheItem | undefined;

  for (const line of text.split(/\r?\n/)) {
    const event = parseEvent(line);
    if (!event) continue;
    eventCount += 1;
    switch (event.type) {
      case "head":
        result.query = fallbackQuery;
        result.lemma = clean(event.lemma) || result.query;
        result.phonetic = pronunciationTargetMatches(clean(event.phoneticFor), fallbackQuery)
          ? clean(event.phonetic)
          : "";
        result.phoneticFor = result.phonetic ? fallbackQuery : "";
        result.pronunciations = event.pronunciations;
        result.direction = /[\u3400-\u9fff\uf900-\ufaff]/u.test(fallbackQuery)
          ? "cn_to_en"
          : "en_to_cn";
        result.inputStatus =
          event.inputStatus === "inflection" || event.inputStatus === "ambiguous" || event.inputStatus === "misspelled"
            ? event.inputStatus
            : "valid";
        result.suggestedQuery = clean(event.suggestedQuery);
        break;
      case "sense": {
        const meaning = clean(event.meaning);
        if (!meaning || result.senses.length >= 8) break;
        result.senses.push({
          headword: clean(event.headword),
          headwordNote: clean(event.headwordNote),
          partOfSpeech: clean(event.partOfSpeech) || "词性待确认",
          meaning,
          phonetic: clean(event.phonetic),
          register: clean(event.register) || "常用",
          patterns: Array.isArray(event.patterns) ? event.patterns.map(clean).filter(Boolean).slice(0, 2) : undefined,
          usageNote: clean(event.usageNote),
          exampleEnglish: clean(event.exampleEnglish),
          exampleChinese: clean(event.exampleChinese),
          additionalExamples: parseAdditionalDictionaryExamples(event.additionalExamples, clean(event.exampleEnglish)),
        });
        if (result.direction === "cn_to_en" && result.senses.length === 1) {
          result.lemma = meaning;
          result.phonetic = clean(event.phonetic) || result.phonetic;
          result.phoneticFor = result.phonetic ? meaning : "";
        }
        break;
      }
      case "usage":
        result.essence = clean(event.essence);
        result.usageGuide = clean(event.value);
        break;
      case "verbForms":
        result.verbForms = {
          pastTense: clean(event.pastTense),
          pastParticiple: clean(event.pastParticiple),
          presentParticiple: clean(event.presentParticiple),
        };
        break;
      case "collocation": {
        const phrase = clean(event.phrase) || clean(event.value);
        if (!phrase || result.collocations.length >= 6) break;
        result.collocations.push({
          phrase,
          meaning: clean(event.meaning),
          exampleEnglish: clean(event.exampleEnglish),
        });
        break;
      }
      case "wordFamily": {
        const word = clean(event.word) || clean(event.value);
        if (!word || result.wordFamily.length >= 5) break;
        result.wordFamily.push({ word, partOfSpeech: clean(event.partOfSpeech), meaning: clean(event.meaning) });
        break;
      }
      case "synonym": {
        const word = clean(event.word) || clean(event.value);
        if (!word || result.synonyms.length >= 5) break;
        result.synonyms.push({ word, difference: clean(event.difference) });
        break;
      }
      case "mistake": {
        const value = clean(event.value);
        if (value && result.commonMistakes.length < 4) result.commonMistakes.push(value);
        break;
      }
      case "memory":
        result.memoryTip = clean(event.value);
        break;
      case "done":
        complete = true;
        break;
      case "savedDictionary": {
        const snapshot = normalizeStandaloneDictionaryCacheItem(event.snapshot);
        if (complete && snapshot?.normalizedQuery === normalizeDictionaryQuery(fallbackQuery)) savedSnapshot = snapshot;
        break;
      }
    }
  }

  return { result: savedSnapshot?.result ?? normalizeDictionarySpelling(result, fallbackQuery), complete, eventCount, savedSnapshot };
}

export function isCompleteDictionaryResult(parsed: ParsedDictionaryStream): boolean {
  if (!parsed.result.query.trim()) return false;
  if (parsed.result.inputStatus === "misspelled") {
    return Boolean(parsed.result.suggestedQuery.trim()) && parsed.eventCount > 0;
  }
  return parsed.complete && parsed.result.senses.length > 0;
}
