import {element,button} from './dom.js';
/** Accessible, horizontally overflowable context trail. Colors accent labels, never replace them. */
export class Breadcrumbs {
  constructor(root){this.root=root;this.key=null;}
  render(items){
    const key=JSON.stringify(items.map(({id,title,color})=>[id,title,color]));
    if(this.key===key)return;
    const active=this.root.contains(document.activeElement)?document.activeElement.dataset.crumbId:null;
    this.key=key;
    const nodes=[];
    items.forEach((item,i)=>{
      if(i){const divider=element('span','›','crumb-divider');divider.setAttribute('aria-hidden','true');nodes.push(divider);}
      const crumb=button('',item.activate,'crumb');crumb.dataset.crumbId=item.id;
      if(item.id==='layer:companies')crumb.id='root'; // Stable DOM hook, now a breadcrumb rather than an Overview button.
      crumb.title=item.title;crumb.setAttribute('aria-label',item.title);crumb.style.setProperty('--crumb-color',item.color);
      const dot=element('span',undefined,'crumb-color');dot.setAttribute('aria-hidden','true');
      crumb.append(dot,element('span',item.title,'crumb-text'));
      if(i===items.length-1)crumb.setAttribute('aria-current','location');
      nodes.push(crumb);
    });
    this.root.replaceChildren(...nodes);this.root.scrollLeft=this.root.scrollWidth;
    if(active)nodes.find(n=>n.dataset.crumbId===active)?.focus({preventScroll:true});
  }
}
