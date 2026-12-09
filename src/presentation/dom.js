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
