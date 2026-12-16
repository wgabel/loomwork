import {element,button} from './dom.js';
import {NoteDraft} from './note-draft.js';
import {attachNoteMedia,capturePng,encodeScreenshot} from './note-media.js';
import {maxImageBytes,maxImagesPerNote,maxAttachmentBytes} from '../domain/note-image.js';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function animateRow(row,enter,onDone=()=>{}){
  if(reduced()){onDone();return;}
  const height=row.getBoundingClientRect().height,from=enter?0:height,to=enter?height:0;
  row.style.overflow='hidden';
  const animation=row.animate([{maxHeight:from+'px',opacity:enter?0:1},{maxHeight:to+'px',opacity:enter?1:0}],{duration:200,easing:'ease-out',fill:'both'});
  animation.finished.then(()=>{animation.cancel();row.style.removeProperty('overflow');onDone();},()=>onDone());
}

/** Read native editing DOM as literal text and atomic screenshot identities.
 * Browser paragraph containers express newlines; a terminal BR is only a
 * caret placeholder. Image chrome is never document text or persisted HTML. */
export function readNoteTokens(root){
  const tokens=[];
  const append=text=>{
    if(!text)return;
    const tail=tokens.at(-1);
    if(tail?.type==='text')tail.text+=text;else tokens.push({type:'text',text});
  };
  function walk(container){
    const children=[...container.childNodes].filter(n=>n.nodeType===3?Boolean(n.nodeValue):n.nodeType===1&&!n.dataset?.retired&&n.dataset?.noteLayoutBreak===undefined);
    let seen=false,previousBlock=false;
    for(const [i,node] of children.entries()){
      if(node.nodeType===1&&node.dataset?.imageId){
        tokens.push({type:'image',id:node.dataset.imageId});seen=true;previousBlock=false;continue;
      }
      if(node.tagName==='BR'){
        if(i!==children.length-1)append('\n');
        seen=true;previousBlock=false;continue;
      }
      const block=['DIV','P','LI'].includes(node.tagName);
      if(seen&&(block||previousBlock))append('\n');
      if(node.nodeType===3)append(node.nodeValue);else walk(node);
      seen=true;previousBlock=block;
    }
  }
  walk(root);return tokens;
}

/** Chromium sometimes inserts a BR beside a block-level noneditable image
 * during a single-line text edit. It expresses layout, not a typed newline.
 * Mark only newly created adjacent BRs; existing breaks and explicit
 * paragraph/line-break input remain ordinary document text. */
function markImageLayoutBreaks(body,previous){
  for(const br of body.querySelectorAll('br')){
    if(previous.has(br)||br.closest('[data-image-id]'))continue;
    if(br.previousSibling?.dataset?.imageId||br.nextSibling?.dataset?.imageId)br.dataset.noteLayoutBreak='';
  }
}
const singleLineEdit=event=>['insertText','insertReplacementText','insertCompositionText'].includes(event.inputType)&&
  typeof event.data==='string'&&!/[\r\n]/.test(event.data);

/** One contenteditable document with one selection/caret. Screenshot widgets
 * are atomic children, never separate editors. Reuse NoteDraft, note media,
 * screenshot validation and the revisioned save lifecycle. */
