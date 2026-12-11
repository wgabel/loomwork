const LIMIT=1e8;
const point=value=>value&&Number.isFinite(value.x)&&Number.isFinite(value.y)&&Math.abs(value.x)<=LIMIT&&Math.abs(value.y)<=LIMIT?Object.freeze({x:value.x,y:value.y}):null;
function normalize(record){
  if(!record||typeof record.id!=='string'||!record.id||!(record.parentId===null||typeof record.parentId==='string'))return null;
  const anchor=point(record.anchor),self=point(record.self),world=point(record.world);
  if(!anchor&&!self&&!world)return null;
  return Object.freeze({id:record.id,parentId:record.parentId,...(anchor?{anchor}:{}),...(self?{self}:{}),...(world?{world}:{}),...(world&&record.detached===true?{detached:true}:{})});
}
/** View-local preferences, deliberately independent of domain commands and revisions.
 * Anchor is relative to the parent's branch anchor, or absolute for an organization root.
 * Self is a node-only offset; it never propagates to descendants.
 * Island-mode manual pins additionally retain their exact world marker
 * position and whether a leaf was detached from its home island.
 */
export class LayoutPreferences {
  #pins=new Map();
  constructor(records=[]){if(Array.isArray(records))for(const record of records){const p=normalize(record);if(p)this.#pins.set(p.id,p);}}
  get size(){return this.#pins.size;}
  get(id,parentId){const pin=this.#pins.get(id);return pin?.parentId===parentId?pin:undefined;}
  set(record){const pin=normalize(record);if(!pin)throw new Error('Invalid layout placement');this.#pins.set(pin.id,pin);}
  remove(id){return this.#pins.delete(id);}
  clear(){this.#pins.clear();}
  resetBranch(org,id){
    const stack=[id];while(stack.length){const next=stack.pop();this.remove(next);for(const child of org.childrenOf(next))stack.push(child);}
  }
  prune(org){for(const [id,p] of this.#pins)if(!org.get(id)||org.get(id).parentId!==p.parentId)this.#pins.delete(id);}
  snapshot(){return [...this.#pins.values()];}
}
