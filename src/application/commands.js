import {Organization} from '../domain/organization.js';

/** The application command boundary. No UI, HTTP, filesystem or Node dependencies.
 * Commands are data; adapters may supply identity, authorization and persistence.
 * @param {Organization} organization
 * @param {{type:string,id:string,name?:string,kind?:string,parentId?:string}} command
 */
export function applyCommand(organization,command) {
  if(!command || typeof command.id!=='string' || !command.id.trim()) throw new Error('Command requires a stable entity ID');
  const records=Array.from(organization.values());
  const current=organization.get(command.id);
  switch(command.type) {
    case 'add':
      if(current || command.kind==='company') throw new Error('Cannot add duplicate ID or company');
      records.push({id:command.id,kind:command.kind,name:command.name,parentId:command.parentId});
      break;
    case 'rename':
    case 'move': {
      if(!current) throw new Error('Unknown entity: '+command.id);
      if(command.type==='move' && current.kind==='company') throw new Error('Cannot move company');
      const next=command.type==='rename'?{...current,name:command.name}:{...current,parentId:command.parentId};
      records[records.findIndex(n=>n.id===current.id)]=next;
      break;
    }
    default: throw new Error('Unknown command: '+command.type);
  }
  return new Organization(records);
}
