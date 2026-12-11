import {cookies} from "next/headers";
import {dotCookie,readGrant} from "@/lib/personalContext";
import {experimentLog,journalDay} from "@/lib/personalJournalServer";
import {validDay} from "@/lib/personalJournal";
import {accountFetch} from "@/lib/accountStore";
import {todoPrivateHeaders,todoResponse} from "@/lib/privateTodoAccess";

export async function GET(req:Request) {
  const grant = await readGrant((await cookies()).get(dotCookie)?.value);
  if (!grant) return todoResponse({},401);
  const q = new URL(req.url).searchParams, day = q.get("day"), digest = q.get("file");
  if ((!validDay(day) && day !== "experiment") || !digest || !/^[0-9a-f]{64}$/.test(digest)) return todoResponse({},404);
  const doc = day === "experiment" ? await experimentLog(grant.owner_id) : await journalDay(grant.owner_id, day);
  if (!doc.blocks.some(block => block.kind === "image" && block.file === digest)) return todoResponse({},404);
  const [file] = await accountFetch<{content:string;mime:string}[]>("personal_journal_files?select=content,mime&owner_id=eq."+grant.owner_id+"&digest=eq."+digest);
  if (!file || !["image/jpeg","image/png","image/gif","image/webp"].includes(file.mime)) return todoResponse({},404);
  return new Response(new Uint8Array(Buffer.from(file.content.slice(2),"hex")), {headers:{...todoPrivateHeaders,"Content-Type":file.mime,"X-Content-Type-Options":"nosniff"}});
}
