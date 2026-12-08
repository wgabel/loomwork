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
