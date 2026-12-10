import {Organization} from '../domain/organization.js';
import {planNoteAttachments} from './note-attachments.js';
import {applyCommand} from './commands.js';

/**
 * @typedef {import('./commands.js').Command} Command
 * @typedef {import('../domain/organization.js').StructureRecord} StructureRecord
 * @typedef {import('../domain/organization.js').CollaborationLink} CollaborationLink
 * @typedef {import('../domain/work.js').WorkSnapshot} WorkSnapshot
 * @typedef {{revision:number,records:ReadonlyArray<StructureRecord>,relationships:ReadonlyArray<CollaborationLink>,work:WorkSnapshot,history:import('../domain/history.js').HistoryRecord[]}} WorkspaceSnapshot
 * @typedef {{revision:number,records:ReadonlyArray<StructureRecord>,relationships?:ReadonlyArray<CollaborationLink>|null,work?:Partial<WorkSnapshot>|null,history?:import('../domain/history.js').HistoryRecord[]|null}} WorkspaceSnapshotInput
 * @typedef {{snapshot:()=>Promise<WorkspaceSnapshot>,execute:(command:Command,revision:number)=>Promise<WorkspaceSnapshot>,getImage:(noteId:string,imageId:string)=>Promise<{mime:string,bytes:Uint8Array}|null>}} WorkspaceClient
 */

/** Shared revisioned workspace contract. Storage adapters must read, validate,
 * apply the change and commit atomically, then return the committed snapshot. */
export class RevisionConflict extends Error {
  constructor(){super('Revision conflict; reload and retry');this.name='RevisionConflict';}
}
/**
 * @param {Organization} org
 * @param {number} revision
 * @returns {WorkspaceSnapshot}
 */
function snapshot(org,revision){
  return {revision,records:Array.from(org.values()),relationships:org.relationships,work:org.work.snapshot(),history:org.history.snapshot()};
}
/** @param {Organization} org @returns {WorkspaceSnapshot} */
export function initialWorkspace(org){return snapshot(org,0);}
/**
 * @param {WorkspaceSnapshot} current
 * @param {Command} command
 * @param {number} expectedRevision
 * @returns {WorkspaceSnapshot}
 */
export function executeWorkspace(current,command,expectedRevision){
  return prepareWorkspaceCommand(current,command,expectedRevision).snapshot;
}

/** Adapters commit this snapshot and attachment delta in one transaction. */
export function prepareWorkspaceCommand(current,command,expectedRevision){
  if(current.revision!==expectedRevision)throw new RevisionConflict();
  const org=hydrateWorkspace(current);
  const next=snapshot(applyCommand(org,command),current.revision+1);
  return {snapshot:next,attachments:planNoteAttachments(current,next,command)};
}

/** Restore the shared snapshot using the authoritative domain validation.
 * @param {WorkspaceSnapshotInput} snapshot
 * @returns {Organization}
 */
export function hydrateWorkspace(snapshot){
  return new Organization(snapshot.records,snapshot.relationships??[],snapshot.work??{},snapshot.history??[]);
}

/** Client-side generation and revision acceptance. No transport, UI or timers.
 * The caller applies an accepted Organization synchronously. An unsuccessful
 * hydration or application must not advance the accepted revision.
 */
export class WorkspaceSync {
  #generation=0;
  /** @type {number|null} */
  #revision=null;
  get generation(){return this.#generation;}
  get revision(){return this.#revision;}
  beginDataset(){this.#revision=null;return ++this.#generation;}
  /** @param {number} token */
  isCurrent(token){return token===this.#generation;}
  /**
   * @param {number} token
   * @param {WorkspaceSnapshotInput} snapshot
   * @param {(organization:Organization)=>void} apply Synchronous application.
   * @param {{allowEqual?:boolean}} [options] Command replies may match the accepted revision.
   * @returns {boolean}
   */
  accept(token,snapshot,apply,{allowEqual=false}={}){
    if(!this.isCurrent(token))return false;
    if(this.#revision!==null&&(allowEqual?snapshot.revision<this.#revision:snapshot.revision<=this.#revision))return false;
    const organization=hydrateWorkspace(snapshot);
    apply(organization);
    this.#revision=snapshot.revision;
    return true;
  }
}
