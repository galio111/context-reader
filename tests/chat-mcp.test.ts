import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerClient,authRequest,authenticateClient,issuer,resource,issueCode,exchange,readChatGrant,revokeChat } from "../lib/chatOAuth";
import { chatContext } from "../lib/chatContext";
import { POST } from "../app/mcp/route";
import { personalRoute,safeReturnPath } from "../lib/personalRoutes";

test("ChatGPT uses separate owner consent, PKCE, expiring rotating grants and read-only tools",async t=>{
  const previousEnv=process.env;
  process.env={...previousEnv,SUPABASE_SERVICE_ROLE_KEY:"fixture-test-only",SUPABASE_URL:"http://localhost:3011"};
  t.after(()=>{process.env=previousEnv});
  const uri="https://chatgpt.com/connector_platform_oauth_redirect";
  const verifier="a".repeat(64);
  const p=new URLSearchParams({redirect_uri:uri,scope:"context.read offline_access",response_type:"code",resource,state:"fixture",
    code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"});
  assert.equal(registerClient(["https://example.org/callback"],"none"),null);
  const client=registerClient([uri],"none")!;
  p.set("client_id",client.client_id);
  const request=authRequest(p)!;assert.ok(request);
  assert.equal(authRequest(new URLSearchParams({...Object.fromEntries(p),redirect_uri:issuer})),null);
  assert.equal(authRequest(new URLSearchParams({...Object.fromEntries(p),resource:issuer})),null);
  assert.equal(authenticateClient(p,null),client.client_id);
  const confidential=registerClient([uri],"client_secret_post")!;
  assert.equal(authenticateClient(new URLSearchParams({client_id:confidential.client_id}),null),null);
  let row:Record<string,unknown>|null=null;let active=true;
  t.mock.method(globalThis,"fetch",async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(String(input));
    if(url.pathname.endsWith("personal_todo_owner_active"))return Response.json(active);
    if(url.pathname.endsWith("/personal_watch_days")) return Response.json([{day:"2026-01-02",metrics:{DeepSleep:3600,REMSleep:0,sleepScore:85}}]);
    if(["personal_sleep","personal_sleep_totals","personal_watch_activities","personal_sleep_connections"].some(table=>url.pathname.endsWith("/"+table))) return Response.json([]);
    assert.ok(url.pathname.endsWith("personal_chat_mcp_grants"));
    const body=init?.body?JSON.parse(String(init.body)):null;
    if(init?.method==="POST"){row=body;return new Response(null,{status:204});}
    const match=row && [...url.searchParams].every(([k,v])=>v.startsWith("eq.")?String(row![k])===v.slice(3):v.startsWith("gt.")?String(row![k])>v.slice(3):true);
    if(init?.method==="DELETE"){row=null;return new Response(null,{status:204});}
    if(match&&init?.method==="PATCH")Object.assign(row!,body);
    return Response.json(match?[row]:[]);
  });
  const codeUrl=await issueCode("fixture",request,["health"]);
  assert.equal(codeUrl.origin,"https://chatgpt.com");assert.equal(codeUrl.searchParams.get("iss"),issuer);
  const tokenRequest=new URLSearchParams({grant_type:"authorization_code",code:codeUrl.searchParams.get("code")!,code_verifier:verifier,redirect_uri:uri});
  assert.equal(await exchange(new URLSearchParams({...Object.fromEntries(tokenRequest),code_verifier:"b".repeat(64)}),request.id),null);
  const tokens=await exchange(tokenRequest,request.id);assert.ok(tokens?.refresh_token);
  assert.equal(await exchange(tokenRequest,request.id),null);
  assert.deepEqual((await readChatGrant("Bearer "+tokens.access_token))?.categories,["health"]);
  const refresh=new URLSearchParams({grant_type:"refresh_token",refresh_token:tokens.refresh_token});
  const rotated=await exchange(refresh,request.id);assert.ok(rotated);
  assert.equal(await exchange(refresh,request.id),null);
  assert.equal(await readChatGrant("Bearer "+tokens.access_token),null);
  await assert.rejects(chatContext("fixture",["health"],{section:"journal_day"}),/授权/);
  const call=(method:string,params:object={})=>POST(new Request(resource,{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));
  assert.equal((await (await call("tools/list")).json()).result.tools[0].annotations.readOnlyHint,true);
  const unauth=await call("tools/call",{name:"read_personal_context",arguments:{section:"health_day"}});
  assert.equal(unauth.status,401);assert.match(unauth.headers.get("WWW-Authenticate")||"",/oauth-protected-resource/);
  const daily = await POST(new Request(resource,{method:"POST",headers:{Authorization:"Bearer "+rotated.access_token},
    body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"read_personal_context",arguments:{section:"health_day",day:"2026-01-02"}}})}));
  const {result} = await daily.json();
  assert.equal(result.structuredContent.sleep,null);
  const {measurementSummary} = JSON.parse(result.content[0].text);
  assert.equal(measurementSummary,result.structuredContent.measurementSummary);
  assert.match(measurementSummary,/深睡 60 分钟/);
  assert.match(measurementSummary,/快速眼动睡眠 0 分钟/);
  assert.match(measurementSummary,/睡眠评分 85 分/);
  assert.doesNotMatch(measurementSummary,/浅睡/);
  active=false;assert.equal(await readChatGrant("Bearer "+rotated.access_token),null);
  active=true;await revokeChat("fixture");assert.equal(await readChatGrant("Bearer "+rotated.access_token),null);
  assert.equal(personalRoute("/chat-connect/approve","POST"),"owner");assert.equal(personalRoute("/chat-connect/revoke","POST"),"owner");
  assert.equal(safeReturnPath("/chat-connect/authorize?state=x"),"/chat-connect/authorize?state=x");
});

