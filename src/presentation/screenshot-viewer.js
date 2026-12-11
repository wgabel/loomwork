import {element,button} from './dom.js';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A single explicit modal reading surface, scoped to its preview loan.
 * Does not fetch or own bytes; the caller pins the existing object URL. */
export function openScreenshotViewer({url,block,trigger,onClosed}){
  const dialog=element('dialog',undefined,'screenshot-viewer');
  dialog.setAttribute('aria-label','Screenshot viewer');dialog.dataset.screenshotViewer='';
  const heading=element('div',undefined,'screenshot-viewer-heading');
  const label=element('span',block.width+' × '+block.height+' px','muted');
  const stage=element('div',undefined,'screenshot-viewer-stage');
  const img=element('img');img.src=url;img.alt=block.alt||'Screenshot';img.draggable=false;
  stage.append(img);stage.tabIndex=0;stage.setAttribute('aria-label','Screenshot, scroll at actual size');
  let actual=false,closed=false,closing=false,sizeMotion=null,dialogMotion=null;
  const toggle=button('Actual size',()=>{actual=!actual;toggle.textContent=actual?'Fit image':'Actual size';toggle.setAttribute('aria-pressed',String(actual));resize(true);},'quiet');
  toggle.setAttribute('aria-pressed','false');
  const close=button('Close',()=>finish(false),'quiet');
  heading.append(label,toggle,close);dialog.append(heading,stage);document.body.append(dialog);
  function resize(animate=false){
    if(closed)return;
    const style=getComputedStyle(img),displayed={width:parseFloat(style.width),height:parseFloat(style.height)};
    sizeMotion?.cancel();sizeMotion=null;
    const scale=actual?1:Math.min(1,Math.max(1,stage.clientWidth-16)/block.width,Math.max(1,stage.clientHeight-16)/block.height);
    const width=block.width*scale,height=block.height*scale;
    img.style.width=width+'px';img.style.height=height+'px';
    dialog.dataset.imageMode=actual?'actual':'fit';
    if(animate&&!reduced()&&displayed.width>0){
      const animation=img.animate([{width:displayed.width+'px',height:displayed.height+'px'},{width:width+'px',height:height+'px'}],{duration:200,easing:'ease-out'});
      sizeMotion=animation;
      animation.finished.then(()=>{if(sizeMotion===animation)sizeMotion=null;},()=>{});
    }
    if(!actual){stage.scrollLeft=0;stage.scrollTop=0;}
  }
  let lastWidth=0,lastHeight=0;
  const observer=new ResizeObserver(()=>{
    const width=stage.clientWidth,height=stage.clientHeight;
    if(width===lastWidth&&height===lastHeight)return;
    lastWidth=width;lastHeight=height;
    if(!actual)resize(false);
  });
  function cleanup(){
    if(closed)return;closed=true;observer.disconnect();sizeMotion?.cancel();dialogMotion?.cancel();dialog.close();dialog.remove();
    onClosed?.();
    if(trigger.isConnected&&!trigger.closest('[inert]'))trigger.focus({preventScroll:true});
  }
  function finish(immediate=false){
    if(closed)return;
    if(immediate||reduced()){cleanup();return;}
    if(closing)return;closing=true;
    const style=getComputedStyle(dialog),from={opacity:style.opacity,transform:style.transform};
    dialogMotion?.cancel();dialogMotion=dialog.animate([from,{opacity:0,transform:'scale(.96)'}],{duration:160,easing:'ease-in',fill:'both'});
    dialogMotion.finished.then(cleanup,()=>{});
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false);});
  dialog.showModal();resize();lastWidth=stage.clientWidth;lastHeight=stage.clientHeight;observer.observe(stage);close.focus({preventScroll:true});
  if(!reduced()){
    dialogMotion=dialog.animate([{opacity:0,transform:'scale(.96)'},{opacity:1,transform:'scale(1)'}],{duration:200,easing:'ease-out'});
    dialogMotion.finished.catch(()=>{});
  }
  return {close:finish};
}
