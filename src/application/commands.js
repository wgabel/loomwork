import {replaceMentions} from './mentions.js';
import {Organization} from '../domain/organization.js';
import {applyDeletion,deletionCommandTypes} from './deletion.js';
import {applyWorkCommand,workCommandTypes} from './work-commands.js';
import {applyHistoryCommand,historyCommandTypes} from './history-commands.js';

/**
 * @typedef {(
 *   {type:'add',id:string,name:string,parentId:string|null} |
 *   {type:'rename',id:string,name:string,mentionIds?:string[]} |
 *   {type:'move',id:string,parentId:string} |
 *   {type:'set-color',id:string,color:string|null} |
 *   {type:'link',id:string,externalId:string,internalId:string} |
 *   {type:'unlink',id:string}
 * )} StructureCommand
 * @typedef {StructureCommand|import('./work-commands.js').WorkCommand|import('./history-commands.js').HistoryCommand|import('./deletion.js').DeletionCommand} Command
 */

/** The application command boundary. No UI, HTTP, filesystem or Node dependencies.
 * Commands are data; adapters may supply identity, authorization and persistence.
 * @param {Organization} organization
 * The type describes valid input; runtime validation remains authoritative.
 * @param {Command} command
 * @returns {Organization}
 */
export function applyCommand(organization,command) {
  if(!command || typeof command.id!=='string' || !command.id.trim()) throw new Error('Command requires a stable entity ID');
  if(deletionCommandTypes.includes(command.type))return applyDeletion(organization,command);
  const records=Array.from(organization.values()),links=[...organization.relationships];
  const history=organization.history.snapshot();
  if(historyCommandTypes.includes(command.type))return new Organization(records,links,organization.work.snapshot(),applyHistoryCommand(organization,command));
  if(workCommandTypes.includes(command.type))return new Organization(records,links,applyWorkCommand(organization,command),history);
  const current=organization.get(command.id);
  if(command.type==='set-color'&&!current){
    const type=organization.work.project(command.id)?'project-update':organization.work.item(command.id)?'work-update':null;
    if(!type)throw new Error('Unknown entity: '+command.id);
    if(command.color===undefined)throw new Error('Color is required');
    return new Organization(records,links,applyWorkCommand(organization,{type,id:command.id,color:command.color}),history);
  }
  switch(command.type) {
    case 'add':
      if(current||links.some(l=>l.id===command.id))throw new Error('Cannot add duplicate ID');
      if('kind' in command||'organizationType' in command||'rootRole' in command)throw new Error('Nodes have no predefined type');
      records.push({id:command.id,name:command.name,parentId:command.parentId});
      break;
    case 'set-color':
    case 'rename':
    case 'move': {
      if(!current) throw new Error('Unknown entity: '+command.id);
      if(command.type==='move'&&!organization.canMoveTo(current.id,command.parentId))throw new Error('Invalid move: root boundary, missing parent or hierarchy cycle');
      if(command.type==='set-color'&&command.color===undefined)throw new Error('Color is required');
      if(command.type==='rename'&&command.mentionIds!==undefined)replaceMentions(links,current.id,command.mentionIds);
      const next=command.type==='rename'?{...current,name:command.name}:command.type==='set-color'?{...current,color:command.color}:{...current,parentId:command.parentId};
      records[records.findIndex(n=>n.id===current.id)]=next;
      break;
    }
    case 'link': links.push({id:command.id,externalId:command.externalId,internalId:command.internalId});break;
    case 'unlink': {const i=links.findIndex(l=>l.id===command.id);if(i<0)throw new Error('Unknown collaboration link');links.splice(i,1);break;}
    default: throw new Error('Unknown command: '+command.type);
  }
  return new Organization(records,links,organization.work.snapshot(),history);
}