test("stateless ChatGPT discovery and calls share the negotiated result format", async () => {
  const version = "2026-07-28";
  const meta = { "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "fixture", version: "1" } };
  const request = (method: string, params: object = {}, headers: Record<string, string> = {}) => POST(new Request(resource, {
    method: "POST", headers: { "MCP-Protocol-Version": version, "Mcp-Method": method, ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: "fixture-1", method, params: { _meta: meta, ...params } }),
  }));
  const discovery = await (await request("server/discover")).json();
  assert.equal(discovery.result.resultType, "complete");
  assert.ok(discovery.result.supportedVersions.includes(version));
  assert.equal(discovery.result._meta["io.modelcontextprotocol/serverInfo"].name, "context-reader");
  const list = await (await request("tools/list")).json();
  assert.equal(list.result.resultType, "complete");
  assert.deepEqual(list.result.tools[0].outputSchema.required, ["section", "retrievedAt", "timeZone", "url"]);
  const args = { name: "read_personal_context", arguments: { section: "study_day" } };
  assert.equal((await request("tools/call", args, { "Mcp-Name": args.name })).status, 401);
  assert.equal((await request("tools/call", args, { "Mcp-Name": "other" })).status, 400);
  assert.equal((await request("tools/list", {}, { "Mcp-Method": "tools/call" })).status, 400);
  assert.equal((await request("other")).status, 404);
  const newer = await request("server/discover", {}, { "MCP-Protocol-Version": "2099-01-01" });
  assert.equal(newer.status, 400);
  assert.equal((await newer.json()).error.code, -32022);
});

test("ChatGPT can load the public result template without exposing personal records", async () => {
  const rpc = async (method: string, params: object = {}) => (await POST(new Request(resource, {
    method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 5, method, params })
  }))).json();
  const tools = (await rpc("tools/list")).result.tools;
  const template = (await rpc("resources/list")).result.resources[0];
  assert.equal(tools[0]._meta.ui.resourceUri, template.uri);
  assert.equal(tools[0]._meta["openai/outputTemplate"], template.uri);
  const [content] = (await rpc("resources/read", { uri: template.uri })).result.contents;
  assert.equal(content.mimeType, "text/html;profile=mcp-app");
  assert.deepEqual(content._meta.ui.csp.connectDomains, []);
  assert.match(content.text, /ui\/notifications\/tool-result/);
  assert.match(content.text, /textContent/);
  assert.equal((await rpc("resources/read", { uri: "private://journal" })).error.code, -32002);
});
