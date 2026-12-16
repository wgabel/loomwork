/** Shared CSS-pixel silhouettes for settled atlas views and layer morphs.
 * Identity colors remain independent of status. Radius is supplied by the
 * existing projection; this painter never changes geometry or selection. */
function circle(c,x,y,r){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function diamond(c,x,y,r){
  c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();c.fill();
}
function page(c,x,y,r,ink){
  const left=x-r*.76,right=x+r*.76,top=y-r,fold=x+r*.22,foldY=y-r*.46;
  c.beginPath();c.moveTo(left,top);c.lineTo(fold,top);c.lineTo(right,foldY);c.lineTo(right,y+r);c.lineTo(left,y+r);c.closePath();c.fill();
  if(r>=2){
    c.strokeStyle=ink;c.lineWidth=Math.min(1.3,r*.25);
    c.beginPath();c.moveTo(fold,top);c.lineTo(fold,foldY);c.lineTo(right,foldY);c.stroke();
  }
}
export function paintNodeGlyph(c,node,x,y,r,theme){
  const kind=node.kind,status=node.record?.status;
  c.fillStyle=node.color??theme.muted;
  c.lineWidth=1;
  if(kind==='project')diamond(c,x,y,r);
  else if(kind==='ticket'){
    if(status==='todo'){
      c.strokeStyle=c.fillStyle;c.lineWidth=Math.min(1.5,r*.3);
      c.strokeRect(x-r,y-r,2*r,2*r);circle(c,x,y,r*.25);
    }else{
      c.fillRect(x-r,y-r,2*r,2*r);
      if(r>=5){
        c.strokeStyle=theme.background;c.lineWidth=Math.min(2,r*.3);c.beginPath();
        if(status==='done'){c.moveTo(x-r*.5,y);c.lineTo(x-r*.1,y+r*.4);c.lineTo(x+r*.55,y-r*.45);}
        else{c.moveTo(x-r*.5,y);c.lineTo(x+r*.5,y);}
        c.stroke();
      }
    }
    if(node.blocked&&status!=='done'&&r>=5){
      c.strokeStyle='#f3c879';c.lineWidth=1;c.strokeRect(x-r-3,y-r-3,2*r+6,2*r+6);
    }
  }else if(kind==='note'||kind==='meeting'||kind==='decision'){
    c.fillStyle=kind==='meeting'?'#8eafff':'#f3c879';
    page(c,x,y,r,theme.background);
    if(kind==='decision'&&r>=5){c.fillStyle=theme.background;diamond(c,x,y+r*.37,r*.2);}
  }else circle(c,x,y,r);
  c.lineWidth=1;
}
