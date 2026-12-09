import {WorkPortfolio} from './work.js';
import {validateEntityColor} from './entity-color.js';


/**
 * @typedef {Readonly<{id:string,name:string,parentId:string|null,color?:string}>} StructureRecord
 * @typedef {Readonly<{id:string,externalId:string,internalId:string}>} CollaborationLink
 */

/** Validated normalized forest. The first root is the default navigation landmark; every node has the same schema.
 */
export class Organization {
  #nodes=new Map();#children=new Map();#rootId;#rootIds=[];#relationships=[];#work;
  #depths=new Map();#roots=new Map();
  constructor(records,relationships=[],work={}){
    for(const record of records){
      if(typeof record.id!=='string'||!record.id.trim()||typeof record.name!=='string'||!record.name.trim()||
         this.#nodes.has(record.id))throw new Error('Invalid or duplicate node: '+record.id);
      if(record.parentId!==null&&typeof record.parentId!=='string')throw new Error('Invalid parent for '+record.id);
      if(Object.keys(record).some(key=>!['id','name','parentId','color'].includes(key)))throw new Error('Unknown node property');
      const color=validateEntityColor(record.color);
      const normalized={id:record.id,name:record.name,parentId:record.parentId,...(color===undefined?{}:{color})};
      this.#nodes.set(record.id,Object.freeze(normalized));this.#children.set(record.id,[]);
    }
    for(const node of this.#nodes.values()){
      if(node.parentId===null){
        this.#rootIds.push(node.id);
      }else{
        if(!this.#nodes.has(node.parentId))throw new Error('Invalid parent for '+node.id);
        this.#children.get(node.parentId).push(node.id);
      }
    }
    if(!this.#rootIds.length)throw new Error('Missing root');
    this.#rootId=this.#rootIds[0];this.#rootIds=Object.freeze(this.#rootIds);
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
        !external||external.parentId!==null||external.id===this.#rootId||!internal||
        this.rootOf(internal.id)!==this.#rootId)throw new Error('Invalid or duplicate collaboration link');
      ids.add(link.id);pairs.add(pair);
      this.#relationships.push(Object.freeze({id:link.id,externalId:link.externalId,internalId:link.internalId}));
    }
    Object.freeze(this.#relationships);this.#work=new WorkPortfolio(this,work);
  }
  get rootId(){return this.#rootId;}
  get rootIds(){return this.#rootIds;}
  get relationships(){return this.#relationships;}
  get work(){return this.#work;}
  rootOf(id){return this.#roots.get(id);}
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
    return Boolean(node&&node.parentId!==null&&parent&&this.rootOf(id)===this.rootOf(parentId)&&
      !this.pathTo(parentId).some(n=>n.id===id));
  }
}
