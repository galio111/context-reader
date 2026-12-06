import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { accountFetch } from "@/lib/accountStore";
import { DotsConnection } from "@/components/personal/DotsConnection";
import { redirect } from "next/navigation";
export default async function Page() {
  const a=await privateTodoAccess(false);
  if(a.kind!=="owner") redirect("/login?next=/connections");
  const [grant]=await accountFetch<{expires_at:string;include_sleep:boolean;include_health:boolean;include_health_summary:boolean}[]>("personal_dot_grants?select=expires_at,include_sleep,include_health,include_health_summary&owner_id=eq."+a.id+"&expires_at=gt."+encodeURIComponent(new Date().toISOString()));
  const chat=await accountFetch<{id:string}[]>("personal_chat_mcp_grants?select=id&owner_id=eq."+a.id+"&access_hash=not.is.null&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&limit=1");
  return <DotsConnection current={grant || null} chatConnected={chat.length>0}/>;
}
