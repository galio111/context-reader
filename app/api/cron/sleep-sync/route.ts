import { timingSafeEqual } from "node:crypto";
import { runSleepSync } from "@/lib/intervalsSleepServer";
export const dynamic="force-dynamic";
export async function POST(req:Request) {
  const token=process.env.CRON_SECRET?.trim();
  const actual=Buffer.from(req.headers.get("authorization") || ""),expected=Buffer.from("Bearer "+token);
  const headers={"Cache-Control":"private, no-store"};
  if(!token || actual.length!==expected.length || !timingSafeEqual(actual,expected)) return Response.json({ok:false},{status:401,headers});
  try {return Response.json({ok:true,...await runSleepSync()},{headers});}
  catch {return Response.json({ok:false},{status:503,headers});}
}
