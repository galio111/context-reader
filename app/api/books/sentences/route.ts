import { NextResponse } from "next/server";
import { studyOwner } from "@/lib/studyAuth";
import { readJsonBody } from "@/lib/limitedBody";
import { extensionSelectionMode } from "@/lib/browserExtensionSelection";
import { saveSelectedSentence, SavedSentenceWriteError } from "@/lib/savedSentencesServer";
import { reconcileStudyCards } from "@/lib/studyStore";

export async function POST(request: Request) {
  const owner = await studyOwner(request);
  if (!owner) return NextResponse.json({ error: "请重新登录后收藏。" }, { status: 403 });
  const data = await readJsonBody<{ original?: string; translation?: string }>(request, 128 * 1024).catch(() => null);
  if (typeof data?.original !== "string" || extensionSelectionMode(data.original) !== "translation" ||
      typeof data.translation !== "string" || !data.translation.trim() || data.translation.length > 24000) {
    return NextResponse.json({ error: "请选择完整的原文和译文。" }, { status: 400 });
  }
  try {
    const entry = await saveSelectedSentence(owner, data.original.trim(), data.translation.trim());
    await reconcileStudyCards(owner, entry);
    return NextResponse.json({ saved: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof SavedSentenceWriteError ? e.message : "收藏未完成，请重试。" },
      { status: e instanceof SavedSentenceWriteError ? e.status : 503 });
  }
}
