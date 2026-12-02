import { accountFetch } from "@/lib/accountStore";
import {
  body,
  check,
  label,
  ownerRoute,
  rows,
  uuid,
  insertEntry,
} from "@/lib/researchServer";
import {
  defaults,
  validSettings,
  type Settings,
  type Entry,
  type ResearchNode,
} from "@/lib/researchLibrary";
import { todoPrivateHeaders, todoResponse } from "@/lib/privateTodoAccess";
import {
  normalizeDocumentSource,
  MAX_DOCUMENT_TEXT,
} from "@/lib/documentSource";
import type { ImportedArticle } from "@/types/article";
import type { DocumentPenRect } from "@/lib/documentPen";
export const dynamic = "force-dynamic";
export function HEAD() {
  return ownerRoute(
    async () =>
      new Response(null, { status: 204, headers: todoPrivateHeaders }),
  );
}
export function GET(request: Request) {
  return ownerRoute(async (owner) => {
    const query = new URL(request.url).searchParams,
      filter = "owner_id=eq." + owner;
    const id = query.get("paper");
    if (id) {
      check(uuid(id));
      const [papers, entries] = await Promise.all([
        accountFetch<{ article: ImportedArticle }[]>(
          "research_nodes?select=article&" +
            filter +
            "&id=eq." +
            id +
            "&kind=neq.folder",
        ),
        rows<Entry>(
          "research_entries?select=id,kind,paper,data,created_at&" +
            filter +
            "&paper=eq." +
            id +
            "&order=created_at,id",
        ),
      ]);
      return papers[0]
        ? todoResponse({ ...papers[0], entries })
        : todoResponse({ error: "找不到论文。" }, 404);
    }
    if (query.has("words"))
      return todoResponse(
        await rows<Entry>(
          "research_entries?select=id,kind,paper,data,created_at&" +
            filter +
            "&kind=eq.word&order=created_at.desc,id",
        ),
      );
    const [nodes, prefs] = await Promise.all([
      rows<ResearchNode>(
        "research_nodes?select=id,parent,kind,name,created_at,document:article->document&" +
          filter +
          "&order=created_at,id",
      ),
      accountFetch<{ settings: Settings }[]>(
        "research_preferences?select=settings&" + filter,
      ),
    ]);
    return todoResponse({ nodes, settings: prefs[0]?.settings ?? defaults });
  });
}
export function POST(request: Request) {
  return ownerRoute(async (owner) => {
    const b = await body(request, 8 * 1024 * 1024);
    if (b.op === "settings") {
      check(validSettings(b.settings));
      await accountFetch("research_preferences?on_conflict=owner_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ owner_id: owner, settings: b.settings }),
      });
      return todoResponse({ ok: true });
    }
    check(uuid(b.id));
    const filter = "owner_id=eq." + owner + "&id=eq." + b.id;
    if (b.op === "rename") {
      check(label(b.name, 240));
      const updated = await accountFetch<unknown[]>(
        "research_nodes?" + filter,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ name: b.name.trim() }),
        },
      );
      check(updated.length);
      return todoResponse({ ok: true });
    }
    if (b.op === "removeEntry") {
      await accountFetch(
        "research_entries?" + filter + "&kind=in.(note,word)",
        { method: "DELETE" },
      );
      return todoResponse({ ok: true });
    }
    if (b.op === "note" || b.op === "word") {
      check(
        uuid(b.paper) &&
          label(b.text, 24000) &&
          typeof b.detail === "string" &&
          b.detail.length <= 24000,
      );
      const paper = await accountFetch<unknown[]>(
        "research_nodes?select=id&owner_id=eq." +
          owner +
          "&kind=neq.folder&id=eq." +
          b.paper,
      );
      check(paper.length);
      if (b.op === "note")
        check(
          Array.isArray(b.rects) &&
            b.rects.length > 0 &&
            b.rects.length <= 400 &&
            b.rects.every(
              (r: DocumentPenRect) =>
                r &&
                /^(pdf|word):\d{1,3}$/.test(r.page) &&
                [r.x, r.y, r.width].every(
                  (n) => Number.isFinite(n) && n >= 0 && n <= 1,
                ),
            ),
        );
      const input = b.importedLearning;
      let learning;
      if (b.op === "word" && input !== undefined) {
        check(
          input &&
            typeof input === "object" &&
            !Array.isArray(input) &&
            JSON.stringify(input).length <= 96000,
        );
        const fields = input as Record<string, unknown>;
        const keys = [
          "word",
          "lemma",
          "phonetic",
          "phoneticFor",
          "partOfSpeech",
          "basicMeaning",
          "contextMeaning",
          "sentenceTranslation",
          "usageNote",
          "collocation",
          "exampleEnglish",
          "exampleChinese",
          "previousSentence",
          "nextSentence",
        ];
        learning = Object.fromEntries(
          keys.flatMap((key) => {
            const val = fields[key];
            return typeof val === "string" ? [[key, val.slice(0, 24000)]] : [];
          }),
        );
      }
      await insertEntry(owner, b.id, b.paper, b.op, {
        text: b.text,
        detail: b.detail,
        ...(b.op === "note"
          ? { rects: b.rects }
          : {
              ...(b.entryKind === "sentence" ? { entryKind: "sentence" } : {}),
              ...(learning ? { importedLearning: learning } : {}),
              phonetic: String(b.phonetic ?? "").slice(0, 200),
              sentence: String(b.sentence ?? "").slice(0, 8000),
            }),
      });
      return todoResponse({ ok: true });
    }
    check(b.parent === null || uuid(b.parent));
    check(b.op === "move" || b.op === "folder" || b.op === "paper");
    let article: ImportedArticle | null = null;
    if (b.op === "paper") {
      const a = b.article as ImportedArticle;
      const doc = normalizeDocumentSource(a?.document);
      check(
        doc &&
          Array.isArray(a.blocks) &&
          a.blocks.length <= 100000 &&
          a.blocks.every(
            (v) =>
              v &&
              label(v.id, 200) &&
              typeof v.text === "string" &&
              v.text.length <= 4000,
          ),
      );
      const blocks = a.blocks.map((v) => ({
        id: v.id,
        type: "paragraph" as const,
        text: v.text!,
      }));
      const text = blocks.map((v) => v.text).join("\n\n");
      check(text.length <= MAX_DOCUMENT_TEXT);
      article = {
        document: doc,
        blocks,
        text,
        title: String(b.name).slice(0, 240),
        url: "",
        siteName: doc.format.toUpperCase(),
      };
    }
    if (b.op !== "move") check(label(b.name, 240));
    await accountFetch("rpc/research_place", {
      method: "POST",
      body: JSON.stringify({
        p_owner: owner,
        p_id: b.id,
        p_parent: b.parent,
        p_create: b.op !== "move",
        p_name: b.name ?? null,
        p_kind: article?.document?.format ?? "folder",
        p_article: article,
      }),
    });
    return todoResponse({ ok: true });
  });
}
