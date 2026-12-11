export const maxImageBytes=8*1024*1024;
export const maxAttachmentBytes=16*1024*1024;
export const maxImagesPerNote=64;
export const validImageId=id=>typeof id==='string'&&id.length>0&&id.length<=128&&id.trim()===id;
const dimension=n=>Number.isSafeInteger(n)&&n>0&&n<=8192;
export function validImageDimensions(width,height){return dimension(width)&&dimension(height)&&width*height<=32*1024*1024;}
export function normalizeImageBlock(block){
  const keys=['type','id','mime','width','height','byteLength','alt'];
  if(Object.keys(block).length!==keys.length||!keys.every(key=>Object.hasOwn(block,key))||
    !validImageId(block.id)||block.mime!=='image/png'||!validImageDimensions(block.width,block.height)||
    !Number.isSafeInteger(block.byteLength)||block.byteLength<45||block.byteLength>maxImageBytes||
    typeof block.alt!=='string'||block.alt.length>500)
    throw new Error('Invalid note document image block');
  const {type,id,mime,width,height,byteLength,alt}=block;
  return Object.freeze({type,id,mime,width,height,byteLength,alt});
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Canonical base64 only, bounded before allocating decoded bytes. */
export function decodeImageData(data){
  if(typeof data!=='string'||data.length===0||data.length>4*Math.ceil(maxImageBytes/3)||data.length%4!==0)
    throw new Error('Invalid image attachment encoding or size');
  const pad=data.endsWith('==')?2:data.endsWith('=')?1:0;
  const length=data.length/4*3-pad;
  if(length>maxImageBytes)throw new Error('Image attachment too large');
  const bytes=new Uint8Array(length);
  for(let i=0,o=0;i<data.length;i+=4){
    const a=alphabet.indexOf(data[i]),b=alphabet.indexOf(data[i+1]),last=i+4===data.length;
    const c=last&&pad===2?0:alphabet.indexOf(data[i+2]),d=last&&pad?0:alphabet.indexOf(data[i+3]);
    if(a<0||b<0||c<0||d<0||(last&&((pad===2&&(b&15)!==0)||(pad===1&&(c&3)!==0))))
      throw new Error('Invalid image attachment base64');
    bytes[o++]=(a<<2)|(b>>4);
    if(o<length)bytes[o++]=(b<<4)|(c>>2);
    if(o<length)bytes[o++]=(c<<6)|d;
  }
  return bytes;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let c=i;for(let bit=0;bit<8;bit++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;
});
function crc(bytes,start,end){
  let c=0xffffffff;
  for(let i=start;i<end;i++)c=(c>>>8)^crcTable[(c^bytes[i])&255];
  return (c^0xffffffff)>>>0;
}
/** Validate container framing and metadata, not compressed raster decoding.
 * Only PNG is accepted; UI must decode before displaying captured images. */
export function pngMetadata(bytes){
  const fail=()=>{throw new Error('Invalid PNG image attachment');};
  if(!(bytes instanceof Uint8Array)||bytes.length<45||bytes.length>maxImageBytes||
    ![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))fail();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let width,height,depth,color,hasPalette=false,idat=false,idatClosed=false,ended=false,offset=8;
  while(offset<bytes.length){
    if(bytes.length-offset<12)fail();
    const length=view.getUint32(offset),start=offset+8,end=start+length;
    if(end+4>bytes.length)fail();
    const type=String.fromCharCode(...bytes.subarray(offset+4,start));
    if(!/^[A-Za-z]{4}$/.test(type)||crc(bytes,offset+4,end)!==view.getUint32(end))fail();
    if(offset===8&&type!=='IHDR')fail();
    if(type==='IHDR'){
      if(offset!==8||length!==13)fail();
      width=view.getUint32(start);height=view.getUint32(start+4);
      depth=bytes[start+8];color=bytes[start+9];
      const depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
      if(!validImageDimensions(width,height)||!depths[color]?.includes(depth)||
        bytes[start+10]!==0||bytes[start+11]!==0||bytes[start+12]>1)fail();
    }else if(type==='PLTE'){
      if(idat||hasPalette||color===0||color===4||length===0||length%3!==0||length>768||(color===3&&length/3>2**depth))fail();
      hasPalette=true;
    }else if(type==='IDAT'){
      if(idatClosed||(color===3&&!hasPalette))fail();idat=true;
    }else if(type==='IEND'){
      if(!idat||length!==0||end+4!==bytes.length)fail();ended=true;
    }else{
      // Unknown critical chunks and animation are unsupported.
      if(type[0]===type[0].toUpperCase()||['acTL','fcTL','fdAT'].includes(type))fail();
    }
    if(idat&&type!=='IDAT')idatClosed=true;
    offset=end+4;
  }
  if(!ended)fail();
  return {mime:'image/png',width,height,byteLength:bytes.length};
}


/** Portable transport encoding; shared by browser capture and note export. */
export function encodeImageData(bytes){
  const chunks=[];let chunk='';
  for(let i=0;i<bytes.length;i+=3){
    const a=bytes[i],b=bytes[i+1]??0,c=bytes[i+2]??0;
    chunk+=alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?alphabet[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?alphabet[c&63]:'=');
    if(chunk.length>=8192){chunks.push(chunk);chunk='';}
  }
  chunks.push(chunk);return chunks.join('');
}
