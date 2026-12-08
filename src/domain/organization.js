/** @typedef {'company'|'department'|'team'|'person'} NodeKind */
/** @typedef {{id:string, kind:NodeKind, name:string, parentId:string|null}} OrgNode */

const allowedParent = Object.freeze({company: null, department: 'company', team: 'department', person: 'team'});

/** Containment metadata for command discovery and validation. */
export function parentKind(kind){return allowedParent[kind];}
export function childKinds(kind){return Object.keys(allowedParent).filter(child=>allowedParent[child]===kind);}

/** Validated normalized read model. IDs are opaque and unique; input order defines sibling order. */
export class Organization {
  #nodes = new Map();
  #children = new Map();
  #rootId;
  /** @param {readonly OrgNode[]} records */
  constructor(records) {
    for (const record of records) {
      if (typeof record.id !== 'string' || !record.id.trim() || typeof record.name !== 'string' || !record.name.trim() ||
          !Object.hasOwn(allowedParent, record.kind) || this.#nodes.has(record.id)) {
        throw new Error('Invalid or duplicate organization node: ' + record.id);
      }
      this.#nodes.set(record.id, Object.freeze({...record}));
      this.#children.set(record.id, []);
    }
    for (const node of this.#nodes.values()) {
      if (node.kind === 'company') {
        if (node.parentId !== null || this.#rootId !== undefined) throw new Error('Exactly one root company required');
        this.#rootId = node.id;
      } else {
        const parent = this.#nodes.get(node.parentId);
        if (!parent || parent.kind !== allowedParent[node.kind]) throw new Error('Invalid parent for ' + node.id);
        this.#children.get(parent.id).push(node.id);
      }
    }
    if (this.#rootId === undefined) throw new Error('Missing company');
    for (const children of this.#children.values()) Object.freeze(children);
  }
  get rootId() { return this.#rootId; }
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
