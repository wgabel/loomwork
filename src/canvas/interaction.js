/** Pointer gestures use CSS pixels, independent of DPR and graph representation.
 * A pinch never becomes a click when one of its fingers is released.
 */
export function bindCanvas(canvas,{camera,invalidate,pick,focus,beginManipulation=()=>{}}) {
  const pointers=new Map();
  let dragged=false,wasPinch=false;
  const position=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.clientWidth/Math.max(1,r.width),y:(e.clientY-r.top)*canvas.clientHeight/Math.max(1,r.height)};};
  const pair=()=>{
    const [a,b]=pointers.values();
    return {center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  };
  const down=e=>{
    if(e.button!==0||pointers.has(e.pointerId)||pointers.size>=2)return;
    const p=position(e);
    if(!pointers.size){dragged=false;wasPinch=false;}
    pointers.set(e.pointerId,{...p,startX:p.x,startY:p.y});
    canvas.setPointerCapture(e.pointerId);
    if(pointers.size===2){wasPinch=true;dragged=true;beginManipulation();}
    canvas.classList.add('dragging');
  };
  const move=e=>{
    const tracked=pointers.get(e.pointerId);if(!tracked)return;
    const p=position(e);
    if(pointers.size===2){
      const before=pair();Object.assign(tracked,p);const after=pair();
      camera.gesture(before.center,after.center,after.distance/before.distance);invalidate();return;
    }
    if(!dragged&&Math.hypot(p.x-tracked.startX,p.y-tracked.startY)<4)return;
    if(!dragged){beginManipulation();dragged=true;}
    camera.pan(p.x-tracked.x,p.y-tracked.y);Object.assign(tracked,p);invalidate();
  };
  const up=e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);
    if(pointers.size)return;
    canvas.classList.remove('dragging');
    if(!dragged&&!wasPinch&&e.type==='pointerup')pick(position(e),{touch:e.pointerType==='touch'});
  };
  const wheel=e=>{
    e.preventDefault();beginManipulation();
    const p=position(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    camera.zoomAt(p.x,p.y,Math.exp(Math.max(-2,Math.min(2,-delta*0.0015))));invalidate();
  };
  const dbl=e=>focus(position(e));
  const keys=e=>{
    const moves={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]};
    if(Object.hasOwn(moves,e.key)){beginManipulation();camera.pan(...moves[e.key]);}
    else if(['+','=','-'].includes(e.key)){beginManipulation();camera.zoomAt(canvas.clientWidth/2,canvas.clientHeight/2,e.key==='-'?0.8:1.25);}
    else return;
    e.preventDefault();invalidate();
  };
  const listeners=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['wheel',wheel,{passive:false}],['dblclick',dbl],['keydown',keys]];
  for(const [type,fn,options] of listeners)canvas.addEventListener(type,fn,options);
  return ()=>{for(const [type,fn,options] of listeners)canvas.removeEventListener(type,fn,options);pointers.clear();canvas.classList.remove('dragging');};
}