export function noteBlockEditor({document,noteId,loadImage,view,save}){
  const draft=new NoteDraft(document),root=element('section',undefined,'note-block-editor');
  const body=element('div',undefined,'note-document-editor');
  body.setAttribute('name','history-content');body.setAttribute('role','textbox');
  body.setAttribute('aria-label','Notes text');body.setAttribute('aria-multiline','true');
  body.dataset.placeholder='Write a note…';body.tabIndex=0;
  // Bridge the existing EditorSession control contract to a contenteditable.
  Object.defineProperty(body,'disabled',{get:()=>body.contentEditable!=='true',set:value=>{
    body.contentEditable=String(!value);body.setAttribute('aria-readonly',String(Boolean(value)));
  }});
  body.disabled=!view.writable;
  const heading=element('div',undefined,'note-block-heading'),picker=element('input');
  picker.type='file';picker.accept='image/png';picker.multiple=true;picker.hidden=true;
  let active=false,epoch=0,pending=false,lastRange=null,previousSave=false,disabled=[],textEditBreaks=null;
  const widgets=new Map(),controls=[];
  const register=control=>{controls.push(control);view.controls.push(control);return control;};
  const unregister=control=>{for(const array of [controls,view.controls]){const i=array.indexOf(control);if(i>=0)array.splice(i,1);}};
  register(body);
  const media=attachNoteMedia(root,value=>{active=value;if(!value){epoch++;endCapture();}});
  const choose=register(button(undefined,()=>{rememberSelection();picker.click();},'quiet manuscript-attachment'));
  const icon=element('span','▧','manuscript-attachment-icon');icon.setAttribute('aria-hidden','true');
  choose.append(icon,element('span','Insert screenshot'));choose.setAttribute('aria-label','Insert PNG screenshot');
  choose.title='Insert PNG screenshot or paste into the text';choose.disabled=!view.writable;
  register(picker);heading.append(choose,picker);root.append(body,heading);
  const doc=body.ownerDocument;
  const inBody=range=>body.contains(range.startContainer)&&body.contains(range.endContainer)&&
    !range.startContainer.parentElement?.closest('[data-image-id]')&&!range.endContainer.parentElement?.closest('[data-image-id]');
  function rememberSelection(){
    const selection=doc.getSelection();
    if(selection?.rangeCount&&inBody(selection.getRangeAt(0)))lastRange=selection.getRangeAt(0).cloneRange();
  }
  function insertionRange(){
    rememberSelection();
    if(lastRange&&inBody(lastRange))return lastRange.cloneRange();
    const range=doc.createRange();range.selectNodeContents(body);range.collapse(false);return range;
  }
  function focusRange(range){
    body.focus({preventScroll:true});const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
    lastRange=range.cloneRange();
  }
  function ensureCaret(){
    if(!body.childNodes.length||body.lastChild?.nodeType===1&&body.lastChild.dataset?.imageId)body.append(doc.createElement('br'));
  }
  function destroy(widget){
    media.remove(widget.preview);for(const control of widget.controls)unregister(control);
    if(widgets.get(widget.id)===widget)widgets.delete(widget.id);
  }
  function refreshWidgets(keep=null){
    const current=new Set(draft.parts.filter(p=>p.type==='image').map(p=>p.block.id));
    for(const widget of [...widgets.values()]){
      if(widget===keep||widget.row.dataset.retired)continue;
      if(!current.has(widget.id)||!body.contains(widget.row))destroy(widget);
    }
    // Browser undo may restore a cloned noneditable widget. Reattach its
    // real preview handlers and identity rather than trusting copied HTML.
    for(const row of body.querySelectorAll('[data-image-id]:not([data-retired])')){
      const part=draft.parts.find(p=>p.type==='image'&&p.block.id===row.dataset.imageId);
      if(part&&widgets.get(part.block.id)?.row!==row){
        const previous=widgets.get(part.block.id);if(previous)destroy(previous);
        row.replaceWith(mountImage(part));
      }
    }
  }
  function sync(captures=[],keep=null){
    draft.replaceContent(readNoteTokens(body),captures);refreshWidgets(keep);
    body.dataset.empty=String(!draft.document().blocks.length);
    view.updateDirty();
  }
  function mountImage(part){
    const block=part.block,row=element('div',undefined,'note-inline-image');
    row.dataset.imageId=block.id;row.contentEditable='false';
    const preview=media.preview(block,()=>part.bytes?Promise.resolve({mime:block.mime,bytes:part.bytes}):loadImage(noteId,block.id));
    preview.querySelector('img').draggable=false;
    const caption=element('div',undefined,'manuscript-image-caption');
    const alt=register(element('input'));alt.type='text';alt.maxLength=500;alt.value=block.alt;alt.placeholder='Describe screenshot';alt.setAttribute('aria-label','Screenshot description');alt.hidden=true;alt.disabled=!view.writable;
    const describe=register(button('Description',()=>{
      if(body.disabled||save.disabled)return;
      alt.hidden=!alt.hidden;describe.setAttribute('aria-expanded',String(!alt.hidden));
      if(!alt.hidden)alt.focus();else describe.focus();
    },'quiet manuscript-describe'));
    describe.setAttribute('aria-expanded','false');describe.disabled=!view.writable;
    alt.addEventListener('input',()=>{if(body.disabled||save.disabled)return;draft.setAlt(block.id,alt.value);preview.querySelector('img').alt=alt.value||'Screenshot';view.updateDirty();});
    const remove=register(button('×',()=>{
      if(save.disabled||body.disabled||row.dataset.retired)return;
      const range=doc.createRange();range.setStartBefore(row);range.collapse(true);
      row.dataset.retired='true';row.inert=true;sync([],widget);
      animateRow(row,false,()=>{destroy(widget);row.remove();ensureCaret();});
      focusRange(range);
    },'quiet manuscript-remove'));
    remove.setAttribute('aria-label','Remove image');remove.title='Remove screenshot';remove.disabled=!view.writable;
    caption.append(describe,alt,remove);row.append(preview,caption);
    const widget={id:block.id,row,preview,controls:[describe,alt,remove]};widgets.set(block.id,widget);
    return row;
  }
  for(const part of draft.parts){
    if(part.type==='text'){if(part.text)body.append(doc.createTextNode(part.text));}
    else body.append(mountImage(part));
  }
  ensureCaret();body.dataset.empty=String(!draft.document().blocks.length);
  function endCapture(){
    if(!pending)return;
    pending=false;for(const [control,wasDisabled] of disabled)control.disabled=wasDisabled;
    disabled=[];save.disabled=previousSave;view.updateDirty();
  }
  async function insertFiles(files,range){
    if(!active||pending||save.disabled||body.disabled||!files.length)return;
    const count=draft.parts.filter(p=>p.type==='image').length;
    const bytes=draft.attachments().reduce((sum,a)=>sum+a.bytes.byteLength,0);
    if(count+files.length>maxImagesPerNote||files.some(file=>file.type!=='image/png'||file.size>maxImageBytes)||
      bytes+files.reduce((sum,file)=>sum+file.size,0)>maxAttachmentBytes){
      view.announce('Choose PNG screenshots within the image count and size limits.','error');return;
    }
    const token=++epoch;pending=true;previousSave=save.disabled;save.disabled=true;
    disabled=controls.map(control=>[control,control.disabled]);for(const [control] of disabled)control.disabled=true;
    view.updateDirty();view.announce('Reading screenshot…');
    try{
      const captures=[];
      for(const file of files){
        captures.push(await capturePng(file,crypto.randomUUID()));
        if(!active||token!==epoch||root.closest('[inert]'))return;
      }
      if(!inBody(range))return;
      // Validate the full projected document before touching the live DOM.
      const inserted=captures.map(({block})=>({type:'image',id:block.id}));
      draft.replaceContent([...readNoteTokens(body),...inserted],captures);
      const fragment=doc.createDocumentFragment(),rows=[];
      for(const capture of captures){
        const part=draft.parts.find(p=>p.type==='image'&&p.block.id===capture.block.id);
        const row=mountImage(part);rows.push(row);fragment.append(row);
      }
      range.deleteContents();range.insertNode(fragment);ensureCaret();
      sync();const caret=doc.createRange();caret.setStartAfter(rows.at(-1));caret.collapse(true);
      endCapture();focusRange(caret);
      for(const row of rows)animateRow(row,true);
      view.announce('Screenshot added — save to keep it.');
    }catch(error){if(active&&token===epoch)view.announce(error.message||'Unable to read screenshot','error');}
    finally{if(token===epoch)endCapture();}
  }
  for(const event of ['keyup','pointerup','focusout'])body.addEventListener(event,rememberSelection);
  choose.addEventListener('pointerdown',rememberSelection);
  body.addEventListener('input',event=>{
    if(event.target!==body||body.disabled)return;
    if(textEditBreaks){markImageLayoutBreaks(body,textEditBreaks);textEditBreaks=null;}
    sync();rememberSelection();
  });
  body.addEventListener('beforeinput',event=>{
    if(event.target!==body)return;
    textEditBreaks=null;
    if(body.disabled||event.inputType?.startsWith('format')||event.inputType==='insertFromDrop'){event.preventDefault();return;}
    if(singleLineEdit(event))textEditBreaks=new Set(body.querySelectorAll('br'));
  });
  body.addEventListener('dragover',event=>event.preventDefault());
  body.addEventListener('drop',event=>event.preventDefault());
  body.addEventListener('paste',event=>{
    if(event.target!==body)return;
    event.preventDefault();if(body.disabled||save.disabled)return;
    const data=event.clipboardData;
    const candidates=data?.files?.length?[...data.files]:[...(data?.items??[])].filter(item=>item.kind==='file').map(item=>item.getAsFile()).filter(Boolean);
    const files=candidates.filter(file=>file.type.startsWith('image/'));
    const range=insertionRange();
    if(files.length){insertFiles(files,range);return;}
    const plain=data?.getData('text/plain')??'';
    if(!plain)return;
    focusRange(range);
    // Native insertion keeps the browser's text undo stack; HTML is never
    // inserted. Fall back to an explicit Range for browsers without it.
    textEditBreaks=/[\r\n]/.test(plain)?null:new Set(body.querySelectorAll('br'));
    if(!doc.execCommand('insertText',false,plain.replace(/\r\n?/g,'\n'))){
      range.deleteContents();const node=doc.createTextNode(plain.replace(/\r\n?/g,'\n'));range.insertNode(node);
      range.setStartAfter(node);range.collapse(true);focusRange(range);
    }
    if(textEditBreaks){markImageLayoutBreaks(body,textEditBreaks);textEditBreaks=null;}
    sync();rememberSelection();
  });
  picker.addEventListener('change',()=>{const files=[...picker.files];picker.value='';insertFiles(files,insertionRange());});
  return {root,body,dirty:()=>pending||draft.dirty,pending:()=>pending,document:()=>draft.document(),
    attachments:()=>draft.attachments().map(({id,bytes})=>({id,data:encodeScreenshot(bytes)}))};
}
