import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {createDemo} from './demo.js';
import {initialWorkspace,prepareWorkspaceCommand} from '../application/workspace-state.js';
import {attachmentKey} from '../application/note-attachments.js';
import {tableFields,workspaceTables,workspaceRows,workspaceSnapshot,workspaceChanges,unlinkedHistoryIds} from './workspace-rows.js';

const schema=`
CREATE TABLE IF NOT EXISTS metadata (id TEXT PRIMARY KEY CHECK(id='workspace'), revision INTEGER NOT NULL CHECK(revision>=0));
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, parentId TEXT REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED,
  color TEXT, position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS relationships (
  id TEXT PRIMARY KEY, externalId TEXT NOT NULL REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED,
  internalId TEXT NOT NULL REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED,
  position INTEGER NOT NULL, UNIQUE(externalId,internalId)
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, ownerId TEXT NOT NULL REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED,
  color TEXT, position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS work_items (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, projectId TEXT NOT NULL REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED,
  assigneeId TEXT NOT NULL REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED,
  status TEXT NOT NULL CHECK(status IN ('todo','in-progress','done')), color TEXT, position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dependencies (
  id TEXT PRIMARY KEY, itemId TEXT NOT NULL REFERENCES work_items(id) DEFERRABLE INITIALLY DEFERRED,
  dependencyId TEXT NOT NULL REFERENCES work_items(id) DEFERRABLE INITIALLY DEFERRED,
  position INTEGER NOT NULL, UNIQUE(itemId,dependencyId), CHECK(itemId<>dependencyId)
);
CREATE TABLE IF NOT EXISTS project_participants (
  id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED,
  nodeId TEXT NOT NULL REFERENCES nodes(id) DEFERRABLE INITIALLY DEFERRED, position INTEGER NOT NULL, UNIQUE(projectId,nodeId)
);
CREATE TABLE IF NOT EXISTS history_entries (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, timestamp TEXT NOT NULL, content TEXT NOT NULL, document TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('note','meeting','decision')), position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS history_references (
  id TEXT PRIMARY KEY, entryId TEXT NOT NULL REFERENCES history_entries(id) DEFERRABLE INITIALLY DEFERRED,
  targetType TEXT NOT NULL CHECK(targetType IN ('node','project','ticket')), targetId TEXT NOT NULL,
  position INTEGER NOT NULL, UNIQUE(entryId,targetType,targetId)
);
CREATE TABLE IF NOT EXISTS note_images (
  id TEXT PRIMARY KEY, entryId TEXT NOT NULL REFERENCES history_entries(id) DEFERRABLE INITIALLY DEFERRED,
  mime TEXT NOT NULL CHECK(mime='image/png'), bytes BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS note_images_entry ON note_images(entryId);
CREATE INDEX IF NOT EXISTS participants_node ON project_participants(nodeId);
CREATE INDEX IF NOT EXISTS history_ref_target ON history_references(targetType,targetId);
CREATE INDEX IF NOT EXISTS nodes_parent ON nodes(parentId);
CREATE INDEX IF NOT EXISTS relationships_internal ON relationships(internalId);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(ownerId);
CREATE INDEX IF NOT EXISTS work_project ON work_items(projectId);
CREATE INDEX IF NOT EXISTS work_assignee ON work_items(assigneeId);
CREATE INDEX IF NOT EXISTS dependency_target ON dependencies(dependencyId);
`;

/** Local workspace adapter. Each command commits its revision and row changes
 * in one SQLite transaction. No browser, canvas or HTTP dependencies. */
