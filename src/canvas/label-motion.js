/** Frame-local presentation memory. No timers, scene mutation or DOM.
 * Retain only entities observed in the previous frame, and only actual visible
 * rows for reveal/placement continuity. The owner supplies a monotonic clock.
 */
export const DETAIL_REVEAL_MS=120;
const exitRatio=.875;

export function semanticLevel(radius,identityThreshold,previous=0){
  const meets=(threshold,level,exit=threshold*exitRatio)=>radius>=(previous>=level?exit:threshold);
  if(!meets(identityThreshold,1))return 0;
  if(!meets(16,2))return 1;
  return meets(28,3,25)?3:2;
}

export class LabelMotion {
  #levels=new Map();#placements=new Map();#rows=new Map();
  #nextLevels=new Map();#nextPlacements=new Map();#nextRows=new Map();
  #now=0;#reduced=false;#active=false;
  get active(){return this.#active;}
  reset(){
    for(const map of [this.#levels,this.#placements,this.#rows,this.#nextLevels,this.#nextPlacements,this.#nextRows])map.clear();
    this.#active=false;
  }
  beginFrame(now,{reducedMotion=false}={}){
    this.#now=now;this.#reduced=reducedMotion;this.#active=false;
    this.#nextLevels.clear();this.#nextPlacements.clear();this.#nextRows.clear();
  }
  eligibility(id,radius,identityThreshold){
    const level=semanticLevel(radius,identityThreshold,this.#levels.get(id)??0);
    if(level)this.#nextLevels.set(id,level);
    return level;
  }
  previousPlacement(id){return this.#placements.get(id);}
  present(label,lines){
    if(!lines.length)return [];
    const id=label.node.id;
    this.#nextPlacements.set(id,label.placement);
    const previous=this.#rows.get(id)??[],next=[];
    const result=lines.map((line,i)=>{
      if(line.kind==='identity')return {...line,alpha:1};
      const prior=previous[i];
      const start=this.#reduced?this.#now-DETAIL_REVEAL_MS:prior?.text===line.text?prior.start:this.#now;
      next[i]={text:line.text,start};
      const progress=Math.max(0,Math.min(1,(this.#now-start)/DETAIL_REVEAL_MS));
      if(progress<1)this.#active=true;
      return {...line,alpha:.6+.4*progress};
    });
    if(next.length)this.#nextRows.set(id,next);
    return result;
  }
  endFrame(){
    [this.#levels,this.#nextLevels]=[this.#nextLevels,this.#levels];
    [this.#placements,this.#nextPlacements]=[this.#nextPlacements,this.#placements];
    [this.#rows,this.#nextRows]=[this.#nextRows,this.#rows];
    // Free rows no longer visible (including offscreen, collapsed or occluded).
    this.#nextLevels.clear();this.#nextPlacements.clear();this.#nextRows.clear();
  }
}
