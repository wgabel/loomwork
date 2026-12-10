import {element,button} from './dom.js';
import {attachNoteMedia} from './note-media.js';
import {exportNote} from '../application/note-export.js';
import {noteDocument} from '../domain/note-document.js';

/** Shared reader for contextual notes; example entries carry body rather
 * than content. Preserve exact ordering and line breaks across text blocks. */
export function renderNoteDocument(entry,loadImage=async()=>null,{exportable=false}={}){
  const root=element('div',undefined,'atlas-reading-body');
  let active=false,operation=null;
  const media=attachNoteMedia(root,value=>{
    active=value;
    if(!value)operation?.abort();
  });
  const document=noteDocument({...entry,content:entry.content??entry.body??''});
  for(const block of document.blocks){
    if(block.type==='text')root.append(element('span',block.text));
    else root.append(media.preview(block,()=>loadImage(entry.id,block.id)));
  }
  return root;
}


/** Saved note export belongs to the reader, never to an unsaved draft.
 * The active media loan also owns export cancellation. */
export function noteExportControls(entry,loadImage){
  const root=element('div',undefined,'note-export-controls');
  const status=element('p','','muted');status.setAttribute('role','status');
  let active=false,operation=null;
  const format=element('select');format.setAttribute('aria-label','Note export format');
  for(const [id,label] of [['html','HTML'],['json','JSON']]){
    const option=element('option',label);option.value=id;format.append(option);
  }
  const exportButton=button('Export note',async()=>{
    if(!active||operation)return;
    const controller=new AbortController();operation=controller;
    exportButton.disabled=true;format.disabled=true;status.textContent='Preparing export…';
    try{
      const result=await exportNote(entry,format.value,loadImage,{signal:controller.signal});
      if(!active||controller.signal.aborted)return;
      const url=URL.createObjectURL(new Blob([result.text],{type:result.mime+';charset=utf-8'}));
      const link=element('a');link.href=url;link.download=result.filename;
      // The download is a direct local browser action. Release after the
      // browser has consumed the URL, without retaining attachment bytes.
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),0);
      status.textContent='Export prepared.';
    }catch(error){if(active&&!controller.signal.aborted)status.textContent=error.message||'Export failed';}
    finally{if(operation===controller){operation=null;exportButton.disabled=false;format.disabled=false;}}
  },'quiet');
  attachNoteMedia(root,value=>{
    active=value;
    if(!value){operation?.abort();status.textContent='';}
  });
  const actions=element('div',undefined,'note-export-actions');
  actions.append(format,exportButton);root.append(actions,status);return root;
}
