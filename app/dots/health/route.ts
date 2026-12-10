import { cookies } from "next/headers";
import { dotCookie, readGrant } from "@/lib/personalContext";
import { dotHealthReport, dotSleepDay } from "@/lib/dotHealth";
import { shanghaiDay } from "@/lib/healthTrends";
import { watchDay } from "@/lib/watchMetrics";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store",Vary:"Cookie","X-Robots-Tag":"noindex, nofollow"};
export async function GET(req: Request) {
  const grant = await readGrant((await cookies()).get(dotCookie)?.value);
  if (!grant) return Response.json({error:"dot_login_required"}, {status:401,headers});
  const params = new URL(req.url).searchParams;
  const day = params.get("day");
  if (day !== null) {
    if (!watchDay(day) || day < "2000-01-01" || day > shanghaiDay(new Date())) return Response.json({error:"invalid_day"}, {status:400,headers});
    const report = await dotSleepDay(grant,day);
    return report ? Response.json(report,{headers}) : Response.json({error:"sleep_not_shared"}, {status:403,headers});
  }
  const days = params.get("days") ?? "7";
  if (days!=="7" && days!=="30") return Response.json({error:"days_must_be_7_or_30"}, {status:400,headers});
  const report = await dotHealthReport(grant,days==="7"?7:30);
  return report ? Response.json(report,{headers}) : Response.json({error:"health_not_shared"}, {status:403,headers});
}
