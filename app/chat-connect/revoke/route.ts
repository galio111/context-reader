import { issuer,privateHeaders,revokeChat } from "@/lib/chatOAuth";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
export async function POST(req:Request){
  if(req.headers.get("origin")!==issuer)return new Response(null,{status:403});
  const owner=await privateTodoAccess();
  if(owner.kind!=="owner")return new Response(null,{status:403});
  await revokeChat(owner.id);
  return new Response(null,{status:303,headers:{...privateHeaders,Location:issuer+"/connections"}});
}
