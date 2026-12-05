export const watchChunkSize=2*1024*1024;
export const maxWatchChunks=1024;
export const watchHash=/^[a-f0-9]{64}$/;
export type WatchExport={digest:string;filename:string;size:number;created_at:string};
export function validWatchExport(x:{filename?:unknown;chunks?:unknown;size?:unknown}):x is {filename:string;chunks:string[];size:number}{
  return typeof x.filename==="string"&&x.filename.length>0&&x.filename.length<=180&&!/[\x00-\x1f\\/]/.test(x.filename)&&/\.(zip|json|csv|fit|gpx|tcx|gz)$/i.test(x.filename)
    &&typeof x.size==="number"&&Number.isSafeInteger(x.size)&&x.size>0&&x.size<=maxWatchChunks*watchChunkSize
    &&Array.isArray(x.chunks)&&x.chunks.length===Math.ceil(x.size/watchChunkSize)&&x.chunks.every(k=>typeof k==="string"&&watchHash.test(k));
}
