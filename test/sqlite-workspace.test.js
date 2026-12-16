import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {SqliteWorkspace} from '../src/infrastructure/sqlite-workspace.js';

test('SQLite persists individual records and dependencies, preserves order and reopens',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-sqlite-')),file=join(dir,'workspace.sqlite');
 let db=new SqliteWorkspace(file);
 try{
  const initial=db.snapshot();
  let s=db.execute({type:'add',id:'wheel',name:'Wheel',parentId:'company'},initial.revision);
  s=db.execute({type:'project-add',id:'project',title:'Build',ownerId:'wheel'},s.revision);
  s=db.execute({type:'work-add',id:'a',title:'Prepare',projectId:'project',assigneeId:'company'},s.revision);
  s=db.execute({type:'work-add',id:'b',title:'Assemble',projectId:'project',assigneeId:'wheel'},s.revision);
  s=db.execute({type:'dependency-add',id:'b',dependencyId:'a'},s.revision);
  s=db.execute({type:'set-color',id:'wheel',color:'#abcdef'},s.revision);
  s=db.execute({type:'project-update',id:'project',participantIds:['wheel']},s.revision);
  s=db.execute({type:'history-add',id:'note',title:'Meeting',timestamp:'2026-12-09T10:30:00Z',content:'Notes',references:[{type:'ticket',id:'b'},{type:'node',id:'wheel'}]},s.revision);
  db.close();db=new SqliteWorkspace(file);
  assert.deepEqual(db.snapshot(),s);
  assert.equal(readFileSync(file).subarray(0,16).toString(),'SQLite format 3\0');
  const raw=new DatabaseSync(file,{readOnly:true});
  try{
   assert.equal(raw.prepare('SELECT name FROM nodes WHERE id=?').get('wheel').name,'Wheel');
   assert.equal(raw.prepare('SELECT COUNT(*) AS count FROM dependencies').get().count,1);
   assert.equal(raw.prepare('SELECT COUNT(*) AS count FROM history_references').get().count,2);
   assert.equal(raw.prepare('SELECT COUNT(*) AS count FROM project_participants').get().count,1);
   assert.equal(raw.prepare('PRAGMA foreign_key_check').all().length,0);
  }finally{raw.close();}
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('two SQLite connections enforce revision checks and rollback failed commands',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-sqlite-')),file=join(dir,'workspace.sqlite');
 const a=new SqliteWorkspace(file),b=new SqliteWorkspace(file);
 try{
  const first=a.snapshot(),next=a.execute({type:'rename',id:'company',name:'Bike'},first.revision);
  assert.throws(()=>b.execute({type:'rename',id:'company',name:'Stale'},first.revision),/Revision conflict/);
  assert.throws(()=>b.execute({type:'move',id:'d-0',parentId:'d-0-t-0'},next.revision),/cycle/i);
  assert.deepEqual(a.snapshot(),next);
  assert.deepEqual(b.snapshot(),next);
  const added=b.execute({type:'add',id:'child',name:'Child',parentId:'company'},next.revision);
  assert.deepEqual(a.snapshot(),added);
 }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true});}
});

test('SQLite changes only affected rows, not entire workspace on rename',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-sqlite-')),file=join(dir,'workspace.sqlite');
 const db=new SqliteWorkspace(file),raw=new DatabaseSync(file);
 try{
  raw.exec('CREATE TABLE changed(id TEXT); CREATE TRIGGER record_node_update AFTER UPDATE ON nodes BEGIN INSERT INTO changed VALUES (NEW.id); END;');
  const s=db.snapshot();
  db.execute({type:'rename',id:'company',name:'Renamed'},s.revision);
  assert.deepEqual(raw.prepare('SELECT id FROM changed').all().map(row=>row.id),['company']);
 }finally{raw.close();db.close();rmSync(dir,{recursive:true,force:true});}
});


test('legacy SQLite history migrates additively and rich documents survive reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-rich-note-')),file=join(dir,'workspace.sqlite');
 let db=new SqliteWorkspace(file);
 try{
  const literal='First\r\n\r\nŻółć <img src=x onerror=alert(1)>\nLast';
  const legacy=db.execute({type:'history-add',id:'legacy',title:'Meeting',timestamp:'2026-12-10T10:00:00Z',content:literal,references:[{type:'node',id:'company'}]},db.snapshot().revision);
  db.close();db=null;
  // Reproduce the prior table schema and a real existing note.
  const old=new DatabaseSync(file);
  try{
   old.exec('ALTER TABLE history_entries DROP COLUMN document');
   old.exec('CREATE TABLE changed_history(id TEXT); CREATE TRIGGER track_history_update AFTER UPDATE ON history_entries BEGIN INSERT INTO changed_history VALUES (NEW.id); END;');
  }finally{old.close();}
  db=new SqliteWorkspace(file);
  assert.deepEqual(db.snapshot(),legacy);
  const renamed=db.execute({type:'rename',id:'company',name:'Renamed'},legacy.revision);
  const inspect=new DatabaseSync(file,{readOnly:true});
  try{assert.deepEqual(inspect.prepare('SELECT * FROM changed_history').all(),[]);}
  finally{inspect.close();}
  const document={version:1,blocks:[{type:'text',text:'First\r\n\r\n'},{type:'text',text:'Żółć <img src=x onerror=alert(1)>\nLast'}]};
  const next=db.execute({type:'history-update',id:'legacy',document},renamed.revision);
  assert.equal(next.history[0].content,literal);
  assert.throws(()=>db.execute({type:'history-update',id:'legacy',document:{version:1,blocks:[{type:'image',id:'missing'}]}},next.revision),/note document/i);
  assert.throws(()=>db.execute({type:'history-update',id:'legacy',content:'stale'},legacy.revision),/Revision conflict/);
  assert.deepEqual(db.snapshot(),next);
  db.close();db=new SqliteWorkspace(file);
  assert.deepEqual(db.snapshot(),next);
  const raw=new DatabaseSync(file,{readOnly:true});
  try{
   const row=raw.prepare('SELECT content,document FROM history_entries WHERE id=?').get('legacy');
   assert.equal(row.content,literal);
   assert.deepEqual(JSON.parse(row.document),document);
   assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{raw.close();}
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});


