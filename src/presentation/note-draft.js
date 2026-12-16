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
const anchors=(left,right)=>JSON.stringify([left,right]);

/** One document draft. Text runs are storage boundaries only, not UI fields.
 * Keep original blocks when their visible text has not changed. Image bytes
 * are retained in a bounded draft-local catalog so native undo can restore
 * a removed image without refetching or recreating it. */
export class NoteDraft {
  #original;
  #originalParts;
  #parts=[];
  #images=new Map();
  constructor(document){
    this.#original=normalizeNoteDocument(document);
    let text=[];
    for(const block of this.#original.blocks){
      if(block.type==='text')text.push(block);
      else{
        const part={type:'image',block,bytes:null};
        this.#parts.push(run(text),part);this.#images.set(block.id,part);text=[];
      }
    }
    this.#parts.push(run(text));this.#originalParts=[...this.#parts];
  }
  get parts(){return [...this.#parts];}
  get dirty(){return JSON.stringify(this.document())!==JSON.stringify(this.#original);}
  document(){return normalizeNoteDocument({version:1,blocks:blockList(this.#parts)});}
  attachments(){return this.#parts.filter(part=>part.type==='image'&&part.bytes).map(part=>({id:part.block.id,bytes:part.bytes}));}
  setAlt(id,alt){
    const part=this.#images.get(id);
    if(!part)throw new Error('Unknown image');
    part.block=normalizeNoteDocument({version:1,blocks:[{...part.block,alt}]}).blocks[0];
  }
  /** Replace the document from a single editing surface's ordered tokens.
   * Validate before committing, including captures that have not yet been
   * added. Removed screenshot bytes stay draft-only, never sent on save. */
  replaceContent(tokens,captures=[]){
    const images=new Map(this.#images);
    let total=[...images.values()].reduce((sum,part)=>sum+(part.bytes?.byteLength??0),0);
    for(const capture of captures){
      const block=normalizeNoteDocument({version:1,blocks:[capture.block]}).blocks[0],bytes=capture.bytes;
      if(block.type!=='image'||images.has(block.id)||!(bytes instanceof Uint8Array)||bytes.byteLength!==block.byteLength)
        throw new Error('Invalid or duplicate image capture');
      total+=bytes.byteLength;if(total>maxAttachmentBytes)throw new Error('Too much image data in this draft');
      images.set(block.id,{type:'image',block,bytes});
    }
    const remembered=new Map();
    for(const source of [this.#originalParts,this.#parts]){
      let left=null;
      for(let i=0;i<source.length;i++){
        const part=source[i];
        if(part.type==='image'){left=part.block.id;continue;}
        const right=source[i+1]?.block?.id??null,k=anchors(left,right);
        if(!remembered.has(k))remembered.set(k,[]);
        remembered.get(k).push(part);
      }
    }
    const next=[],seen=new Set();let text='',left=null;
    const flush=right=>{
      const preserved=remembered.get(anchors(left,right))?.find(part=>part.text===text);
      next.push(preserved??newText(text));text='';left=right;
    };
    for(const token of tokens){
      if(token.type==='text'&&typeof token.text==='string'){text+=nativeText(token.text);continue;}
      if(token.type!=='image'||!images.has(token.id)||seen.has(token.id)||seen.size>=maxImagesPerNote)
        throw new Error('Invalid or duplicate image in note');
      flush(token.id);next.push(images.get(token.id));seen.add(token.id);
    }
    flush(null);normalizeNoteDocument({version:1,blocks:blockList(next)});
    this.#parts=next;this.#images=images;
  }
}
