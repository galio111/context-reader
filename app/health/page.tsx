import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { recentSleep } from "@/lib/personalContext";
import { SleepLog } from "@/components/personal/SleepLog";
import { redirect } from "next/navigation";
export default async function Page() {
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner") redirect("/login?next=/health");
  return <SleepLog recent={await recentSleep(a.id,60)}/>;
}
