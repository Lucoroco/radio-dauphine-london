// Decode and resize locally. Re-encoding removes EXIF/location metadata.
export async function compressPhoto(file,{square=false,max=720,limit=48000}={}){
 if(!file?.size)return '';
 if(file.size>25*1024*1024||!file.type.startsWith('image/'))throw Error('Choose an image under 25 MB.');
 let img,revoke=()=>{};
 try{
  try{img=await createImageBitmap(file);}catch{
   const url=URL.createObjectURL(file);revoke=()=>URL.revokeObjectURL(url);
   img=new Image();img.src=url;await img.decode();
  }
  const w=img.width,h=img.height;
  if(!w||!h)throw Error('Unable to decode this image.');
  const c=document.createElement('canvas'),crop=square?Math.min(w,h):null;
  for(const factor of [1,.75,.55,.4]){
   const scale=Math.min(1,max/Math.max(square?crop:w,square?crop:h))*factor;
   c.width=Math.max(1,Math.round((square?crop:w)*scale));c.height=Math.max(1,Math.round((square?crop:h)*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
   if(square)ctx.drawImage(img,(w-crop)/2,(h-crop)/2,crop,crop,0,0,c.width,c.height);else ctx.drawImage(img,0,0,c.width,c.height);
   for(const q of [.84,.7,.56,.42,.3]){const data=c.toDataURL('image/jpeg',q);if(data.length<=limit)return data;}
  }
  throw Error('This photo could not be compressed. Choose a smaller image.');
 }finally{img?.close?.();revoke();}
}