export class SqliteWorkspace {
  #db;#queries;
  constructor(file){
    if(file!==':memory:')mkdirSync(dirname(file),{recursive:true,mode:0o700});
    this.#db=new DatabaseSync(file);
    try{
      this.#db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
      this.#transaction(true,()=>{
        this.#db.exec(schema);
        // Existing workspaces keep their literal note text; add the optional
        // structured representation without rewriting any existing entry.
        if(!this.#db.prepare('PRAGMA table_info(history_entries)').all().some(column=>column.name==='document'))
          this.#db.exec('ALTER TABLE history_entries ADD COLUMN document TEXT');
        if(!this.#db.prepare('PRAGMA table_info(relationships)').all().some(column=>column.name==='kind'))
          this.#db.exec('ALTER TABLE relationships ADD COLUMN kind TEXT');
        this.#queries=Object.fromEntries(workspaceTables.map(table=>{
          const fields=tableFields[table];
          return [table,{
            read:this.#db.prepare('SELECT '+fields.join(',')+' FROM '+table),
            remove:this.#db.prepare('DELETE FROM '+table+' WHERE id=?'),
            upsert:this.#db.prepare('INSERT INTO '+table+' ('+fields.join(',')+') VALUES ('+fields.map(()=>'?').join(',')+') ON CONFLICT(id) DO UPDATE SET '+fields.slice(1).map(f=>f+'=excluded.'+f).join(','))
          }];
        }));
        if(!this.#db.prepare("SELECT revision FROM metadata WHERE id='workspace'").get()){
          const initial=initialWorkspace(createDemo(2,2,3));
          this.#write(null,initial);
        }else{
          const ids=unlinkedHistoryIds(this.#db.prepare('SELECT id FROM history_entries').all(),this.#db.prepare('SELECT entryId FROM history_references').all());
          if(ids.length){
            const removeImages=this.#db.prepare('DELETE FROM note_images WHERE entryId=?');
            const removeEntry=this.#db.prepare('DELETE FROM history_entries WHERE id=?');
            for(const id of ids){removeImages.run(id);removeEntry.run(id);}
            this.#db.prepare("UPDATE metadata SET revision=revision+1 WHERE id='workspace'").run();
          }
        }
      });
    }catch(error){this.#db.close();throw error;}
  }
  #transaction(write,action){
    this.#db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
    try{const result=action();this.#db.exec('COMMIT');return result;}
    catch(error){this.#db.exec('ROLLBACK');throw error;}
  }
  #rows(){
    return Object.fromEntries(workspaceTables.map(table=>[table,this.#queries[table].read.all()]));
  }
  #revision(){return this.#db.prepare("SELECT revision FROM metadata WHERE id='workspace'").get().revision;}
  #write(before,snapshot){
    for(const {table,upsert,remove} of workspaceChanges(before,workspaceRows(snapshot))){
      const q=this.#queries[table];
      for(const id of remove)q.remove.run(id);
      for(const row of upsert)q.upsert.run(...tableFields[table].map(field=>row[field]));
    }
    this.#db.prepare("INSERT INTO metadata(id,revision) VALUES ('workspace',?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision").run(snapshot.revision);
  }
  /** @returns {import('../application/workspace-state.js').WorkspaceSnapshot} */
  snapshot(){return this.#transaction(false,()=>workspaceSnapshot(this.#revision(),this.#rows()));}
  /**
   * @param {import('../application/commands.js').Command} command
   * @param {number} revision
   * @returns {import('../application/workspace-state.js').WorkspaceSnapshot}
   */
  execute(command,revision){
    return this.#transaction(true,()=>{
      const before=this.#rows(),current=workspaceSnapshot(this.#revision(),before);
      const {snapshot,attachments}=prepareWorkspaceCommand(current,command,revision);
      for(const id of attachments.remove)this.#db.prepare('DELETE FROM note_images WHERE id=?').run(id);
      this.#write(before,snapshot);
      for(const image of attachments.add)this.#db.prepare('INSERT INTO note_images(id,entryId,mime,bytes) VALUES (?,?,?,?)').run(image.id,image.entryId,image.mime,image.bytes);
      return snapshot;
    });
  }
  getImage(noteId,imageId){
    const row=this.#db.prepare('SELECT mime,bytes FROM note_images WHERE id=?').get(attachmentKey(noteId,imageId));
    return row?{mime:row.mime,bytes:row.bytes}:null;
  }
  close(){this.#db.close();}
}
