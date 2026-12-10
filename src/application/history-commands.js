import {editNoteDocument} from '../domain/note-document.js';

/** @typedef {import('../domain/history.js').HistoryReference} HistoryReference */
/** @typedef {{type:'history-add',id:string,title:string,timestamp:string,content?:string,document?:import('../domain/note-document.js').NoteDocument,attachments?:{id:string,data:string}[],kind:'note'|'meeting'|'decision',references:HistoryReference[]}|{type:'history-update',id:string,title?:string,timestamp?:string,content?:string,document?:import('../domain/note-document.js').NoteDocument,attachments?:{id:string,data:string}[],kind?:'note'|'meeting'|'decision',references?:HistoryReference[]}|{type:'history-remove',id:string}} HistoryCommand */
export const historyCommandTypes=Object.freeze(['history-add','history-update','history-remove']);
/** Apply one command to immutable records; the aggregate validates the result. */
export function applyHistoryCommand(organization,command){
  const entries=organization.history.snapshot(),index=entries.findIndex(n=>n.id===command.id);
  if(command.type==='history-add'){
    entries.push({id:command.id,title:command.title,timestamp:command.timestamp,content:command.content,...(command.document===undefined?{}:{document:command.document}),kind:command.kind??'note',references:command.references===undefined?[]:command.references});
  }else{
    if(index<0)throw new Error('Unknown history entry');
    if(command.type==='history-remove')entries.splice(index,1);
    else if(command.type==='history-update'){
      const next={...entries[index]};
      for(const key of ['title','timestamp','content','kind','references'])if(command[key]!==undefined)next[key]=command[key];
      if(command.document!==undefined){
        next.document=command.document;
        if(command.content===undefined)delete next.content;
      }else if(command.content!==undefined&&next.document!==undefined){
        next.document=editNoteDocument(entries[index],command.content);
      }
      entries[index]=next;
    }else throw new Error('Unknown history command');
  }
  return entries;
}
