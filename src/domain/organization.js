import {WorkPortfolio} from './work.js';
import {HistoryJournal} from './history.js';
import {validateEntityColor} from './entity-color.js';


/**
 * @typedef {Readonly<{id:string,name:string,parentId:string|null,color?:string}>} StructureRecord
 * @typedef {Readonly<{id:string,externalId:string,internalId:string,kind?:"mention"}>} CollaborationLink
 */

/** Validated normalized forest. The first root is the default navigation landmark; every node has the same schema.
 */
export class Organization {
  #nodes=new Map();#children=new Map();#rootId;#rootIds=[];#relationships=[];#work;#history;
  #depths=new Map();#roots=new Map();#intervals=new Map();#linkPairs=new Set();
  constructor(records,relationships=[],work={},history=[]){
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
    // Iterative depth-first traversal validates root reachability and indexes
    // each subtree as a half-open interval in traversal order. The indexes
    // are private: input, sibling and root order remain unchanged.
    let visited=0;
    for(const root of this.#rootIds){
      this.#depths.set(root,0);this.#roots.set(root,root);
      const stack=[{id:root,exit:false}];
      while(stack.length){
        const {id,exit}=stack.pop();
        if(exit){this.#intervals.get(id).end=visited;continue;}
        this.#intervals.set(id,{start:visited++,end:0});
        stack.push({id,exit:true});
        const children=this.#children.get(id);
        for(let i=children.length-1;i>=0;i--){
          const child=children[i];
          this.#depths.set(child,this.#depths.get(id)+1);this.#roots.set(child,root);
          stack.push({id:child,exit:false});
        }
      }
    }
    if(visited!==this.#nodes.size)throw new Error('Hierarchy cycle: parent chain does not reach a root');
    for(const children of this.#children.values())Object.freeze(children);
    const ids=new Set();
    for(const link of relationships){
      const mention=link.kind==='mention';
      const valid=mention?this.get(link.externalId)&&this.get(link.internalId)&&link.externalId!==link.internalId&&
        !this.#linkPairs.has(JSON.stringify([link.externalId,link.internalId])):this.canLinkTo(link.externalId,link.internalId);
      if(typeof link.id!=='string'||!link.id.trim()||ids.has(link.id)||this.get(link.id)||
        !valid)throw new Error(mention?'Invalid or duplicate mention':'Invalid or duplicate collaboration link');
      ids.add(link.id);this.#linkPairs.add(JSON.stringify([link.externalId,link.internalId]));
      this.#relationships.push(Object.freeze({...(mention?{kind:"mention"}:{}),id:link.id,externalId:link.externalId,internalId:link.internalId}));
    }
    Object.freeze(this.#relationships);this.#work=new WorkPortfolio(this,work);this.#history=new HistoryJournal(this,history);
  }
  get rootId(){return this.#rootId;}
  get rootIds(){return this.#rootIds;}
  get relationships(){return this.#relationships;}
  get work(){return this.#work;}
  get history(){return this.#history;}
  contains(ancestorId,id){const a=this.#intervals.get(ancestorId),b=this.#intervals.get(id);return Boolean(a&&b&&b.start>=a.start&&b.start<a.end);}
  rootOf(id){return this.#roots.get(id);}
  depthOf(id){return this.#depths.get(id);}
  get size(){return this.#nodes.size;}
  get(id){return this.#nodes.get(id);}
  /** Number of descendants, excluding the entity itself; constant-time indexed query. */
  descendantCount(id){const interval=this.#intervals.get(id);return interval?interval.end-interval.start-1:0;}
  childrenOf(id){return this.#children.get(id)??[];}
  *values(){yield* this.#nodes.values();}
  pathTo(id){
    const path=[];
    for(let node=this.get(id);node;node=node.parentId===null?undefined:this.get(node.parentId))path.push(node);
    return path.reverse();
  }
  /** Collaboration connects another root to an unlinked primary-root node. */
  canLinkTo(externalId,internalId){
    const external=this.get(externalId),internal=this.get(internalId);
    return Boolean(external&&external.parentId===null&&externalId!==this.#rootId&&internal&&
      this.rootOf(internalId)===this.#rootId&&!this.#linkPairs.has(JSON.stringify([externalId,internalId])));
  }
  /** All movable nodes use the same parent eligibility. Root boundaries remain
   * intact; moving into one's own subtree would introduce a cycle. */
  canMoveTo(id,parentId){
    const node=this.get(id),parent=this.get(parentId);
    if(!node||node.parentId===null||!parent||this.rootOf(id)!==this.rootOf(parentId))return false;
    const source=this.#intervals.get(id),candidate=this.#intervals.get(parentId);
    return candidate.start<source.start||candidate.start>=source.end;
  }
}
