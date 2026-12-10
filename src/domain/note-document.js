import {normalizeImageBlock,maxImagesPerNote} from './note-image.js';

/**
 * @typedef {{type:'text',text:string}} NoteTextBlock
 * @typedef {{version:1,blocks:ReadonlyArray<Readonly<NoteTextBlock|NoteImageBlock>>}} NoteDocument
 * @typedef {{type:'image',id:string,mime:'image/png',width:number,height:number,byteLength:number,alt:string}} NoteImageBlock
 * No HTML interpretation, implicit separators or binary payloads.
 */
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));

/** @returns {Readonly<NoteDocument>} */
export function normalizeNoteDocument(value){
  if(!exact(value,['version','blocks'])||value.version!==1||!Array.isArray(value.blocks)||value.blocks.length>4096)
    throw new Error('Invalid note document version or blocks');
  const blocks=[],images=new Set();
  for(const block of value.blocks){
    if(block?.type==='image'){
      const image=normalizeImageBlock(block);
      if(images.has(image.id)||images.size>=maxImagesPerNote)throw new Error('Invalid note document image identity or count');
      images.add(image.id);blocks.push(image);continue;
    }
    if(!exact(block,['type','text'])||block.type!=='text'||typeof block.text!=='string')
      throw new Error('Invalid note document block');
    blocks.push(Object.freeze({type:'text',text:block.text}));
  }
  return Object.freeze({version:1,blocks:Object.freeze(blocks)});
}

export function textDocument(text){
  return normalizeNoteDocument({version:1,blocks:[{type:'text',text}]});
}

/** The document is authoritative; legacy strings are literal text. */
export function noteDocument(entry){
  return entry.document===undefined?textDocument(entry.content):normalizeNoteDocument(entry.document);
}

export function noteText(document){
  return document.blocks.filter(block=>block.type==='text').map(block=>block.text).join('');
}

/** Keep exact block boundaries when the native text editor was unchanged. */
export function editNoteDocument(entry,text){
  const document=noteDocument(entry);
  if(noteText(document)===text)return document;
  if(document.blocks.some(block=>block.type==='image'))throw new Error('Edit the image note as a structured document to preserve images');
  return textDocument(text);
}
