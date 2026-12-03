export function researchPage(owner:string,id:string,n:number,full?:boolean):Promise<ReadableStream<Uint8Array>|Uint8Array<ArrayBuffer>>;
export function prepareResearchPages(owner:string,id:string,count:number):Promise<void>;
export function researchThumbnail(owner:string,id:string,n:number):Promise<Uint8Array<ArrayBuffer>>;
