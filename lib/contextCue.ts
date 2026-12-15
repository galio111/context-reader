type CueSource = { contextMeaning?: string; usageNote?: string; basicMeaning?: string };

// A cloze hint is displayed before recall. Reject Latin text entirely so that
// inflections, partial phrases and mixed-case spellings cannot reveal the answer.
export function isContextGloss(value: unknown, usageNote?: unknown): boolean {
  if (typeof value !== "string") return false;
  const gloss = value.normalize("NFKC").trim();
  return gloss.length <= 40 && /\p{Script=Han}/u.test(gloss)
    && !/[\p{Script=Latin}\r\n]/u.test(gloss)
    && gloss !== String(usageNote ?? "").normalize("NFKC").trim();
}

// Older snapshots may contain a whole lesson in both fields. Only recover
// an explicit definition; never guess the intended sense from a list of senses.
export function contextCue({ contextMeaning, usageNote, basicMeaning }: CueSource): string {
  const meaning = contextMeaning?.trim() ?? "";
  if (isContextGloss(meaning, usageNote)) return meaning;
  const definition = meaning.match(/^(?:这里的?|此处的?|本句中?)?\s*[\p{Script=Latin}\s'’-]+\s*(?:指的是|指|表示|意为|意思是)\s*[“「]?([^，。；！？”」,;!?\n]+)/u)?.[1]?.trim();
  if (definition && isContextGloss(definition, usageNote)) return definition;
  const basic = basicMeaning?.trim();
  return basic && isContextGloss(basic, usageNote) && !/[；;、]/.test(basic) ? basic : "暂无中文提示";
}
