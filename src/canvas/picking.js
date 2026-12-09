import {hitCircular} from './spatial.js';

/** Hit-test the geometry actually being displayed, including morph frames.
 * Only nodes still present in the destination scene are actionable.
 */
export function pickScene(scene,index,camera,point,{target=null,touch=false,eligible=()=>true,mouseTolerance=5,touchTolerance=12,minOpacity=.5,radiusOf}={}){
  if(!scene||!index)return null;
  const p=camera.screenToWorld(point.x,point.y),table=scene.table??0;
  const canPick=n=>(!target||target.byId.has(n.id))&&(minOpacity===null||(n.opacity??1)>=minOpacity)&&eligible(n);
  if(table>=.95&&p.x>=0&&p.x<=570){
    let best=null,dy=Infinity;
    for(const n of index.query({minX:0,maxX:570,minY:p.y-18,maxY:p.y+18},0)){
      const d=Math.abs(n.y-p.y);if(canPick(n)&&d<=18&&d<dy){best=n;dy=d;}
    }
    return best;
  }
  const tolerance=(touch?touchTolerance:mouseTolerance)/camera.scale;
  return hitCircular(index,p.x,p.y,tolerance,canPick,radiusOf);
}
