import { authRequest,categories,issuer,issueCode,privateHeaders,type Category } from "@/lib/chatOAuth";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { readFormDataBody } from "@/lib/limitedBody";
export async function POST(req:Request){
  if(req.headers.get("origin")!==issuer)return new Response(null,{status:403});
  const owner=await privateTodoAccess();
  if(owner.kind!=="owner")return new Response(null,{status:403});
  const form=await readFormDataBody(req,12000).catch(()=>null);
  const request=authRequest(new URLSearchParams(String(form?.get("request")||"")));
  const allowed=Array.from(new Set(form?.getAll("category")??[])).filter((k):k is Category=>typeof k==="string"&&Object.hasOwn(categories,k));
  if(!request||!allowed.length)return new Response("请返回并选择至少一项授权范围。",{status:400,headers:privateHeaders});
  const url=await issueCode(owner.id,request,allowed);
  return new Response(null,{status:303,headers:{...privateHeaders,Location:url.href}});
}
