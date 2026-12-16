import {mentionChoices,mentionToken} from '../application/mentions.js';
import {button,element,field} from './dom.js';

// Keep focus and the browser selection in the originating control.
export function mentionPicker(host,input,org,onPick,source=null){
  const menu=element('div',undefined,'mention-menu');
  menu.popover='manual';menu.hidden=true;
  menu.id='mentions-'+crypto.randomUUID();
  menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Matching nodes');
  host.append(menu);
  input.setAttribute('aria-controls',menu.id);
  input.setAttribute('aria-autocomplete','list');
  let active=0,items=[];
  function close(){
    if(!menu.hidden)menu.hidePopover?.();
    menu.hidden=true;items=[];
    input.removeAttribute('aria-activedescendant');
  }
  function highlight(index){
    active=(index+items.length)%items.length;
    items.forEach((item,i)=>item.setAttribute('aria-selected',String(i===active)));
    input.setAttribute('aria-activedescendant',items[active].id);
    items[active].scrollIntoView({block:'nearest'});
  }
  input.addEventListener('input',event=>{
    close();
    if(event.target!==input||event.isComposing||input.disabled)return;
    const rich=input.isContentEditable,selection=window.getSelection();
    const range=rich&&selection.rangeCount?selection.getRangeAt(0).cloneRange():null;
    if(rich&&(!range?.collapsed||range.startContainer.nodeType!==3||!input.contains(range.startContainer)))return;
    const end=rich?range.startOffset:input.selectionStart;
    const prefix=(rich?range.startContainer.data:input.value).slice(0,end);
    const token=source!==null?prefix:mentionToken(prefix);
    if(!token)return;
    const choices=mentionChoices(org,token,source);
    if(!choices.length)return;
    menu.replaceChildren();
    items=choices.map((choice,index)=>{
      const duplicate=choices.some(other=>other!==choice&&other.label===choice.label);
      const option=button(choice.label+(duplicate?' · '+choice.id:''),()=>{
        if(input.disabled)return;
        close();
        if(source!==null)input.value='';
        else{
          const text=choice.token+' ';
          if(rich){
            range.setStart(range.startContainer,end-token.length);
            selection.removeAllRanges();selection.addRange(range);
            if(!document.execCommand('insertText',false,text)){
              range.deleteContents();
              const node=document.createTextNode(text);
              range.insertNode(node);selection.collapse(node,text.length);
              input.dispatchEvent(new Event('input',{bubbles:true}));
            }
          }else input.setRangeText(text,end-token.length,end,'end');
        }
        onPick(choice.id);
      },'quiet');
      option.id=menu.id+'-'+index;option.tabIndex=-1;
      option.setAttribute('role','option');
      option.addEventListener('pointerdown',e=>e.preventDefault());
      menu.append(option);
      return option;
    });
    const caret=range?.getBoundingClientRect(),box=caret?.height?caret:input.getBoundingClientRect();
    menu.hidden=false;menu.showPopover?.();
    menu.style.left=Math.max(8,Math.min(box.left,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(8,box.bottom+menu.offsetHeight+8<innerHeight?box.bottom+4:box.top-menu.offsetHeight-4)+'px';
    highlight(0);
  });
  for(const name of ['blur','pointerdown','scroll'])input.addEventListener(name,close);
  input.addEventListener('keydown',event=>{
    if(!items.length||event.isComposing)return;
    if(!['ArrowDown','ArrowUp','Escape','Enter'].includes(event.key)){
      if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(event.key))close();
      return;
    }
    event.preventDefault();event.stopPropagation();
    if(event.key==='Escape')close();
    else if(event.key==='Enter')items[active].click();
    else highlight(active+(event.key==='ArrowDown'?1:-1));
  });
}

export function nodeMentions(form,org,source,view,navigate){
  const input=element('input'),links=element('div',undefined,'mention-links');
  input.placeholder='@john.smith';input.autocomplete='off';input.disabled=!view.writable;
  view.controls.push(input);
  const related=org.relationships.filter(l=>l.kind==='mention');
  const original=related.filter(l=>l.externalId===source).map(l=>l.internalId);
  const ids=[...original];
  const jump=id=>button('@'+org.get(id).name,()=>navigate(id),'quiet');
  function render(){
    links.replaceChildren();
    for(const id of ids){
      const remove=button('×',()=>{
        if(input.disabled)return;
        ids.splice(ids.indexOf(id),1);render();view.updateDirty();input.focus();input.dispatchEvent(new Event('change',{bubbles:true}));
      },'quiet');
      remove.disabled=!view.writable;
      remove.setAttribute('aria-label','Remove mention '+org.get(id).name);
      const chip=element('span');chip.append(jump(id),remove);links.append(chip);
    }
  }
  form.append(field('Mentions',input),links);
  mentionPicker(form,input,org,id=>{
    if(!ids.includes(id))ids.push(id);
    render();view.updateDirty();input.dispatchEvent(new Event('change',{bubbles:true}));
  },source);
  render();
  const incoming=related.filter(l=>l.internalId===source);
  if(incoming.length){
    const backlinks=element('div',undefined,'mention-links');
    for(const link of incoming)backlinks.append(jump(link.externalId));
    form.append(element('span','Mentioned by','muted'),backlinks);
  }
  return {ids,dirty:()=>JSON.stringify(ids)!==JSON.stringify(original)};
}
