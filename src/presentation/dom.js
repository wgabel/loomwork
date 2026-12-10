/** Shared DOM primitives for web adapters only. */
export function element(tag,text,className=''){
  const node=document.createElement(tag);node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}
export function button(text,action,className=''){
  const node=element('button',text,className);node.type='button';
  if(action)node.addEventListener('click',action);
  return node;
}
export function field(label,control){
  const wrapper=element('label',undefined,'inspector-field');
  wrapper.append(element('span',label),control);return wrapper;
}

/** Shared native search and select, preserving a still-eligible selection.
 * The application supplies bounded choices; this helper does not decide eligibility. */
export function searchableNodeSelect({name,choices,selected,find,writable,onSearch=()=>{}}){
  const search=element('input');search.type='search';search.placeholder='Search nodes';search.disabled=!writable;
  const select=element('select');select.name=name;select.disabled=!writable;
  const options=items=>items.map(candidate=>{const option=element('option',candidate.name);option.value=candidate.id;return option;});
  select.append(...options(choices));
  if(selected!==undefined)select.value=selected;
  search.addEventListener('input',()=>{
    const current=select.value;
    select.replaceChildren(...options(find(search.value,current)));
    if([...select.options].some(option=>option.value===current))select.value=current;
    onSearch();
  });
  return {search,select};
}

/** Convert actual DOM exclusions to canvas-local CSS coordinates.
 * During a scaled layer transition the coordinate spaces are not equivalent.
 */
export function readCanvasExclusions(canvas,width,height,controls){
  const rect=canvas.getBoundingClientRect();
  if(Math.abs(rect.width-width)>1||Math.abs(rect.height-height)>1)return null;
  const reserved=[];
  for(const control of controls){
    if(control.hidden)continue;
    const r=control.getBoundingClientRect();
    if(r.width&&r.height&&r.right>rect.left&&r.left<rect.right&&r.bottom>rect.top&&r.top<rect.bottom)
      reserved.push({left:r.left-rect.left,top:r.top-rect.top,right:r.right-rect.left,bottom:r.bottom-rect.top});
  }
  return reserved;
}

/** Browser observation shared by viewport adapters. The caller retains
 * resize, layer visibility and rendering policies. */
export function observeViewport({canvas,surface,panels,reducedMotion,resize,invalidate,onPositionChange,shouldInvalidatePanels=()=>true}){
  const sizes=new ResizeObserver(()=>resize());
  sizes.observe(canvas);
  const changes=new MutationObserver(records=>{
    const positionChanged=onPositionChange&&records.some(record=>record.target===surface);
    const panelsChanged=records.some(record=>panels.includes(record.target));
    if(positionChanged)onPositionChange();
    if(positionChanged||(panelsChanged&&shouldInvalidatePanels()))invalidate();
  });
  for(const panel of panels)changes.observe(panel,{attributes:true,attributeFilter:['hidden']});
  if(onPositionChange)changes.observe(surface,{attributes:true,attributeFilter:['data-position']});
  const transitionEnded=event=>{if(event.target===surface)invalidate();};
  const motionChanged=()=>invalidate();
  surface.addEventListener('transitionend',transitionEnded);
  reducedMotion.addEventListener('change',motionChanged);
  resize();
  return ()=>{
    sizes.disconnect();changes.disconnect();
    surface.removeEventListener('transitionend',transitionEnded);
    reducedMotion.removeEventListener('change',motionChanged);
  };
}


/** Transfer live controls to a contextual surface, preserving listeners and
 * the owning EditorSession. A rebuilt original view invalidates its slots. */
export function borrowControls(section,input,status=null){
  if(!section)return null;
  const wasOpen=section.tagName==='DETAILS'?section.open:null;
  if(wasOpen!==null)section.open=true;
  const nodes=[section,...(status?[status]:[])],slots=nodes.map(node=>{
    const slot=document.createComment('context form');node.before(slot);return {node,slot};
  });
  const content=element('div',undefined,'context-editor-fields');content.append(...nodes);
  return {content,input,release:()=>{
    if(wasOpen!==null)section.open=wasOpen;
    for(const {node,slot} of slots)if(slot.parentNode)slot.replaceWith(node);
  }};
}
