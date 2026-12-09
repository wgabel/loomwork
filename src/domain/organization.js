import {WorkPortfolio} from './work.js';
import {validateEntityColor} from './entity-color.js';

/** Legacy kinds are accepted for persisted/API compatibility, never used to
 * decide containment, capabilities or presentation. New entities use node. */
const acceptedKinds=new Set(['node','company','department','team','person']);
export const externalTypes=Object.freeze(['vendor','contractor','partner']);

/** Validated normalized forest. Structural root role is not a semantic type.
 * One primary root retains the existing workspace navigation contract.
 */
export class Organization {
  #nodes=new Map();#children=new Map();#rootId;#rootIds=[];#relationships=[];#work;
  #depths=new Map();#roots=new Map();
  constructor(records,relationships=[],work={}){
    for(const record of records){
      const kind=record.kind??'node';
      if(typeof record.id!=='string'||!record.id.trim()||typeof record.name!=='string'||!record.name.trim()||
         !acceptedKinds.has(kind)||this.#nodes.has(record.id))throw new Error('Invalid or duplicate node: '+record.id);
      if(record.parentId!==null&&typeof record.parentId!=='string')throw new Error('Invalid parent for '+record.id);
      const color=validateEntityColor(record.color),normalized={...record,kind};
      if(color===undefined)delete normalized.color;else normalized.color=color;
      if(record.parentId===null){
        const type=record.organizationType??(kind==='company'&&record.rootRole!=='secondary'?'internal':undefined);
        if(type!==undefined&&type!=='internal'&&!externalTypes.includes(type))throw new Error('Invalid organization type');
        if(record.rootRole!==undefined&&record.rootRole!=='secondary')throw new Error('Invalid root role');
        if(record.rootRole==='secondary'&&type==='internal')throw new Error('Secondary root cannot be primary');
        if(type!==undefined)normalized.organizationType=type;
      }else if(record.organizationType!==undefined||record.rootRole!==undefined){
        throw new Error('Root metadata belongs to root nodes');
      }
      this.#nodes.set(record.id,Object.freeze(normalized));this.#children.set(record.id,[]);
    }
    for(const node of this.#nodes.values()){
      if(node.parentId===null){
        if(node.rootRole==='secondary'||externalTypes.includes(node.organizationType))this.#rootIds.push(node.id);
        else{if(this.#rootId!==undefined)throw new Error('Exactly one primary root required');this.#rootId=node.id;}
      }else{
        if(!this.#nodes.has(node.parentId))throw new Error('Invalid parent for '+node.id);
        this.#children.get(node.parentId).push(node.id);
      }
    }
    if(this.#rootId===undefined)throw new Error('Missing primary root');
    this.#rootIds=Object.freeze([this.#rootId,...this.#rootIds]);
    // Linear traversal proves every parent chain reaches a root. Cache depth
    // and root membership so arbitrary nesting never requires repeated walks.
    const queue=[...this.#rootIds];
    for(const root of queue){this.#depths.set(root,0);this.#roots.set(root,root);}
    for(let i=0;i<queue.length;i++){
      const id=queue[i];
      for(const child of this.#children.get(id)){
        this.#depths.set(child,this.#depths.get(id)+1);this.#roots.set(child,this.#roots.get(id));queue.push(child);
      }
    }
    if(queue.length!==this.#nodes.size)throw new Error('Hierarchy cycle: parent chain does not reach a root');
    for(const children of this.#children.values())Object.freeze(children);
    const ids=new Set(),pairs=new Set();
    for(const link of relationships){
      const external=this.get(link.externalId),internal=this.get(link.internalId),pair=JSON.stringify([link.externalId,link.internalId]);
      if(typeof link.id!=='string'||!link.id.trim()||ids.has(link.id)||this.get(link.id)||pairs.has(pair)||
        !external||external.parentId!==null||!externalTypes.includes(external.organizationType)||!internal||
        this.companyOf(internal.id)!==this.#rootId)throw new Error('Invalid or duplicate collaboration link');
      ids.add(link.id);pairs.add(pair);
      this.#relationships.push(Object.freeze({id:link.id,externalId:link.externalId,internalId:link.internalId}));
    }
    Object.freeze(this.#relationships);this.#work=new WorkPortfolio(this,work);
  }
  get rootId(){return this.#rootId;}
  get rootIds(){return this.#rootIds;}
  get relationships(){return this.#relationships;}
  get work(){return this.#work;}
  /** Compatibility name: returns the structural root, not a company type. */
  companyOf(id){return this.#roots.get(id);}
  depthOf(id){return this.#depths.get(id);}
  get size(){return this.#nodes.size;}
  get(id){return this.#nodes.get(id);}
  childrenOf(id){return this.#children.get(id)??[];}
  *values(){yield* this.#nodes.values();}
  pathTo(id){
    const path=[];
    for(let node=this.get(id);node;node=node.parentId===null?undefined:this.get(node.parentId))path.push(node);
    return path.reverse();
  }
  /** All movable nodes use the same parent eligibility. Root boundaries remain
   * intact; moving into one's own subtree would introduce a cycle. */
  canMoveTo(id,parentId){
    const node=this.get(id),parent=this.get(parentId);
    return Boolean(node&&node.parentId!==null&&parent&&this.companyOf(id)===this.companyOf(parentId)&&
      !this.pathTo(parentId).some(n=>n.id===id));
  }
}
