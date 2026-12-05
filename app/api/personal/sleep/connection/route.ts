import {privateTodoAccess,todoAccessFailure,todoResponse} from "@/lib/privateTodoAccess";
import {requestExternalOrigin} from "@/lib/requestSecurity";
import {readJsonBody} from "@/lib/limitedBody";
import {connectSleep,disconnectSleep,runSleepSync,sleepSyncError,syncMessages} from "@/lib/intervalsSleepServer";

async function change(req:Request) {
  if(req.headers.get("origin")!==requestExternalOrigin(req)) return todoResponse({error:"请从健康页操作。"},403);
  const a=await privateTodoAccess();
  if(a.kind!=="owner") return todoAccessFailure(a.kind);
  try {
    if(req.method==="DELETE") {await disconnectSleep(a.id);return todoResponse({connected:false});}
    const body=await readJsonBody<{key?:string;refresh?:boolean}>(req,1024);
    if(body.refresh===true) return todoResponse(await runSleepSync(a.id));
    const key=typeof body.key==="string"?body.key.trim():"";
    if(!/^[!-~]{8,256}$/.test(key)) return todoResponse({error:"请输入 Intervals.icu 的个人 API 密钥。"},400);
    return todoResponse({connected:true,count:await connectSleep(a.id,key)});
  } catch(e) {const reason=sleepSyncError(e);return todoResponse({error:syncMessages[reason]},reason==="authorization"?422:503);}
}
export const POST=change;
export const DELETE=change;