test('SQLite commits image BLOBs atomically, retrieves by owner and removes orphans',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-images-')),file=join(dir,'workspace.sqlite');
 let db=new SqliteWorkspace(file);
 try{
  const baseline=db.snapshot();db.close();db=null;
  const old=new DatabaseSync(file);
  try{old.exec('DROP TABLE note_images');}finally{old.close();}
  db=new SqliteWorkspace(file);
  assert.deepEqual(db.snapshot(),baseline);
  const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
  const image={type:'image',id:'shot',mime:'image/png',width:1,height:1,byteLength:72,alt:'Synthetic'};
  const command={type:'history-add',id:'image-note',title:'Image note',timestamp:'2026-12-10T10:00:00Z',document:{version:1,blocks:[{type:'text',text:'Before'},image,{type:'text',text:'After'}]},attachments:[{id:'shot',data}],references:[{type:'node',id:'company'}]};
  const raw=new DatabaseSync(file);
  try{
   raw.exec("CREATE TRIGGER reject_image BEFORE INSERT ON note_images BEGIN SELECT RAISE(ABORT,'test image write failure'); END;");
   assert.throws(()=>db.execute(command,baseline.revision),/test image write failure/);
   assert.deepEqual(db.snapshot(),baseline);
   assert.equal(db.getImage('image-note','shot'),null);
   raw.exec('DROP TRIGGER reject_image');
   const saved=db.execute(command,baseline.revision);
   assert.equal(saved.history[0].content,'BeforeAfter');
   assert.ok(!JSON.stringify(saved).includes(data));
   assert.equal(raw.prepare('SELECT typeof(bytes) AS kind FROM note_images').get().kind,'blob');
   assert.throws(()=>db.execute({type:'history-remove',id:'image-note'},baseline.revision),/Revision conflict/);
   assert.equal(db.getImage('other','shot'),null);
   db.close();db=new SqliteWorkspace(file);
   assert.deepEqual(db.snapshot(),saved);
   const payload=db.getImage('image-note','shot');
   assert.equal(payload.mime,'image/png');
   assert.deepEqual(Buffer.from(payload.bytes),Buffer.from(data,'base64'));
   const edited=db.execute({type:'history-update',id:'image-note',title:'Edited'},saved.revision);
   assert.deepEqual(Buffer.from(db.getImage('image-note','shot').bytes),Buffer.from(data,'base64'));
   const removed=db.execute({type:'history-remove',id:'image-note'},edited.revision);
   assert.equal(removed.history.length,0);
   assert.equal(db.getImage('image-note','shot'),null);
   assert.equal(raw.prepare('SELECT COUNT(*) AS count FROM note_images').get().count,0);
   assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{raw.close();}
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});

test('opening a legacy SQLite workspace invalidates only unlinked notes and their images',()=>{
 const dir=mkdtempSync(join(tmpdir(),'loomwork-orphan-')),file=join(dir,'workspace.sqlite');
 let db=new SqliteWorkspace(file);
 try{
  const timestamp='2026-12-10T10:00:00Z';
  const keep=db.execute({type:'history-add',id:'keep',title:'Keep',timestamp,content:'Linked',references:[{type:'node',id:'company'}]},db.snapshot().revision);
  db.close();db=null;
  const raw=new DatabaseSync(file);
  try{
   raw.prepare('INSERT INTO history_entries(id,title,timestamp,content,kind,position) VALUES (?,?,?,?,?,?)').run('orphan','Orphan',timestamp,'Unlinked','note',1);
   raw.prepare('INSERT INTO note_images(id,entryId,mime,bytes) VALUES (?,?,?,?)').run(JSON.stringify(['orphan','shot']),'orphan','image/png',Buffer.from([1]));
  }finally{raw.close();}
  db=new SqliteWorkspace(file);
  const cleaned=db.snapshot();
  assert.deepEqual(cleaned,{...keep,revision:keep.revision+1});
  assert.equal(db.getImage('orphan','shot'),null);
  db.close();db=new SqliteWorkspace(file);
  assert.deepEqual(db.snapshot(),cleaned);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
