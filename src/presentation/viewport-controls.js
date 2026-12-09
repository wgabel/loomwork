/** One button binding for every atlas viewport. Layout-specific actions stay
 * in the adapter; controls never manipulate model or camera directly. */
export function bindViewportControls(root,{fit,zoom}){
  for(const control of root.querySelectorAll('[data-action]')){
    control.addEventListener('click',()=>{
      const action=control.dataset.action;
      if(action==='fit')fit();
      else if(action==='in'||action==='out')zoom(action==='in'?1.3:1/1.3);
    });
  }
}
