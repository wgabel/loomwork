/** Shared sibling editor pane. The existing editor session owns the borrowed form and
 * its revision/draft; this adapter only owns geometry, focus and the loan. */
export class DockedEditorPanel {
  #loan=null;#timer=null;#focusFrame=null;#focusOrigin=null;
  constructor(workspace,panel,content,{back,focusCanvas,reducedMotion,requestFrame=fn=>requestAnimationFrame(fn),cancelFrame=id=>cancelAnimationFrame(id)}){
    this.workspace=workspace;this.panel=panel;this.content=content;this.focusCanvas=focusCanvas;this.reducedMotion=reducedMotion;this.requestFrame=requestFrame;this.cancelFrame=cancelFrame;
    panel.querySelector('#editor-panel-back').addEventListener('click',back);
    this.heading=panel.querySelector('#editor-panel-title');
    panel.addEventListener('transitionend',event=>{
      if(event.target!==panel||event.propertyName!=='flex-basis')return;
      if(this.open)this.focusInput();else this.finish();
    });
    reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches&&!this.open)this.finish();});
  }
  get open(){return this.workspace.dataset.editorOpen==='true';}
  get mode(){return this.open?this.panel.dataset.mode:null;}
  get entityId(){return this.open?this.panel.dataset.entityId:null;}
  show(id,borrowed,{title='Editor',mode='edit'}={}){
    this.finish();
    this.#loan=borrowed;this.panel.dataset.entityId=id??'';this.panel.dataset.mode=mode;
    this.heading.textContent=title;this.panel.setAttribute('aria-label',title);
    this.content.replaceChildren(borrowed.content);
    this.panel.inert=false;this.workspace.dataset.editorOpen='true';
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
  }
}
