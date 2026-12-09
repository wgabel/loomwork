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
  const org=hydrateWorkspace(current);
  return snapshot(applyCommand(org,command),current.revision+1);
}

/** Restore the shared snapshot using the authoritative domain validation. */
export function hydrateWorkspace(snapshot){
  return new Organization(snapshot.records,snapshot.relationships??[],snapshot.work??{});
}

/** Client-side generation and revision acceptance. No transport, UI or timers.
 * The caller applies an accepted Organization synchronously. An unsuccessful
 * hydration or application must not advance the accepted revision.
 */
export class WorkspaceSync {
  #generation=0;
  #revision=null;
  get generation(){return this.#generation;}
  get revision(){return this.#revision;}
  beginDataset(){this.#revision=null;return ++this.#generation;}
  isCurrent(token){return token===this.#generation;}
  accept(token,snapshot,apply,{allowEqual=false}={}){
    if(!this.isCurrent(token))return false;
    if(this.#revision!==null&&(allowEqual?snapshot.revision<this.#revision:snapshot.revision<=this.#revision))return false;
    const organization=hydrateWorkspace(snapshot);
    apply(organization);
    this.#revision=snapshot.revision;
    return true;
  }
}
