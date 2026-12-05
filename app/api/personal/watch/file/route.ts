import { privateTodoAccess,todoAccessFailure,todoPrivateHeaders,todoResponse } from "@/lib/privateTodoAccess";
import { watchDay } from "@/lib/watchMetrics";
import { accountFetch } from "@/lib/accountStore";
export async function GET(req:Request){
  const access=await privateTodoAccess();
  if(access.kind!=="owner")return todoAccessFailure(access.kind);
  const q=new URL(req.url).searchParams,day=q.get("day"),summary=q.get("summary");
  if((day&&watchDay(day)&&!summary)||(!day&&summary&&/^i?[0-9]{1,20}$/.test(summary))){
    const query=day?"personal_watch_days?day=eq."+day:"personal_watch_activities?activity_id=eq."+summary;
    const [row]=await accountFetch<{raw:unknown}[]>(query+"&select=raw&owner_id=eq."+access.id+"&limit=1");
    if(!row)return todoResponse({error:"记录不存在。"},404);
    return Response.json(row.raw,{headers:{...todoPrivateHeaders,"Content-Disposition":'attachment; filename="watch-record.json"'}});
  }
  const id=q.get("id");
  if(!id||!/^i?[0-9]{1,20}$/.test(id))return todoResponse({error:"记录不存在。"},404);
  const [file]=await accountFetch<{file_data:string;file_format:string}[]>("personal_watch_activities?select=file_data,file_format&owner_id=eq."+access.id+"&activity_id=eq."+id+"&file_format=not.is.null&limit=1");
  if(!file)return todoResponse({error:"原始文件还未到站。"},404);
  const data=Buffer.from(file.file_data.slice(2),"hex");
  return new Response(new Uint8Array(data),{headers:{...todoPrivateHeaders,"Content-Type":"application/octet-stream","X-Content-Type-Options":"nosniff",
    "Content-Disposition":'attachment; filename="workout-'+id+'.'+file.file_format.replace(/[^a-z.]/g,"")+'"'}});
}
