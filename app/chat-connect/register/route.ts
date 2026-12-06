import { privateHeaders,registerClient } from "@/lib/chatOAuth";
import { readJsonBody } from "@/lib/limitedBody";
export async function POST(req:Request){
  const data=await readJsonBody<{redirect_uris?:unknown;token_endpoint_auth_method?:unknown}>(req,10000).catch(()=>null);
  const result=data&&registerClient(data.redirect_uris,data.token_endpoint_auth_method??"client_secret_basic");
  return Response.json(result??{error:"invalid_client_metadata"},{status:result?201:400,headers:privateHeaders});
}
