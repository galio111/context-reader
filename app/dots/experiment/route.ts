import { cookies } from "next/headers";
import { dotCookie, readGrant } from "@/lib/personalContext";
import { archivePage } from "@/lib/dotArchive";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store", Vary:"Cookie", "X-Robots-Tag":"noindex, nofollow"};

export async function GET(req: Request) {
  const grant = await readGrant((await cookies()).get(dotCookie)?.value);
  if (!grant) return Response.json({error:"dot_login_required"}, {status:401, headers});
  const raw = new URL(req.url).searchParams.get("offset") ?? "0";
  if (!/^\d{1,9}$/.test(raw)) return Response.json({error:"invalid_offset"}, {status:400, headers});

  const offset = Number(raw);
  const {records, next} = await archivePage(grant, "experiment", {offset});
  return Response.json({
    records,
    next: next ? "/dots/experiment?offset=" + (offset + records.length) : null,
    photos: "/dots?photos=experiment",
  }, {headers});
}
