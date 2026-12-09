import {Organization,externalTypes} from '../domain/organization.js';
import {applyWorkCommand,workCommandTypes} from './work-commands.js';

/** The application command boundary. No UI, HTTP, filesystem or Node dependencies.
 * Commands are data; adapters may supply identity, authorization and persistence.
 * @param {Organization} organization
 * @param {{type:string,id:string,name?:string,kind?:string,parentId?:string}} command
 */
export function applyCommand(organization,command) {
  if(!command || typeof command.id!=='string' || !command.id.trim()) throw new Error('Command requires a stable entity ID');
  const records=Array.from(organization.values()),links=[...organization.relationships];
  if(workCommandTypes.includes(command.type))return new Organization(records,links,applyWorkCommand(organization,command));
  const current=organization.get(command.id);
  if(command.type==='set-color'&&!current){
    const type=organization.work.project(command.id)?'project-update':organization.work.item(command.id)?'work-update':null;
    if(!type)throw new Error('Unknown entity: '+command.id);
    if(command.color===undefined)throw new Error('Color is required');
    return new Organization(records,links,applyWorkCommand(organization,{type,id:command.id,color:command.color}));
  }
  switch(command.type) {
    case 'add':
      if(current||links.some(l=>l.id===command.id))throw new Error('Cannot add duplicate ID');
      if(command.parentId===null){
        // Legacy typed company creation remains accepted for clients.
        if(command.organizationType!==undefined&&!externalTypes.includes(command.organizationType))throw new Error('Invalid optional relationship type');
        if(command.kind==='company'&&!command.organizationType)throw new Error('External company requires a type');
        records.push({id:command.id,kind:command.kind??'node',name:command.name,parentId:null,rootRole:'secondary',...(command.organizationType?{organizationType:command.organizationType}:{})});
      }else records.push({id:command.id,kind:command.kind??'node',name:command.name,parentId:command.parentId});
      break;
    case 'set-color':
    case 'rename':
    case 'move': {
      if(!current) throw new Error('Unknown entity: '+command.id);
      if(command.type==='move'&&!organization.canMoveTo(current.id,command.parentId))throw new Error('Invalid move: root boundary, missing parent or hierarchy cycle');
      if(command.type==='set-color'&&command.color===undefined)throw new Error('Color is required');
      const next=command.type==='rename'?{...current,name:command.name}:command.type==='set-color'?{...current,color:command.color}:{...current,parentId:command.parentId};
      records[records.findIndex(n=>n.id===current.id)]=next;
      break;
    }
    case 'link': links.push({id:command.id,externalId:command.externalId,internalId:command.internalId});break;
    case 'unlink': {const i=links.findIndex(l=>l.id===command.id);if(i<0)throw new Error('Unknown collaboration link');links.splice(i,1);break;}
    default: throw new Error('Unknown command: '+command.type);
  }
  return new Organization(records,links,organization.work.snapshot());
}
