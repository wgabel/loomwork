/** Shared sibling editor pane. The existing editor session owns the borrowed form and
 * its revision/draft; this adapter only owns geometry, focus and the loan. */
export class DockedEditorPanel {
  #loan=null;#timer=null;#focusFrame=null;#focusOrigin=null;#noteShare=70;#drag=null;#focused=false;
  constructor(workspace,panel,content,{back,focusCanvas,reducedMotion,requestFrame=fn=>requestAnimationFrame(fn),cancelFrame=id=>cancelAnimationFrame(id)}){
    this.workspace=workspace;this.panel=panel;this.content=content;this.focusCanvas=focusCanvas;this.reducedMotion=reducedMotion;this.requestFrame=requestFrame;this.cancelFrame=cancelFrame;
    panel.querySelector('#editor-panel-back').addEventListener('click',back);
    this.heading=panel.querySelector('#editor-panel-title');
    this.divider=panel.querySelector('#editor-panel-divider');
    this.expand=panel.querySelector('#editor-panel-expand');
    this.stage=workspace.querySelector?.('#atlas-stage');
    this.navigation=workspace.parentElement?.querySelector('#navigation-panel');
    this.narrow=globalThis.matchMedia?.('(max-width:600px)');
    try {
      const stored=Number(globalThis.localStorage?.getItem('loomwork.noteWorkspaceShare'));
      if(stored>=35&&stored<=90)this.#noteShare=stored;
    } catch { /* Storage is optional; the current session still works. */ }
    this.expand?.addEventListener('pointerdown',event=>event.preventDefault());
    this.expand?.addEventListener('click',()=>this.setFocus(!this.#focused));
    this.divider?.addEventListener('pointerdown',event=>this.beginResize(event));
    this.divider?.addEventListener('pointermove',event=>this.moveResize(event));
    for(const name of ['pointerup','pointercancel','lostpointercapture'])this.divider?.addEventListener(name,()=>this.endResize());
    this.divider?.addEventListener('keydown',event=>this.resizeKey(event));
    this.narrow?.addEventListener('change',()=>this.updateDivider());
    panel.addEventListener('transitionend',event=>{
      if(event.target!==panel||event.propertyName!=='flex-basis')return;
      if(this.open)this.focusInput();else this.finish();
    });
    reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches&&!this.open)this.finish();});
  }
  get open(){return this.workspace.dataset.editorOpen==='true';}
  get mode(){return this.open?this.panel.dataset.mode:null;}
  get entityId(){return this.open?this.panel.dataset.entityId:null;}
  get documentOpen(){return this.open&&this.panel.dataset.document==='true';}
  get focused(){return this.documentOpen&&this.#focused;}
  get minimumShare(){return this.narrow?.matches?60:35;}
  updateDivider(){
    if(!this.documentOpen)return;
    this.divider.setAttribute('aria-orientation',this.narrow?.matches?'horizontal':'vertical');
    const share=Math.max(this.minimumShare,this.#noteShare);
    this.divider.setAttribute('aria-valuemin',String(this.minimumShare));
    this.divider.setAttribute('aria-valuenow',String(share));
    this.panel.style.setProperty('--note-share',share+'%');
  }
  setShare(value,{persist=true,snap=false}={}){
    if(!this.documentOpen||!Number.isFinite(value))return;
    let share=Math.max(this.minimumShare,Math.min(90,Math.round(value)));
    if(snap)for(const preset of [this.minimumShare,70,90])if(Math.abs(share-preset)<=3){share=preset;break;}
    this.#noteShare=share;
    this.panel.style.setProperty('--note-share',share+'%');
    this.updateDivider();
    if(persist)try{globalThis.localStorage?.setItem('loomwork.noteWorkspaceShare',String(share));}catch{}
  }
  setFocus(value){
    if(!this.documentOpen||this.#focused===value)return false;
    this.endResize();
    this.#focused=value;
    this.panel.dataset.focused=String(value);
    this.divider.hidden=value;
    this.expand.setAttribute('aria-pressed',String(value));
    const label=value?'Restore note workspace':'Expand note workspace';
    this.expand.setAttribute('aria-label',label);this.expand.title=label;
    if(this.stage)this.stage.inert=value;
    if(this.navigation)this.navigation.inert=value;
    // Do not move or rebuild the borrowed form: caret, scroll and draft survive.
    return true;
  }
  beginResize(event){
    if(!this.documentOpen||this.#focused||event.button!==0)return;
    event.preventDefault();
    this.#drag=event.pointerId;this.panel.dataset.resizing='true';
    this.divider.setPointerCapture(event.pointerId);
  }
  moveResize(event){
    if(this.#drag!==event.pointerId)return;
    const rect=this.workspace.getBoundingClientRect();
    const share=this.narrow?.matches?(rect.bottom-event.clientY)/rect.height:(rect.right-event.clientX)/rect.width;
    this.setShare(share*100,{persist:false});
  }
  endResize(){
    if(this.#drag===null)return;
    const id=this.#drag;this.#drag=null;
    delete this.panel.dataset.resizing;
    if(this.divider.hasPointerCapture(id))this.divider.releasePointerCapture(id);
    this.setShare(this.#noteShare,{snap:true});
  }
  resizeKey(event){
    if(!this.documentOpen||this.#focused)return;
    const narrow=this.narrow?.matches;
    const increase=narrow?'ArrowUp':'ArrowLeft',decrease=narrow?'ArrowDown':'ArrowRight';
    const current=Math.max(this.minimumShare,this.#noteShare);
    const value=event.key===increase?current+5:event.key===decrease?current-5:event.key==='Home'?this.minimumShare:event.key==='End'?90:null;
    if(value===null)return;
    event.preventDefault();this.setShare(value);
  }
  show(id,borrowed,{title='Editor',mode='edit'}={}){
    this.finish();
    this.#loan=borrowed;this.panel.dataset.entityId=id??'';this.panel.dataset.mode=mode;
    this.heading.textContent=title;this.panel.setAttribute('aria-label',title);
    this.content.replaceChildren(borrowed.content);
    const isDocument=Boolean(borrowed.content.querySelector?.('.manuscript-form'));
    if(isDocument){
      this.panel.dataset.document='true';
      this.panel.style.setProperty('--note-share',this.#noteShare+'%');
      this.divider.hidden=false;this.expand.hidden=false;
    }
    this.panel.inert=false;this.workspace.dataset.editorOpen='true';
    if(isDocument)this.updateDivider();
    // Attempt synchronously for touch keyboards, then retry after layout.
    this.#focusOrigin=this.panel.ownerDocument.activeElement;
    this.focusInput();
    if(borrowed.input&&this.panel.ownerDocument.activeElement!==borrowed.input){
      this.#focusFrame=this.requestFrame(()=>{this.#focusFrame=null;this.focusInput();});
    }
  }
  focusInput(){
    if(!this.open||!this.#loan?.input)return;
    const doc=this.panel.ownerDocument,active=doc.activeElement;
    if(active===this.#loan.input)return;
    if(active===this.#focusOrigin||active===doc.body)this.#loan.input.focus({preventScroll:true});
  }
  close({restoreFocus=true}={}){
    if(!this.open)return;
    this.endResize();
    if(this.stage&&this.#focused)this.stage.inert=false;
    if(this.navigation&&this.#focused)this.navigation.inert=false;
    this.workspace.dataset.editorOpen='false';this.panel.inert=true;
    this.cancelInputFocus();
    if(restoreFocus)this.focusCanvas();
    // Keep the inert content mounted for the exit; release its original
    // inspector slots on completion, including an interrupted CSS transition.
    if(this.reducedMotion.matches)this.finish();
    else this.#timer=setTimeout(()=>{if(!this.open)this.finish();},400);
  }
  cancelInputFocus(){
    if(this.#focusFrame!==null){this.cancelFrame(this.#focusFrame);this.#focusFrame=null;}
    this.#focusOrigin=null;
  }
  finish(){
    this.cancelInputFocus();
    if(this.#timer!==null){clearTimeout(this.#timer);this.#timer=null;}
    if(this.#loan){this.#loan.release();this.#loan=null;}
    this.content.replaceChildren();delete this.panel.dataset.entityId;delete this.panel.dataset.mode;
    if(this.panel.dataset.document==='true'){
      if(this.stage&&this.#focused)this.stage.inert=false;
      if(this.navigation&&this.#focused)this.navigation.inert=false;
      this.#focused=false;this.#drag=null;
      delete this.panel.dataset.document;delete this.panel.dataset.focused;delete this.panel.dataset.resizing;
      this.panel.style.removeProperty('--note-share');
      this.divider.hidden=true;this.expand.hidden=true;
      this.expand.setAttribute('aria-pressed','false');
      this.expand.setAttribute('aria-label','Expand note workspace');this.expand.title='Expand note workspace';
    }
  }
}
