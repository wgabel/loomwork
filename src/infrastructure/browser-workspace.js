import {createDemo} from './demo.js';
import {initialWorkspace,prepareWorkspaceCommand} from '../application/workspace-state.js';
import {attachmentKey} from '../application/note-attachments.js';
import {workspaceTables,workspaceRows,workspaceSnapshot,workspaceChanges,unlinkedHistoryIds} from './workspace-rows.js';

export const WORKSPACE_DATABASE_NAME='loomwork-structure';
const stores=['metadata',...workspaceTables];
const imageStore='note_images';
const requestResult=request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
function completion(tx){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error??new Error('Workspace transaction aborted'));
  });
}
/** Run once during the v4 upgrade, in the same versionchange transaction.
 * Keep valid notes, delete only unlinked records and their image payloads. */
async function invalidateUnlinkedHistory(tx){
  const [entries,references]=await Promise.all([
    requestResult(tx.objectStore('history_entries').getAll()),
    requestResult(tx.objectStore('history_references').getAll())
  ]);
  const ids=new Set(unlinkedHistoryIds(entries,references));
  if(!ids.size)return;
  const images=tx.objectStore(imageStore),metadata=tx.objectStore('metadata');
  const [imageRows,meta]=await Promise.all([requestResult(images.getAll()),requestResult(metadata.get('workspace'))]);
  if(!meta)throw new Error('Workspace metadata missing');
  for(const image of imageRows)if(ids.has(image.entryId))images.delete(image.id);
  for(const id of ids)tx.objectStore('history_entries').delete(id);
  metadata.put({...meta,revision:meta.revision+1});
}
function write(tx,before,snapshot){
  for(const {table,upsert,remove} of workspaceChanges(before,workspaceRows(snapshot))){
    const store=tx.objectStore(table);
    for(const id of remove)store.delete(id);
    for(const row of upsert)store.put(row);
  }
  tx.objectStore('metadata').put({id:'workspace',revision:snapshot.revision});
}

/** Static-site adapter. IndexedDB transactions serialize writes across tabs.
 * Do not await unrelated asynchronous work inside a transaction.
 * @implements {import('../application/workspace-state.js').WorkspaceClient}
 */
export class BrowserWorkspace {
  #factory;#name;#opening=null;
  constructor(factory=globalThis.indexedDB,name=WORKSPACE_DATABASE_NAME){
    this.#factory=factory;this.#name=name;
  }
  #open(){
    if(!this.#opening){
      this.#opening=new Promise((resolve,reject)=>{
        if(!this.#factory){reject(new Error('IndexedDB is unavailable'));return;}
        const request=this.#factory.open(this.#name,4);
        let blocked=false;
        request.onupgradeneeded=event=>{
          const db=request.result;
          for(const name of [...stores,imageStore])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
          if(event.oldVersion===0)write(request.transaction,null,initialWorkspace(createDemo(2,2,3)));
          else invalidateUnlinkedHistory(request.transaction).catch(()=>{try{request.transaction.abort();}catch{}});
        };
        request.onerror=()=>reject(request.error);
        request.onblocked=()=>{blocked=true;reject(new Error('Database upgrade blocked by another tab'));};
        request.onsuccess=()=>{
          const db=request.result;
          if(blocked){db.close();return;}
          db.onversionchange=()=>{db.close();this.#opening=null;};
          resolve(db);
        };
      }).catch(error=>{this.#opening=null;throw error;});
    }
    return this.#opening;
  }
  async #transaction(mode,command,revision){
    const db=await this.#open(),tx=db.transaction(mode==='readwrite'?[...stores,imageStore]:stores,mode);
    const done=completion(tx);
    // Attach rejection handler immediately; request errors may abort before
    // all getAll requests have resolved.
    done.catch(()=>{});
    try{
      const [meta,...records]=await Promise.all([
        requestResult(tx.objectStore('metadata').get('workspace')),
        ...workspaceTables.map(name=>requestResult(tx.objectStore(name).getAll()))
      ]);
      if(!meta)throw new Error('Workspace metadata missing');
      const before=Object.fromEntries(workspaceTables.map((name,i)=>[name,records[i]]));
      const current=workspaceSnapshot(meta.revision,before);
      let next=current;
      if(mode==='readwrite'){
        const {snapshot,attachments}=prepareWorkspaceCommand(current,command,revision);
        next=snapshot;
        const images=tx.objectStore(imageStore);
        for(const id of attachments.remove)images.delete(id);
        for(const {id,entryId,mime,bytes} of attachments.add)images.add({id,entryId,mime,blob:new Blob([bytes],{type:mime})});
        write(tx,before,next);
      }
      await done;
      return next;
    }catch(error){
      try{tx.abort();}catch{} // Already completed/aborted is harmless.
      await done.catch(()=>{});
      throw error;
    }
  }
  /** @returns {Promise<import('../application/workspace-state.js').WorkspaceSnapshot>} */
  snapshot(){return this.#transaction('readonly');}
  /**
   * @param {import('../application/commands.js').Command} command
   * @param {number} revision
   * @returns {Promise<import('../application/workspace-state.js').WorkspaceSnapshot>}
   */
  execute(command,revision){return this.#transaction('readwrite',command,revision);}
  async getImage(noteId,imageId){
    const db=await this.#open(),tx=db.transaction(imageStore,'readonly'),done=completion(tx);
    done.catch(()=>{});
    try{
      const row=await requestResult(tx.objectStore(imageStore).get(attachmentKey(noteId,imageId)));
      await done;
      return row?{mime:row.mime,bytes:new Uint8Array(await row.blob.arrayBuffer())}:null;
    }catch(error){await done.catch(()=>{});throw error;}
  }
  async close(){
    const opening=this.#opening;this.#opening=null;
    if(opening)(await opening).close();
  }
}
