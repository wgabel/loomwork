export const layers=Object.freeze(['companies','projects','notes']);
export const layerNames=Object.freeze({companies:'Structure',projects:'Projects',notes:'History'});
export function layerPosition(layer,active){
  const i=layers.indexOf(layer),j=layers.indexOf(active);
  if(i<0||j<0)throw new Error('Unknown atlas layer');
  return i===j?'active':i<j?'past':'future';
}

/** Three stable surfaces. Navigation never alters a camera or a domain entity. */
export class LayerDeck {
  #active='companies';
  constructor(root,onChange,canChange=()=>true,beforeChange=()=>{}){
    this.root=root;this.canvas=root.querySelector('#canvas');this.structureLabel=this.canvas.getAttribute('aria-label');this.onChange=onChange;this.canChange=canChange;this.beforeChange=beforeChange;
    this.buttons=[...root.querySelectorAll('[data-layer-target]')];
    this.surfaces=[...root.querySelectorAll('[data-surface]')];
    this.landmarks=[...root.querySelectorAll('[data-landmark]')];
    for(const button of this.buttons)button.addEventListener('click',()=>this.go(button.dataset.layerTarget));
    for(const button of this.landmarks)button.addEventListener('click',()=>this.go(button.dataset.landmark));
    root.querySelector('.atlas-rail').addEventListener('keydown',e=>{
      const i=layers.indexOf(this.#active),next=e.key==='ArrowDown'?Math.min(2,i+1):e.key==='ArrowUp'?Math.max(0,i-1):e.key==='Home'?0:e.key==='End'?2:-1;
      if(next<0)return;e.preventDefault();this.go(layers[next]);this.buttons[layers.indexOf(this.#active)].focus();
    });
    this.sync();
  }
  get active(){return this.#active;}
  go(layer){
    if(!layers.includes(layer)||layer===this.#active||!this.canChange(layer))return false;
    const previous=this.#active;
    this.beforeChange(layer,previous);
    this.#active=layer;this.sync();this.onChange(layer,previous);return true;
  }
  sync(){
    this.root.dataset.layer=this.#active;
    for(const surface of this.surfaces){const position=layerPosition(surface.dataset.surface,this.#active);surface.dataset.position=position;surface.inert=position!=='active';if(position==='active'&&this.canvas.parentNode!==surface)surface.prepend(this.canvas);}
    this.canvas.inert=false;this.canvas.tabIndex=0;this.canvas.removeAttribute('aria-hidden');this.canvas.dataset.tableVisible='false';
    this.canvas.setAttribute('aria-label',this.#active==='companies'?this.structureLabel:layerNames[this.#active]+' canvas. Pan and zoom; select an entity. Use navigation for keyboard-accessible selection.');
    for(const button of this.buttons){if(button.dataset.layerTarget===this.#active)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');}
    for(const button of this.landmarks)button.hidden=layerPosition(button.dataset.landmark,this.#active)!=='past';
  }
}
