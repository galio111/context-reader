import { NextResponse } from "next/server";
import { dotCookie,readGrant } from "@/lib/personalContext";
import { requestExternalOrigin } from "@/lib/requestSecurity";
import { readRequestBytes } from "@/lib/limitedBody";
export async function POST(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return new Response(null,{status:403});
  let code:string|null=null;
  try{code=new URLSearchParams(new TextDecoder().decode(await readRequestBytes(req,1024))).get("code");}catch{}
  const grant=await readGrant(code || "");
  const response=new NextResponse(null,{status:303,headers:{Location:new URL(grant?"/dots":"/dots?invalid=1",process.env.CONTEXT_READER_RUNTIME_MODE==="mainland"?"https://context-reader.com":req.url).href,"Cache-Control":"private, no-store"}});
  if(grant && code) response.cookies.set(dotCookie,code,{path:"/dots",secure:process.env.NODE_ENV==="production",httpOnly:true,sameSite:"strict",expires:new Date(grant.expires_at)});
  return response;
}
