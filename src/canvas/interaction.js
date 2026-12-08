/** Browser adapter. Camera mutation and semantic selection are callbacks. */
export function bindCanvas(canvas,{camera,invalidate,pick,focus}) {
  let drag=null;
  const position=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
  const down=e=>{
    if (e.button!==0||drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    canvas.classList.add('dragging');
  };
  const move=e=>{
    if (!drag||drag.id!==e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<4) return;
    drag.moved=true;
    camera.pan(e.clientX-drag.x,e.clientY-drag.y);
    drag.x=e.clientX;drag.y=e.clientY;invalidate();
  };
  const up=e=>{
    if (!drag||drag.id!==e.pointerId) return;
    const wasClick=!drag.moved && e.type==='pointerup';
    drag=null;canvas.classList.remove('dragging');
    if (wasClick) pick(position(e));
  };
  const wheel=e=>{
    e.preventDefault();
    const p=position(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    camera.zoomAt(p.x,p.y,Math.exp(Math.max(-2,Math.min(2,-delta*0.0015))));
    invalidate();
  };
  const dbl=e=>focus(position(e));
  const keys=e=>{
    const moves={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]};
    if (Object.hasOwn(moves,e.key)) camera.pan(...moves[e.key]);
    else if (e.key==='+'||e.key==='='||e.key==='-') camera.zoomAt(canvas.clientWidth/2,canvas.clientHeight/2,e.key==='-'?0.8:1.25);
    else return;
    e.preventDefault();invalidate();
  };
  const listeners=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['wheel',wheel,{passive:false}],['dblclick',dbl],['keydown',keys]];
  for (const [type,fn,options] of listeners) canvas.addEventListener(type,fn,options);
  return ()=>{for (const [type,fn,options] of listeners) canvas.removeEventListener(type,fn,options);};
}
