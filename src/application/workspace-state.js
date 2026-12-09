import {Organization} from '../domain/organization.js';
import {applyCommand} from './commands.js';

/** Shared revisioned workspace contract. Storage adapters must read, validate,
 * apply the change and commit atomically, then return the committed snapshot. */
export class RevisionConflict extends Error {
  constructor(){super('Revision conflict; reload and retry');this.name='RevisionConflict';}
}
function snapshot(org,revision){
  return {revision,records:Array.from(org.values()),relationships:org.relationships,work:org.work.snapshot()};
}
export function initialWorkspace(org){return snapshot(org,0);}
export function executeWorkspace(current,command,expectedRevision){
  if(current.revision!==expectedRevision)throw new RevisionConflict();
  const org=new Organization(current.records,current.relationships,current.work);
  return snapshot(applyCommand(org,command),current.revision+1);
}
