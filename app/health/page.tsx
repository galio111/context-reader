import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { sleepConnectionStatus } from "@/lib/intervalsSleepServer";
import { recentSleep } from "@/lib/personalContext";
import { SleepLog } from "@/components/personal/SleepLog";
import { redirect } from "next/navigation";
export default async function Page() {
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner") redirect("/login?next=/health");
  const [recent,connection]=await Promise.all([recentSleep(a.id,60),sleepConnectionStatus(a.id)]);
  return <SleepLog recent={recent} connection={connection}/>;
}
