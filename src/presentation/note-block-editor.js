import {element,button} from './dom.js';
import {NoteDraft} from './note-draft.js';
import {attachNoteMedia,capturePng,encodeScreenshot} from './note-media.js';
import {maxImageBytes,maxImagesPerNote,maxAttachmentBytes} from '../domain/note-image.js';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/** DOM-only spatial change: preserve the existing run and animate the
 * introduced or retired row from its actual rendered height. */
function animateRow(row,enter,onDone=()=>{}){
  if(reduced()){onDone();return;}
  const height=row.getBoundingClientRect().height;
  const from=enter?0:height,to=enter?height:0;
  row.style.overflow='hidden';
  const animation=row.animate([{maxHeight:from+'px',opacity:enter?0:1},{maxHeight:to+'px',opacity:enter?1:0}],{duration:200,easing:'ease-out',fill:'both'});
  animation.finished.then(()=>{animation.cancel();row.style.removeProperty('overflow');onDone();},()=>onDone());
}

/** Native text editing, no HTML parsing. New bytes are draft-only until
 * EditorSession commits the existing history command. */
export function noteBlockEditor({document,noteId,loadImage,view,save}){
  const draft=new NoteDraft(document),root=element('section',undefined,'note-block-editor');
  const heading=element('div',undefined,'note-block-heading');
  const picker=element('input');picker.type='file';picker.accept='image/png';picker.multiple=true;picker.hidden=true;
  const list=element('div',undefined,'note-block-list');
  const rows=new Map();
  let active=false,epoch=0,pending=false,lastText=null,disabled=[],previousSave=false;
  const controls=[];
  const register=control=>{controls.push(control);view.controls.push(control);return control;};
  const unregister=control=>{for(const array of [controls,view.controls]){const i=array.indexOf(control);if(i>=0)array.splice(i,1);}};
  const media=attachNoteMedia(root,value=>{
    active=value;
    if(!value){epoch++;endCapture();}
  });
  const choose=register(button(undefined,()=>picker.click(),'quiet manuscript-attachment'));
  const icon=element('span','▧','manuscript-attachment-icon');icon.setAttribute('aria-hidden','true');
  choose.append(icon,element('span','Insert screenshot'));choose.setAttribute('aria-label','Insert PNG screenshot');choose.title='Insert PNG screenshot or paste into the text';
  register(picker);heading.append(choose,picker);
  root.append(list,heading);

  function endCapture(){
    if(!pending)return;
    pending=false;
    for(const [control,wasDisabled] of disabled)control.disabled=wasDisabled;
    disabled=[];save.disabled=previousSave;view.updateDirty();
  }
  async function insertFiles(files,target){
    if(!active||pending||save.disabled||!target||!rows.has(target)||!files.length)return;
    const existing=draft.parts.filter(p=>p.type==='image').length;
    const newBytes=draft.attachments().reduce((sum,a)=>sum+a.bytes.byteLength,0);
    if(existing+files.length>maxImagesPerNote||files.some(file=>file.type!=='image/png'||file.size>maxImageBytes)||
      newBytes+files.reduce((sum,file)=>sum+file.size,0)>maxAttachmentBytes){
      view.announce('Choose PNG screenshots within the image count and size limits.','error');return;
    }
    const input=rows.get(target).input,start=input.selectionStart,end=input.selectionEnd;
    draft.setText(target,input.value);
    const token=++epoch;
    pending=true;previousSave=save.disabled;save.disabled=true;
    disabled=controls.map(control=>[control,control.disabled]);for(const [control] of disabled)control.disabled=true;
    view.updateDirty();view.announce('Reading screenshot…');
    try{
      const captures=[];
      for(const file of files){
        captures.push(await capturePng(file,crypto.randomUUID()));
        if(!active||token!==epoch||root.closest('[inert]'))return;
      }
      const tail=draft.insert(target,start,end,captures);
      input.value=target.text;
      const parts=draft.parts,first=parts.indexOf(target)+1,last=parts.indexOf(tail);
      let anchor=rows.get(target).row;
      for(const part of parts.slice(first,last+1)){
        const row=mount(part);anchor.after(row);anchor=row;animateRow(row,true,()=>{
          if(part===tail&&globalThis.document.activeElement===rows.get(tail)?.input)rows.get(tail).input.scrollIntoView({block:'nearest',behavior:reduced()?'auto':'smooth'});
        });
      }
      lastText=tail;view.announce('Screenshot added — save to keep it.');endCapture();
      const next=rows.get(tail).input;next.focus({preventScroll:!reduced()});next.setSelectionRange(0,0);
    }catch(error){
      if(active&&token===epoch)view.announce(error.message||'Unable to read screenshot','error');
    }finally{if(token===epoch)endCapture();}
  }
  function mount(part){
    const row=element('div',undefined,'note-block-row');
    if(part.type==='text'){
      const input=register(element('textarea'));input.name='history-content';input.rows=4;
      input.value=part.text;input.setAttribute('aria-label','Notes text');
      input.placeholder='Write a note…';
      input.addEventListener('focus',()=>{lastText=part;});
      input.addEventListener('input',()=>{draft.setText(part,input.value);view.updateDirty();});
      input.addEventListener('paste',event=>{
        const data=event.clipboardData;
        const candidates=data?.files?.length?[...data.files]:[...(data?.items??[])].filter(item=>item.kind==='file').map(item=>item.getAsFile()).filter(Boolean);
        const files=candidates.filter(file=>file.type.startsWith('image/'));
        if(!files.length)return;event.preventDefault();insertFiles(files,part);
      });
      row.append(input);rows.set(part,{row,input});return row;
    }
    const block=part.block;row.dataset.imageId=block.id;
    const preview=media.preview(block,()=>part.bytes?Promise.resolve({mime:block.mime,bytes:part.bytes}):loadImage(noteId,block.id));
    const alt=register(element('input'));alt.type='text';alt.maxLength=500;alt.value=block.alt;alt.placeholder='Describe screenshot (optional)';alt.setAttribute('aria-label','Screenshot description');
    alt.addEventListener('input',()=>{draft.setAlt(block.id,alt.value);preview.querySelector('img').alt=alt.value||'Screenshot';view.updateDirty();});
    const remove=register(button('×',()=>{
      if(save.disabled||!draft.remove(block.id))return;
      row.inert=true;unregister(alt);unregister(remove);rows.delete(part);view.updateDirty();
      animateRow(row,false,()=>{media.remove(preview);row.remove();});
      const next=lastText&&rows.get(lastText)?.input;if(next)next.focus({preventScroll:true});
    },'quiet'));
    remove.setAttribute('aria-label','Remove image');remove.title='Remove screenshot';
    const caption=element('div',undefined,'manuscript-image-caption');caption.append(alt,remove);
    row.append(preview,caption);rows.set(part,{row});return row;
  }
  for(const part of draft.parts){list.append(mount(part));if(part.type==='text')lastText=part;}
  picker.addEventListener('change',()=>{
    const files=[...picker.files];picker.value='';insertFiles(files,lastText);
  });
  return {root,dirty:()=>pending||draft.dirty,pending:()=>pending,
    document:()=>draft.document(),
    attachments:()=>draft.attachments().map(({id,bytes})=>({id,data:encodeScreenshot(bytes)}))};
}
