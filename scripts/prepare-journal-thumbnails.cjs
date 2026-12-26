// Run inside the production app. Never log or export the images.
const sharp=require("sharp");
const {SUPABASE_SERVICE_ROLE_KEY:key,SUPABASE_URL:base}=process.env;
async function rest(path,row){
 const res=await fetch(base+"/rest/v1/"+path,{method:row?"POST":"GET",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=minimal"},body:row?JSON.stringify(row):undefined});
 if(!res.ok)throw Error("Thumbnail service "+res.status);
 return row?null:res.json();
}
(async()=>{
 const days=await rest("personal_journal_days?select=owner_id,blocks&order=day.desc&limit=500");
 const done=new Set((await rest("journal_thumbnails?select=owner_id,digest")).map(r=>r.owner_id+r.digest));
 let n=0;
 for(const {owner_id,blocks} of days)for(const {kind,file:digest} of blocks){
  if(kind!=="image"||!digest||done.has(owner_id+digest))continue;
  const [file]=await rest("personal_journal_files?select=content&owner_id=eq."+owner_id+"&digest=eq."+digest);
  const preview=await sharp(Buffer.from(file.content.slice(2),"hex")).rotate().resize(240,240,{fit:"inside",withoutEnlargement:true}).webp({quality:52}).toBuffer();
  await rest("journal_thumbnails",{owner_id,digest,preview:preview.toString("base64")});
  done.add(owner_id+digest);n++;
 }
 console.info("Prepared",n,"journal previews");
})();
