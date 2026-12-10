import {normalizeNoteDocument} from '../domain/note-document.js';
import {maxImagesPerNote,maxAttachmentBytes} from '../domain/note-image.js';

const nativeText=text=>text.replace(/\r\n?/g,'\n');
function run(blocks=[]){
  const initial=nativeText(blocks.map(block=>block.text).join(''));
  return {type:'text',text:initial,initial,blocks};
}
const textBlocks=part=>part.text===part.initial?part.blocks:[{type:'text',text:part.text}];
const blockList=parts=>parts.flatMap(part=>part.type==='text'?textBlocks(part):[part.block]);
const newText=text=>run(text?[{type:'text',text}]:[]);

/** One draft owns ordered runs and only the bytes of newly captured images.
 * Existing image bytes are fetched separately, never copied into commands. */
export class NoteDraft {
  #original;
  #parts=[];
  constructor(document){
    this.#original=normalizeNoteDocument(document);
    let text=[];
    for(const block of this.#original.blocks){
      if(block.type==='text')text.push(block);
      else{this.#parts.push(run(text),{type:'image',block,bytes:null});text=[];}
    }
    this.#parts.push(run(text));
  }
  get parts(){return [...this.#parts];}
  get dirty(){return JSON.stringify(this.document())!==JSON.stringify(this.#original);}
  document(){return normalizeNoteDocument({version:1,blocks:blockList(this.#parts)});}
  attachments(){return this.#parts.filter(part=>part.type==='image'&&part.bytes).map(part=>({id:part.block.id,bytes:part.bytes}));}
  setText(part,text){
    if(!this.#parts.includes(part)||part.type!=='text'||typeof text!=='string')throw new Error('Invalid note text run');
    part.text=text;
  }
  setAlt(id,alt){
    const part=this.#parts.find(part=>part.type==='image'&&part.block.id===id);
    if(!part)throw new Error('Unknown image');
    part.block=normalizeNoteDocument({version:1,blocks:[{...part.block,alt}]}).blocks[0];
  }
  insert(part,start,end,captures){
    const index=this.#parts.indexOf(part);
    if(index<0||part.type!=='text'||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>part.text.length||!Array.isArray(captures)||!captures.length)
      throw new Error('Invalid image insertion');
    const ids=new Set(this.#parts.filter(p=>p.type==='image').map(p=>p.block.id));
    if(ids.size+captures.length>maxImagesPerNote)throw new Error('Too many images in note');
    let total=this.attachments().reduce((sum,a)=>sum+a.bytes.byteLength,0);
    const inserted=[];
    for(const capture of captures){
      const block=normalizeNoteDocument({version:1,blocks:[capture.block]}).blocks[0],bytes=capture.bytes;
      if(block.type!=='image'||ids.has(block.id)||!(bytes instanceof Uint8Array)||bytes.byteLength!==block.byteLength)
        throw new Error('Invalid or duplicate image capture');
      ids.add(block.id);total+=bytes.byteLength;
      if(total>maxAttachmentBytes)throw new Error('Too much new image data');
      inserted.push({type:'image',block,bytes});
    }
    const before=newText(part.text.slice(0,start)),after=newText(part.text.slice(end));
    // Empty runs between adjacent images remain editable, but are not stored.
    const middle=inserted.flatMap((image,i)=>i?[run(),image]:[image]);
    const candidate=[...this.#parts.slice(0,index),before,...middle,after,...this.#parts.slice(index+1)];
    normalizeNoteDocument({version:1,blocks:blockList(candidate)});
    // Retain original run identity so the existing textarea stays in place.
    Object.assign(part,before);
    this.#parts.splice(index,1,part,...middle,after);
    return after;
  }
  remove(id){
    const index=this.#parts.findIndex(part=>part.type==='image'&&part.block.id===id);
    if(index<0)return false;
    this.#parts.splice(index,1);
    return true;
  }
}
