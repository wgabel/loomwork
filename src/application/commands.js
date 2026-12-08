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
  switch(command.type) {
    case 'add':
      if(current||links.some(l=>l.id===command.id))throw new Error('Cannot add duplicate ID');
      if(command.kind==='company'){
        if(!externalTypes.includes(command.organizationType)||command.parentId!==null)throw new Error('External company requires a type and no parent');
        records.push({id:command.id,kind:'company',name:command.name,parentId:null,organizationType:command.organizationType});
      }else records.push({id:command.id,kind:command.kind,name:command.name,parentId:command.parentId});
      break;
    case 'rename':
    case 'move': {
      if(!current) throw new Error('Unknown entity: '+command.id);
      if(command.type==='move'&&(current.kind==='company'||organization.companyOf(current.id)!==organization.companyOf(command.parentId)))throw new Error('Cannot move company or transfer across organizations');
      const next=command.type==='rename'?{...current,name:command.name}:{...current,parentId:command.parentId};
      records[records.findIndex(n=>n.id===current.id)]=next;
      break;
    }
    case 'link': links.push({id:command.id,externalId:command.externalId,internalId:command.internalId});break;
    case 'unlink': {const i=links.findIndex(l=>l.id===command.id);if(i<0)throw new Error('Unknown collaboration link');links.splice(i,1);break;}
    default: throw new Error('Unknown command: '+command.type);
  }
  return new Organization(records,links,organization.work.snapshot());
}
