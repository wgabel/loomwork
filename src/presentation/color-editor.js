import {element,button,field} from './dom.js';
/** Explicit save/reset controls bound to the entity's real color command. */
export function colorEditor({id,color,custom,writable,onSave}){
  const form=element('form',undefined,'identity-color-form');
  const input=element('input');input.type='color';input.name='entity-color';input.value=color;input.disabled=!writable;
  const save=button('Save color');save.type='submit';save.disabled=!writable;
  const reset=button('Use default',()=>onSave({type:'set-color',id,color:null}),'quiet');reset.disabled=!writable||!custom;
  const actions=element('div',undefined,'identity-color-actions');actions.append(save,reset);
  form.append(field('Color',input),actions);
  form.addEventListener('submit',e=>{e.preventDefault();onSave({type:'set-color',id,color:input.value});});
  return {form,input,save,reset};
}
