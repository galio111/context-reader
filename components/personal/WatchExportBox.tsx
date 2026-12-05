"use client";
import {useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {maxWatchChunks,watchChunkSize,type WatchExport} from "@/lib/watchExport";
import s from "./Personal.module.css";
export function WatchExportBox({files}:{files:WatchExport[]}){
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  async function send(body:BodyInit,type:string){
    for(let attempt=0;;attempt++){
      const r=await fetch("/api/personal/watch/export",{method:"POST",headers:{"Content-Type":type},body});
      if(r.status!==429||attempt>=3)return r;
      const seconds=Math.min(65,Math.max(1,Number(r.headers.get("Retry-After"))||10));
      setMessage("等待服务器继续接收…");await new Promise(resolve=>setTimeout(resolve,seconds*1000));
    }
  }
  async function upload(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget,file=new FormData(form).get("file");
    if(!(file instanceof File)||!file.size||file.size>watchChunkSize*maxWatchChunks){setMessage("请选择 2 GiB 以内的文件。");return;}
    setBusy(true);
    try{
      const chunks:string[]=[];
      for(let offset=0;offset<file.size;offset+=watchChunkSize){
        setMessage("归档中 "+Math.floor(offset/file.size*100)+"%");
        const r=await send(file.slice(offset,offset+watchChunkSize),"application/octet-stream");
        if(!r.ok)throw Error();chunks.push((await r.json()).digest);
      }
      const r=await send(JSON.stringify({filename:file.name,size:file.size,chunks}),"application/json");
      if(!r.ok)throw Error();
      form.reset();setMessage("文件已归档，可下载原件。");router.refresh();
    }catch{setMessage("归档未完成。重新选择同一文件即可重试。");}finally{setBusy(false);}
  }
  return <details><summary>华为数据副本</summary><p>可将华为运动健康导出的 ZIP 或单项数据文件保存在这里，保留自动同步缺少的原始记录。原件仅站主可下载。</p>
    <form className={s.form} onSubmit={upload}><label>选择导出文件<input type="file" name="file" accept=".zip,.json,.csv,.fit,.tcx,.gpx,.gz" required/></label><button disabled={busy}>保存原件</button></form>
    <p role="status">{message}</p>{files.map(f=><p key={f.digest}><a href={"/api/personal/watch/export?id="+f.digest}>{f.filename}</a> · {(f.size/1048576).toFixed(1)} MiB</p>)}</details>;
}
