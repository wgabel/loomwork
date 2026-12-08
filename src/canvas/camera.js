export const MIN_SCALE=0.005, MAX_SCALE=6;
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

/** CSS-pixel camera; device pixel ratio is a renderer concern. */
export class Camera {
  x=0; y=0; scale=1;
  worldToScreen(x,y) { return {x:x*this.scale+this.x,y:y*this.scale+this.y}; }
  screenToWorld(x,y) { return {x:(x-this.x)/this.scale,y:(y-this.y)/this.scale}; }
  pan(dx,dy) { this.x+=dx; this.y+=dy; }
  zoomAt(x,y,factor) {
    const world=this.screenToWorld(x,y);
    this.scale=clamp(this.scale*factor,MIN_SCALE,MAX_SCALE);
    this.x=x-world.x*this.scale; this.y=y-world.y*this.scale;
  }
  /** Preserve the world point under the previous gesture midpoint at the new midpoint. */
  gesture(previous,next,factor=1) {
    this.zoomAt(previous.x,previous.y,factor);this.pan(next.x-previous.x,next.y-previous.y);
  }
  center(x,y,width,height) { this.x=width/2-x*this.scale; this.y=height/2-y*this.scale; }
  fit(bounds,width,height,padding=70) {
    const usableWidth=Math.max(1,width-2*padding), usableHeight=Math.max(1,height-2*padding);
    this.scale=clamp(Math.min(usableWidth/Math.max(1,bounds.maxX-bounds.minX),usableHeight/Math.max(1,bounds.maxY-bounds.minY),2),MIN_SCALE,MAX_SCALE);
    this.center((bounds.minX+bounds.maxX)/2,(bounds.minY+bounds.maxY)/2,width,height);
  }
  bounds(width,height) {
    const a=this.screenToWorld(0,0),b=this.screenToWorld(width,height);
    return {minX:a.x,minY:a.y,maxX:b.x,maxY:b.y};
  }
}
