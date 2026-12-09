/** Single screen-space identity travelling between layer surfaces. CSS/WAAPI
 * handles transforms on the compositor; no extra canvas frame scheduler. */
const duration=480,easing='cubic-bezier(.22,.75,.22,1)';
const center=rect=>({x:rect.left+rect.width/2,y:rect.top+rect.height/2,radius:rect.width/2});
export class ContextAnchor {
  constructor(root,activate){
    this.root=root;this.button=root.querySelector('#atlas-context-anchor');this.marker=this.button.querySelector('.anchor-marker');this.name=this.button.querySelector('.anchor-name');
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');this.animation=null;this.returning=false;this.ref=null;
    this.button.addEventListener('click',()=>{if(this.ref&&!this.returning)activate(this.ref);});
    this.motion.addEventListener('change',()=>{if(this.motion.matches&&this.animation)this.animation.finish();});
  }
  matches(ref){return !this.button.hidden&&this.ref?.type===ref.type&&this.ref.id===ref.id;}
  currentPoint(){return this.button.hidden?null:center(this.marker.getBoundingClientRect());}
  surfacePoint(layer,local,settled=false){
    if(!local)return null;
    const surface=this.root.querySelector('[data-surface="'+layer+'"]'),r=surface.getBoundingClientRect();
    const w=surface.clientWidth,h=surface.clientHeight;
    if(!w||!h||local.x<0||local.x>w||local.y<0||local.y>h)return null;
    if(settled){
      const stage=this.root.getBoundingClientRect();
      return {x:stage.left+local.x,y:stage.top+this.root.clientHeight-h+local.y,radius:local.radius};
    }
    return {x:r.left+local.x*r.width/w,y:r.top+local.y*r.height/h,radius:local.radius*r.width/w};
  }
  cancel(){if(this.animation){this.animation.cancel();this.animation=null;}this.button.dataset.motion='idle';this.returning=false;}
  hide(){this.cancel();this.ref=null;this.button.hidden=true;this.button.inert=true;this.root.dataset.anchorVisible='false';}
  show(model,layer,source=null){
    if(!model){this.hide();return;}
    const same=this.matches(model.ref),old=same?this.currentPoint():null;
    const unchanged=same&&!this.returning&&this.button.dataset.layer===layer;
    if(unchanged&&!source){this.name.textContent=model.name;this.button.style.setProperty('--anchor-color',model.color);return;}
    this.cancel();this.ref=model.ref;
    this.button.hidden=false;this.button.inert=false;
    this.root.dataset.anchorVisible='true';
    this.button.dataset.entityId=model.ref.id;this.button.dataset.entityType=model.ref.type;this.button.dataset.layer=layer;this.button.dataset.status=model.status??'';
    this.name.textContent=model.name;this.button.title='Return to '+model.name;this.button.setAttribute('aria-label','Context: '+model.name+'. Return to source');
    this.button.style.setProperty('--anchor-color',model.color);
    this.button.style.setProperty('--anchor-offset',layer==='notes'?'calc(2 * var(--landmark-height))':'var(--landmark-height)');
    const target=this.currentPoint(),from=source??old;
    if(!from||this.motion.matches||!target)return;
    const transform=this.transform(from,target);
    this.play([{transform,opacity:.8},{transform:'none',opacity:1}],false);
  }
  transform(point,target){
    const scale=Math.max(.15,Math.min(4,point.radius/target.radius));
    return 'translate('+ (point.x-target.x)+'px,'+(point.y-target.y)+'px) scale('+scale+')';
  }
  play(frames,returning,onFinish){
    this.returning=returning;this.button.dataset.motion='running';this.button.inert=returning;
    const animation=this.button.animate(frames,{duration,easing,fill:'none'});this.animation=animation;
    animation.onfinish=()=>{if(this.animation!==animation)return;this.animation=null;this.button.dataset.motion='idle';this.returning=false;if(returning){this.hide();onFinish?.();}};
  }
  returnTo(point,onFinish){
    const from=this.currentPoint();
    if(!point||!from||this.motion.matches){this.hide();onFinish?.();return;}
    this.cancel();const target=this.currentPoint();
    this.root.dataset.anchorVisible='false';
    this.play([{transform:this.transform(from,target),opacity:1},{transform:this.transform(point,target),opacity:0}],true,onFinish);
  }
}
