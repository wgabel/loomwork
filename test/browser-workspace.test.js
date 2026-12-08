import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserWorkspace} from '../src/infrastructure/browser-workspace.js';
test('static workspace shares command validation and persists across instances',async()=>{
 const data=new Map();const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const a=new BrowserWorkspace(storage),initial=await a.snapshot();
 const next=await a.execute({type:'add',id:'local-person',kind:'person',name:'Local person',parentId:'d-0-t-0'},initial.revision);
 assert.equal(next.revision,1);
 assert.deepEqual(await new BrowserWorkspace(storage).snapshot(),next);
 const project=await a.execute({type:'project-add',id:'project',title:'Browser project',ownerId:'company'},1);
 const task=await a.execute({type:'work-add',id:'item',title:'Browser task',projectId:'project',assigneeId:'local-person'},project.revision);
 assert.deepEqual(await new BrowserWorkspace(storage).snapshot(),task);
 const colored=await a.execute({type:'set-color',id:'item',color:'#123abc'},task.revision);
 assert.equal(colored.work.items[0].color,'#123abc');
 assert.deepEqual(await new BrowserWorkspace(storage).snapshot(),colored);
 assert.equal(task.work.items[0].assigneeId,'local-person');
 await assert.rejects(a.execute({type:'move',id:'local-person',parentId:'company'},4));
 await assert.rejects(a.execute({type:'rename',id:'local-person',name:'Changed'},0),/Revision conflict/);
});
