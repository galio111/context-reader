"use client";
import {useRef,useState} from "react";
import styles from "./NotePhotos.module.css";
const endpoint="/api/todo/photo";
export function Gallery({images,remove}:{images:string[];remove?:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [large,show]=useState("");
 if(!images.length)return null;
 return <div className={styles.gallery}>
  {images.map(id=><div key={id}>
    <button type="button" aria-label="放大查看备注图片" onClick={()=>{show(id);dialog.current?.showModal();}}>
     <img loading="lazy" src={endpoint+"?id="+id} alt="备注图片"/>
    </button>
    {remove&&<button type="button" onClick={()=>remove(id)}>移除</button>}
  </div>)}
  <dialog ref={dialog} className={styles.zoom} onClick={()=>dialog.current?.close()} aria-label="图片预览">
   <button type="button">关闭</button>
   {large&&<img src={endpoint+"?id="+large} alt="备注大图"/>}
  </dialog>
 </div>;
}
export function NotePhotos({notes,initial=[]}:{notes?:string;initial?:string[]}){
 const [images,set]=useState(initial),[busy,wait]=useState(false),[error,report]=useState("");
 const input=useRef<HTMLInputElement>(null), pending=useRef(false);
 async function add(files:File[]){
  if(pending.current || !files.length)return;
  if(images.length+files.length>30){report("每条备注最多 30 张图片");return;}
  pending.current=true;wait(true);report("");
  try{
   for(const file of files){
    const response=await fetch(endpoint,{method:"POST",body:file});
    if(!response.ok)throw Error();
    const {digest}=await response.json();
    set(old=>old.includes(digest)?old:[...old,digest]);
   }
  }catch{report("图片上传失败，请用 32 MB 以内的图片重试。");}
  finally{pending.current=false;wait(false);}
 }
 return <div className={styles.note}>
   <label>备注<textarea name="notes" defaultValue={notes} maxLength={26000} placeholder="写下备注，也可以直接粘贴图片" onPaste={e=>{
    const files=Array.from(e.clipboardData.files).filter(f=>f.type.startsWith("image/"));
    if(files.length){e.preventDefault();void add(files);}
   }}/></label>
   <input hidden style={{display:"none"}} type="file" accept="image/*" multiple ref={input} onChange={e=>{void add(Array.from(e.target.files??[]));e.target.value="";}}/>
   {images.map(id=><input type="hidden" key={id} name="images" value={id}/>)}
   <button type="button" disabled={busy} onClick={()=>input.current?.click()}>{busy?"上传中…":"＋ 添加图片"}</button>
   <small role="status">{error|| (busy?"请等图片上传完成再保存":images.length?"点击保存以更新备注":"")}</small>
   <Gallery images={images} remove={id=>set(images.filter(i=>i!==id))}/>
 </div>;
}
