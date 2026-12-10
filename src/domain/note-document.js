/**
 * @typedef {{type:'text',text:string}} NoteTextBlock
 * @typedef {{version:1,blocks:ReadonlyArray<Readonly<NoteTextBlock>>}} NoteDocument
 * Text only until attachments have a validated atomic storage contract.
 * No HTML interpretation, implicit separators or binary payloads.
 */
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));

/** @returns {Readonly<NoteDocument>} */
export function normalizeNoteDocument(value){
  if(!exact(value,['version','blocks'])||value.version!==1||!Array.isArray(value.blocks)||value.blocks.length>4096)
    throw new Error('Invalid note document version or blocks');
  const blocks=[];
  for(const block of value.blocks){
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
  return document.blocks.map(block=>block.text).join('');
}

/** Keep exact block boundaries when the native text editor was unchanged. */
export function editNoteDocument(entry,text){
  const document=noteDocument(entry);
  return noteText(document)===text?document:textDocument(text);
}
