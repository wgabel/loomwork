import {WorkPortfolio} from './work.js';
import {validateEntityColor} from './entity-color.js';

/** @typedef {'company'|'department'|'team'|'person'} NodeKind */
/** @typedef {{id:string, kind:NodeKind, name:string, parentId:string|null}} OrgNode */

export const externalTypes=Object.freeze(['vendor','contractor','partner']);
const allowedParent = Object.freeze({company: null, department: 'company', team: 'department', person: 'team'});

/** Containment metadata for command discovery and validation. */
export function parentKind(kind){return allowedParent[kind];}
export function childKinds(kind){return Object.keys(allowedParent).filter(child=>allowedParent[child]===kind);}

/** Validated normalized read model. IDs are opaque and unique; input order defines sibling order. */
export class Organization {
  #nodes = new Map();
  #children = new Map();
  #rootId;
  #rootIds=[];
  #relationships=[];
  #work;
  /** @param {readonly OrgNode[]} records */
  constructor(records,relationships=[],work={}) {
    for (const record of records) {
      if (typeof record.id !== 'string' || !record.id.trim() || typeof record.name !== 'string' || !record.name.trim() ||
          !Object.hasOwn(allowedParent, record.kind) || this.#nodes.has(record.id)) {
        throw new Error('Invalid or duplicate organization node: ' + record.id);
      }
      const color=validateEntityColor(record.color),normalized={...record};
      if(color===undefined)delete normalized.color;else normalized.color=color;
      if(record.kind==='company'){
        const type=record.organizationType??'internal';
        if(type!=='internal'&&!externalTypes.includes(type))throw new Error('Invalid organization type');
        this.#nodes.set(record.id,Object.freeze({...normalized,organizationType:type}));
      }else{
        if(record.organizationType!==undefined)throw new Error('Organization type belongs to company roots');
        this.#nodes.set(record.id,Object.freeze(normalized));
      }
      this.#children.set(record.id, []);
    }
    for (const node of this.#nodes.values()) {
      if (node.kind === 'company') {
        if(node.parentId!==null)throw new Error('Company must be a root');
        if(node.organizationType==='internal'){
          if(this.#rootId!==undefined)throw new Error('Exactly one primary company required');
          this.#rootId=node.id;
        }else this.#rootIds.push(node.id);
      } else {
        const parent = this.#nodes.get(node.parentId);
        if (!parent || parent.kind !== allowedParent[node.kind]) throw new Error('Invalid parent for ' + node.id);
        this.#children.get(parent.id).push(node.id);
      }
    }
    if (this.#rootId === undefined) throw new Error('Missing company');
    this.#rootIds=Object.freeze([this.#rootId,...this.#rootIds]);
    for (const children of this.#children.values()) Object.freeze(children);
    const ids=new Set(),pairs=new Set();
    for(const link of relationships){
      const external=this.get(link.externalId),internal=this.get(link.internalId),pair=JSON.stringify([link.externalId,link.internalId]);
      if(typeof link.id!=='string'||!link.id.trim()||ids.has(link.id)||this.get(link.id)||pairs.has(pair)||
        external?.kind!=='company'||external.organizationType==='internal'||!internal||internal.kind==='person'||
        this.companyOf(internal.id)!==this.#rootId)throw new Error('Invalid or duplicate collaboration link');
      ids.add(link.id);pairs.add(pair);
      this.#relationships.push(Object.freeze({id:link.id,externalId:link.externalId,internalId:link.internalId}));
    }
    Object.freeze(this.#relationships);
    this.#work=new WorkPortfolio(this,work);
  }
  get rootId() { return this.#rootId; }
  get rootIds(){return this.#rootIds;}
  get relationships(){return this.#relationships;}
  get work(){return this.#work;}
  companyOf(id){return this.pathTo(id)[0]?.id;}
  get size() { return this.#nodes.size; }
  /** @param {string} id */
  get(id) { return this.#nodes.get(id); }
  /** @param {string} id */
  childrenOf(id) { return this.#children.get(id) ?? []; }
  *values() { yield* this.#nodes.values(); }
  /** Root-to-node path; unknown nodes return an empty array. */
  pathTo(id) {
    const path = [];
    for (let node = this.get(id); node; node = node.parentId === null ? undefined : this.get(node.parentId)) path.push(node);
    return path.reverse();
  }
}
