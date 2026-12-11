import {element,button} from './dom.js';
import {openScreenshotViewer} from './screenshot-viewer.js';
import {pngMetadata,maxImageBytes,encodeImageData} from '../domain/note-image.js';

const lifetimes=new WeakMap();
/** Only an opened contextual reader/editor activates media. Hidden form
 * sources never request bytes. Return a release callback for the loan. */
export function activateNoteMedia(root){
  const media=[...root.querySelectorAll('[data-note-media]')].map(node=>lifetimes.get(node)).filter(Boolean);
  for(const item of media)item.activate();
  return ()=>{for(const item of media)item.deactivate();};
}
export function attachNoteMedia(root,onActive=()=>{}){
  root.dataset.noteMedia='';
  const media=new NoteMedia(onActive);
  lifetimes.set(root,media);
  return media;
}

export async function capturePng(file,id){
  if(file.type!=='image/png')throw new Error('Paste or choose a PNG screenshot');
  if(file.size>maxImageBytes)throw new Error('Screenshot exceeds 8 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer()),metadata=pngMetadata(bytes);
  const bitmap=await createImageBitmap(file);
  try{
    if(bitmap.width!==metadata.width||bitmap.height!==metadata.height)throw new Error('Screenshot dimensions do not match PNG');
  }finally{bitmap.close();}
  return {block:{type:'image',id,...metadata,alt:''},bytes};
}
export const encodeScreenshot=encodeImageData;

/** Retain decoded image data only while the bounded preview intersects the
 * visible scroll surface. An async completion cannot revive a released URL. */
class NoteMedia {
  #items=new Map();#observer=null;#active=false;#onActive;#viewer=null;
  constructor(onActive){this.#onActive=onActive;}
  preview(block,load){
    const frame=element('div',undefined,'note-image-frame');
    frame.style.aspectRatio=String(block.width)+' / '+String(block.height);
    frame.dataset.state='idle';
    const img=element('img');img.alt=block.alt||'Screenshot';img.decoding='async';
    const status=button('Load screenshot',()=>this.#load(item),'note-image-status quiet');
    const open=button('View original',()=>this.#open(item),'note-image-open quiet');
    const item={frame,img,status,open,block,load,token:0,url:null,loading:false,visible:false};
    frame.append(img,status,open);this.#items.set(frame,item);
    if(this.#active)this.#observer.observe(frame);
    return frame;
  }
  activate(){
    if(this.#active)return;this.#active=true;
    this.#observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const item=this.#items.get(entry.target);if(!item)continue;
        item.visible=entry.isIntersecting;
        if(item.visible)this.#load(item);else if(this.#viewer?.item!==item)this.#unload(item);
      }
    },{rootMargin:'64px'});
    for(const frame of this.#items.keys())this.#observer.observe(frame);
    this.#onActive(true);
  }
  deactivate(){
    if(!this.#active)return;
    this.#active=false;this.#viewer?.control.close(true);this.#observer.disconnect();this.#observer=null;
    for(const item of this.#items.values()){item.visible=false;this.#unload(item);}
    this.#onActive(false);
  }
  remove(frame){
    const item=this.#items.get(frame);if(!item)return;
    if(this.#viewer?.item===item)this.#viewer.control.close(true);
    this.#observer?.unobserve(frame);this.#unload(item);this.#items.delete(frame);
  }
  #open(item){
    if(!this.#active||this.#viewer||!item.url||item.frame.dataset.state!=='ready')return;
    const control=openScreenshotViewer({url:item.url,block:{...item.block,alt:item.img.alt},trigger:item.open,onClosed:()=>{
      this.#viewer=null;if(!item.visible||!this.#active)this.#unload(item);
    }});
    this.#viewer={item,control};
  }
  #unload(item){
    item.token++;item.loading=false;
    item.img.removeAttribute('src');if(item.url)URL.revokeObjectURL(item.url);item.url=null;
    item.frame.dataset.state='idle';item.status.textContent='Load screenshot';item.status.disabled=false;
  }
  async #load(item){
    if(!this.#active||item.loading||item.frame.dataset.state==='ready'||!this.#items.has(item.frame))return;
    const token=++item.token;item.loading=true;item.frame.dataset.state='loading';
    item.status.textContent='Loading screenshot…';item.status.disabled=true;
    try{
      const payload=await item.load();
      if(token!==item.token||!this.#active)return;
      if(!payload||payload.mime!==item.block.mime)throw new Error('Missing screenshot');
      const metadata=pngMetadata(payload.bytes);
      if(['width','height','mime','byteLength'].some(key=>metadata[key]!==item.block[key]))throw new Error('Screenshot metadata mismatch');
      item.url=URL.createObjectURL(new Blob([payload.bytes],{type:payload.mime}));item.img.src=item.url;
      await item.img.decode();
      if(token!==item.token||!this.#active)return;
      if(item.img.naturalWidth!==item.block.width||item.img.naturalHeight!==item.block.height)throw new Error('Screenshot dimensions mismatch');
      item.frame.dataset.state='ready';
    }catch{
      if(token!==item.token)return;
      this.#unload(item);item.frame.dataset.state='error';item.status.textContent='Screenshot unavailable — retry';
    }finally{
      if(token===item.token){item.loading=false;item.status.disabled=false;}
    }
  }
}
