import {decodeImageData,pngMetadata,maxAttachmentBytes,validImageId,maxImagesPerNote,maxImageBytes} from '../domain/note-image.js';
export const attachmentKey=(noteId,imageId)=>JSON.stringify([noteId,imageId]);
const images=entry=>new Map((entry?.document?.blocks??[]).filter(block=>block.type==='image').map(block=>[block.id,block]));
const fields=['mime','width','height','byteLength'];
const sameMetadata=(a,b)=>fields.every(key=>a[key]===b[key]);

/** Prepared within the revision transaction; no existing bytes need reading.
 * Retained image IDs are immutable except for alt text. */
export function planNoteAttachments(current,next,command){
  const result={add:[],remove:[]};
  const provided=command.attachments===undefined?[]:command.attachments;
  if(!Array.isArray(provided)||provided.length>maxImagesPerNote)throw new Error('Invalid image attachments');
  if(!['history-add','history-update','history-remove'].includes(command.type)){
    if(provided.length)throw new Error('Image attachments require a history command');
    // Deleting another entity can remove notes that lose their last reference.
    // Their image payloads must be removed in the very same transaction.
    const retained=new Set((next.history??[]).map(note=>note.id));
    for(const note of current.history??[])if(!retained.has(note.id))
      for(const id of images(note).keys())result.remove.push(attachmentKey(note.id,id));
    return result;
  }
  const old=images(current.history?.find(note=>note.id===command.id));
  const after=images(next.history?.find(note=>note.id===command.id));
  const payloads=new Map();
  let encodedSize=0;
  for(const payload of provided){
    if(!payload||Object.keys(payload).length!==2||!Object.hasOwn(payload,'id')||!Object.hasOwn(payload,'data')||
      !validImageId(payload.id)||typeof payload.data!=='string'||payloads.has(payload.id))
      throw new Error('Invalid or duplicate image attachment');
    encodedSize+=payload.data.length;
    if(payload.data.length>4*Math.ceil(maxImageBytes/3)||encodedSize>4*Math.ceil(maxAttachmentBytes/3)+maxImagesPerNote*4)
      throw new Error('Image attachments too large');
    payloads.set(payload.id,payload.data);
  }
  let total=0;
  for(const [id,block] of after){
    const before=old.get(id);
    if(before){
      if(!sameMetadata(before,block)||payloads.has(id))throw new Error('Retained image metadata and bytes cannot change');
      continue;
    }
    if(!payloads.has(id))throw new Error('Missing image attachment: '+id);
    total+=block.byteLength;
    if(total>maxAttachmentBytes)throw new Error('Image attachments too large');
    const bytes=decodeImageData(payloads.get(id));payloads.delete(id);
    const metadata=pngMetadata(bytes);
    if(!sameMetadata(block,metadata))throw new Error('Image attachment metadata does not match PNG');
    result.add.push({id:attachmentKey(command.id,id),entryId:command.id,mime:block.mime,bytes});
  }
  if(payloads.size)throw new Error('Unused image attachment');
  for(const id of old.keys())if(!after.has(id))result.remove.push(attachmentKey(command.id,id));
  return result;
}
