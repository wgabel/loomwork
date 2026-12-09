/** Screen-space pushpin geometry, shared by drawing, labels and toolbar
 * exclusions. Only an explicit manual placement may display a marker. */
export function pinMarkerBounds(node,point,radius,table=0){
  if(node.pinned!==true||table>=.5||radius<5)return null;
  const x=point.x+radius+2,y=point.y-radius-8;
  return {left:x,top:y,right:x+10,bottom:y+13};
}
export function drawPinMarker(ctx,box,color){
  const x=box.left+5,y=box.top+2;
  ctx.strokeStyle=color;ctx.lineWidth=1;
  ctx.beginPath();
  // Symmetric cap, narrow neck, flared base and separate needle.
  ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);
  ctx.lineTo(x+2,y+2);ctx.lineTo(x+2,y+4);
  ctx.lineTo(x+4,y+6);ctx.lineTo(x-4,y+6);
  ctx.lineTo(x-2,y+4);ctx.lineTo(x-2,y+2);ctx.closePath();
  ctx.moveTo(x,y+6);ctx.lineTo(x,y+10);ctx.stroke();
}
