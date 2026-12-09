import {colorProperty} from './entity-color.js';
/**
 * @typedef {'todo'|'in-progress'|'done'} WorkStatus
 * @typedef {Readonly<{id:string,title:string,ownerId:string,participantIds?:ReadonlyArray<string>,color?:string}>} ProjectRecord
 * @typedef {Readonly<{id:string,title:string,projectId:string,assigneeId:string,status:WorkStatus,dependsOn:ReadonlyArray<string>,color?:string}>} WorkRecord
 * @typedef {{projects:ProjectRecord[],items:WorkRecord[]}} WorkSnapshot
 */
export const workStatuses=Object.freeze(['todo','in-progress','done']);
const validId=id=>typeof id==='string'&&Boolean(id.trim());
const validTitle=title=>typeof title==='string'&&Boolean(title.trim())&&title.length<=200;
export const canOwnProject=node=>Boolean(node);
export const canReceiveWork=node=>Boolean(node);

/** Validated immutable work records. Ownership, assignment and dependency are not containment. */
export class WorkPortfolio {
  #projects=new Map();#items=new Map();#byProject=new Map();#byAssignee=new Map();#byOwner=new Map();#openCounts=new Map();
  constructor(org,data={}){
    const used=new Set(org.relationships.map(l=>l.id));
    const unique=id=>validId(id)&&!org.get(id)&&!used.has(id);
    const add=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value);};
    for(const p of data.projects??[]){
      if(!unique(p.id)||!validTitle(p.title)||!canOwnProject(org.get(p.ownerId)))throw new Error('Invalid or duplicate project');
      const participants=p.participantIds===undefined?[]:p.participantIds;
      if(!Array.isArray(participants)||new Set(participants).size!==participants.length||participants.some(id=>!org.get(id)))throw new Error('Invalid or duplicate project participant');
      used.add(p.id);
      const project=Object.freeze({id:p.id,title:p.title,ownerId:p.ownerId,...(participants.length?{participantIds:Object.freeze([...participants])}:{}),...colorProperty(p.color)});
      this.#projects.set(p.id,project);add(this.#byOwner,p.ownerId,project);
    }
    for(const item of data.items??[]){
      if(!unique(item.id)||!validTitle(item.title)||!this.#projects.has(item.projectId)||
        !canReceiveWork(org.get(item.assigneeId))||!workStatuses.includes(item.status)||!Array.isArray(item.dependsOn??[]))throw new Error('Invalid or duplicate work item');
      used.add(item.id);
      const record=Object.freeze({id:item.id,title:item.title,projectId:item.projectId,assigneeId:item.assigneeId,status:item.status,dependsOn:Object.freeze([...(item.dependsOn??[])]),...colorProperty(item.color)});
      this.#items.set(record.id,record);add(this.#byProject,record.projectId,record);add(this.#byAssignee,record.assigneeId,record);
      if(record.status!=='done')for(const node of org.pathTo(record.assigneeId))this.#openCounts.set(node.id,(this.#openCounts.get(node.id)??0)+1);
    }
    // Kahn's algorithm validates dependency references and cycles in O(items + dependencies).
    const remaining=new Map(),dependents=new Map(),ready=[];
    for(const item of this.#items.values()){
      if(new Set(item.dependsOn).size!==item.dependsOn.length)throw new Error('Duplicate dependency');
      for(const id of item.dependsOn){
        if(id===item.id||!this.#items.has(id))throw new Error('Invalid dependency');
        add(dependents,id,item.id);
      }
      remaining.set(item.id,item.dependsOn.length);
      if(!item.dependsOn.length)ready.push(item.id);
    }
    for(let i=0;i<ready.length;i++)for(const id of dependents.get(ready[i])??[]){
      const count=remaining.get(id)-1;remaining.set(id,count);if(!count)ready.push(id);
    }
    if(ready.length!==this.#items.size)throw new Error('Dependency cycle');
    for(const map of [this.#byOwner,this.#byProject,this.#byAssignee])for(const records of map.values())Object.freeze(records);
  }
  get projects(){return [...this.#projects.values()];}
  get items(){return [...this.#items.values()];}
  project(id){return this.#projects.get(id);}
  item(id){return this.#items.get(id);}
  ownedBy(id){return this.#byOwner.get(id)??[];}
  assignedTo(id){return this.#byAssignee.get(id)??[];}
  inProject(id){return this.#byProject.get(id)??[];}
  openCount(id){return this.#openCounts.get(id)??0;}
  isBlocked(id){return Boolean(this.item(id)?.dependsOn.some(dep=>this.item(dep).status!=='done'));}
  /** @returns {WorkSnapshot} */
  snapshot(){return {projects:this.projects,items:this.items};}
}
