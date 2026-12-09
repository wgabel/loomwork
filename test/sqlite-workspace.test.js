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
