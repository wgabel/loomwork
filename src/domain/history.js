import {normalizeNoteDocument,noteText} from './note-document.js';

/**
 * @typedef {{type:'node'|'project'|'ticket',id:string}} HistoryReference
 * @typedef {{id:string,title:string,timestamp:string,content:string,document?:import('./note-document.js').NoteDocument,kind:'note'|'meeting'|'decision',references:ReadonlyArray<HistoryReference>}} HistoryRecord
 */
export const historyKinds=Object.freeze(['note','meeting','decision']);

/** Immutable chronological records, independent of containment. References
 * are validated against the same aggregate as project ownership. */
export class HistoryJournal {
  #entries=new Map();
  constructor(org,entries=[]){
    if(!Array.isArray(entries))throw new Error('Invalid history collection');
    const links=new Set(org.relationships.map(l=>l.id));
    for(const entry of entries){
      if(!entry||typeof entry.id!=='string'||!entry.id.trim()||this.#entries.has(entry.id)||org.get(entry.id)||org.work.project(entry.id)||org.work.item(entry.id)||links.has(entry.id))throw new Error('Invalid or duplicate history ID');
      if(typeof entry.title!=='string'||!entry.title.trim()||entry.title.length>200||!historyKinds.includes(entry.kind))throw new Error('Invalid history entry');
      const document=entry.document===undefined?undefined:normalizeNoteDocument(entry.document);
      const content=document===undefined?entry.content:noteText(document);
      if(typeof content!=='string')throw new Error('Invalid history entry content');
      if(document!==undefined&&entry.content!==undefined&&entry.content!==content)throw new Error('History content does not match note document');
      if(typeof entry.timestamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(entry.timestamp)||!Number.isFinite(Date.parse(entry.timestamp)))throw new Error('Invalid history timestamp; use UTC ISO 8601');
      const canonical=new Date(entry.timestamp).toISOString();
      if(canonical.slice(0,19)!==entry.timestamp.slice(0,19))throw new Error('Invalid history timestamp');
      if(!Array.isArray(entry.references)||!entry.references.length)throw new Error('History requires at least one node, project or task reference');
      const seen=new Set(),references=[];
      for(const ref of entry.references){
        const target=ref?.type==='node'?org.get(ref.id):ref?.type==='project'?org.work.project(ref.id):ref?.type==='ticket'?org.work.item(ref.id):null;
        if(!target)throw new Error('Invalid history reference');
        const key=JSON.stringify([ref.type,ref.id]);
        if(seen.has(key))throw new Error('Duplicate history reference');
        seen.add(key);references.push(Object.freeze({type:ref.type,id:ref.id}));
      }
      this.#entries.set(entry.id,Object.freeze({id:entry.id,title:entry.title,timestamp:entry.timestamp,content,...(document===undefined?{}:{document}),kind:entry.kind,references:Object.freeze(references)}));
    }
  }
  get(id){return this.#entries.get(id);}
  snapshot(){return [...this.#entries.values()];}
}
