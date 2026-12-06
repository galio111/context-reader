import { privateHeaders,authenticateClient,exchange } from "@/lib/chatOAuth";
import { readRequestBytes } from "@/lib/limitedBody";
export async function POST(req:Request){
  const bytes=await readRequestBytes(req,12000).catch(()=>null);
  const p=new URLSearchParams(bytes?new TextDecoder().decode(bytes):"");
  let id:string|null=null;
  try{id=authenticateClient(p,req.headers.get("authorization"));}catch{}
  if(!id)return Response.json({error:"invalid_client"},{status:401,headers:privateHeaders});
  const result=await exchange(p,id);
  return Response.json(result??{error:"invalid_grant"},{status:result?200:400,headers:privateHeaders});
}
