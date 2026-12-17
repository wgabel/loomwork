/** Pointer gestures use CSS pixels, independent of DPR and graph representation.
 * A pinch never becomes a click. Optional node drag is armed on mouse down or touch hold.
 */
export function bindCanvas(canvas,{camera,invalidate,pick,focus,doubleTap=false,deselect=()=>{},beginManipulation=()=>{},enabled=()=>true,dragCandidate=()=>null,beginNodeDrag=()=>null,contextMenu=null}) {
  const pointers=new Map();
  // Keep the first identity across the selection tween. A new pointer
  // consumes the pending tap even if it later cancels, pans or pinches.
  let pendingTap=null;
  let dragged=false,wasPinch=false,candidate=null,nodeDrag=null,hold=null,pendingMouse=null,firstPick=null,doubleReady=false,backgroundOpened=false,dragArmed=false;
  const position=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.clientWidth/Math.max(1,r.width),y:(e.clientY-r.top)*canvas.clientHeight/Math.max(1,r.height)};};
  const pair=()=>{
    const [a,b]=pointers.values();
    return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  };
  const clearHold=()=>{if(hold!==null)clearTimeout(hold);hold=null;};
  const cancelNodeDrag=()=>{
    pendingTap=null;clearHold();candidate=null;dragArmed=false;
    if(nodeDrag){nodeDrag.cancel();nodeDrag=null;canvas.classList.remove('moving-node');invalidate();}
  };
  const startNodeDrag=()=>{
    if(!candidate)return false;
    beginManipulation();nodeDrag=beginNodeDrag(candidate);candidate=null;
    if(nodeDrag){dragged=true;canvas.classList.add('moving-node');return true;}
    return false;
  };
  const down=e=>{
    const previous=pendingTap;pendingTap=null;
    if(!enabled()||e.button!==0||pointers.has(e.pointerId)||pointers.size>=2)return;
    const p=position(e);
    if(!pointers.size){
      dragged=false;wasPinch=false;pendingMouse=null;doubleReady=false;backgroundOpened=false;dragArmed=false;
      if(e.pointerType!=='mouse')firstPick=null;
      candidate=dragCandidate(p,{touch:e.pointerType==='touch',single:e.shiftKey});
      if(e.pointerType==='touch'){
        if(candidate)hold=setTimeout(()=>{hold=null;if(pointers.size===1&&!dragged&&enabled())dragArmed=true;},380);
        else if(contextMenu?.eligible(p,{touch:true}))hold=setTimeout(()=>{
          hold=null;
          if(pointers.size===1&&!dragged&&enabled()&&contextMenu.eligible(p,{touch:true})&&contextMenu.open(p,{touch:true})){
            backgroundOpened=true;dragged=true;canvas.classList.remove('dragging');
          }
        },500);
      }
    }
    const touch=e.pointerType==='touch';
    const repeat=touch&&previous&&e.timeStamp-previous.time<=350&&Math.hypot(p.x-previous.x,p.y-previous.y)<=24;
    pointers.set(e.pointerId,{...p,startX:p.x,startY:p.y,touch,started:e.timeStamp,repeatId:repeat?previous.id:null});
    canvas.setPointerCapture(e.pointerId);
    if(pointers.size===2){if(backgroundOpened)contextMenu?.dismiss?.();backgroundOpened=false;cancelNodeDrag();wasPinch=true;dragged=true;beginManipulation();}
    canvas.classList.add('dragging');
  };
  const move=e=>{
    const tracked=pointers.get(e.pointerId);if(!enabled()||!tracked)return;
    const p=position(e);
    if(pointers.size===2){
      const before=pair();Object.assign(tracked,p);const after=pair();
      camera.gesture(before.center,after.center,after.distance/before.distance);invalidate();return;
    }
    if(backgroundOpened)return;
    if(!dragged&&Math.hypot(p.x-tracked.startX,p.y-tracked.startY)<4)return;
    if(!dragged){
      clearHold();if(tracked.touch&&!dragArmed)candidate=null;
      if(!startNodeDrag()){beginManipulation();dragged=true;}
    }
    if(nodeDrag)nodeDrag.move((p.x-tracked.startX)/camera.scale,(p.y-tracked.startY)/camera.scale);
    else camera.pan(p.x-tracked.x,p.y-tracked.y);
    Object.assign(tracked,p);invalidate();
  };
  const up=e=>{
    const tracked=pointers.get(e.pointerId);if(!tracked)return;
    const heldNode=dragArmed&&candidate&&!dragged&&!wasPinch;
    pointers.delete(e.pointerId);
    if(pointers.size)return;
    clearHold();candidate=null;backgroundOpened=false;dragArmed=false;
    canvas.classList.remove('dragging','moving-node');
    if(nodeDrag){const session=nodeDrag;nodeDrag=null;if(e.type==='pointerup')session.finish();else session.cancel();invalidate();return;}
    if(heldNode&&e.type==='pointerup'){
      const point=position(e),options={touch:true};
      if(contextMenu?.eligible(point,options)&&contextMenu.open(point,options))return;
    }
    if(enabled()&&!dragged&&!wasPinch&&e.type==='pointerup'){
      if(e.pointerType==='mouse')pendingMouse=position(e);
      else {
        const point=position(e);
        const tap=doubleTap&&tracked.touch&&!heldNode&&e.timeStamp-tracked.started<350;
        if(tap&&tracked.repeatId!==null){focus(tracked.repeatId);return;}
        const id=pick(point,{touch:tracked.touch});
        if(tap&&id!=null)pendingTap={...point,id,time:e.timeStamp};
      }
    }
  };
  const wheel=e=>{
    if(!enabled())return;
    e.preventDefault();cancelNodeDrag();beginManipulation();
    const p=position(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    camera.zoomAt(p.x,p.y,Math.exp(Math.max(-2,Math.min(2,-delta*0.0015))));invalidate();
  };
  // A native mouse click count identifies the first click before its camera
  // tween moves the node. Never re-pick screen coordinates on the second click.
  const click=e=>{
    const point=pendingMouse;pendingMouse=null;
    doubleReady=false;
    if(!enabled()||!point){firstPick=null;return;}
    if(e.detail<=1)firstPick=pick(point,{touch:false})??null;
    else if(e.detail===2)doubleReady=firstPick!==null;
  };
  const dbl=()=>{
    if(enabled()&&!dragged&&doubleReady)focus(firstPick);
    firstPick=null;doubleReady=false;
  };
  const keys=e=>{
    if(!e.defaultPrevented&&(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey)&&contextMenu?.keyboard?.()){
      e.preventDefault();return;
    }
    if(!enabled()||e.defaultPrevented)return;
    if(e.key==='Escape'){
      if(nodeDrag||candidate)cancelNodeDrag();
      else if(!pointers.size)deselect();
      e.preventDefault();return;
    }
    const moves={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]};
    if(Object.hasOwn(moves,e.key)){cancelNodeDrag();beginManipulation();camera.pan(...moves[e.key]);}
    else if(['+','=','-'].includes(e.key)){cancelNodeDrag();beginManipulation();camera.zoomAt(canvas.clientWidth/2,canvas.clientHeight/2,e.key==='-'?0.8:1.25);}
    else return;
    e.preventDefault();invalidate();
  };
  const listeners=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['wheel',wheel,{passive:false}],['click',click],['dblclick',dbl],['keydown',keys]];
  for(const [type,fn,options] of listeners)canvas.addEventListener(type,fn,options);
  const dispose=()=>{cancelNodeDrag();for(const [type,fn,options] of listeners)canvas.removeEventListener(type,fn,options);pointers.clear();canvas.classList.remove('dragging');};
  dispose.cancelDrag=cancelNodeDrag;return dispose;
}
