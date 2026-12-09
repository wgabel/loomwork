import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {OrganizationClient} from '../src/application/organization-client.js';
async function start(file){
 const proc=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0',LOOMWORK_DATA:file},stdio:['ignore','pipe','pipe']});
 let output='';
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{proc.kill();reject(new Error('Server startup timeout'));},5000);
  proc.once('error',error=>{clearTimeout(timer);reject(error);});
  proc.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited: '+code));});
  proc.stdout.on('data',chunk=>{output+=chunk;const m=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});
 });
 return {proc,url};
}
async function stop(proc){if(proc.exitCode!==null||proc.signalCode!==null)return;const done=once(proc,'exit');proc.kill();await done;}
async function cli(url,...args){
 const proc=spawn(process.execPath,['scripts/cli.mjs','--url',url,...args],{stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';proc.stdout.on('data',c=>stdout+=c);proc.stderr.on('data',c=>stderr+=c);
 const [code]=await once(proc,'exit');return {code,stdout,stderr};
}
test('CLI and API share revisioned state that survives server restart',{timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'loomwork-test-')),file=join(dir,'workspace.sqlite');
 let server;
 try{
  server=await start(file);
  const client=new OrganizationClient(server.url),before=await client.snapshot();
  const result=await cli(server.url,'add','--parent','d-0-t-0','--name','CLI person','--id','cli-person');
  assert.equal(result.code,0,result.stderr);assert.equal(JSON.parse(result.stdout).entity.id,'cli-person');assert.equal('kind' in JSON.parse(result.stdout).entity,false);
  const current=await client.snapshot();assert.equal(current.revision,before.revision+1);
  assert.ok(current.records.some(n=>n.id==='cli-person'));
  await assert.rejects(client.execute({type:'rename',id:'cli-person',name:'Old revision'},before.revision),/Revision conflict/);
  const invalid=await cli(server.url,'move','--id','d-0','--parent','cli-person');
  assert.notEqual(invalid.code,0);
  assert.equal((await client.snapshot()).revision,current.revision);
  const project=await cli(server.url,'project-add','--id','cli-project','--title','CLI project','--owner','company');
  assert.equal(project.code,0,project.stderr);assert.equal(JSON.parse(project.stdout).project.id,'cli-project');
  const item=await cli(server.url,'work-add','--id','cli-item','--title','CLI task','--project','cli-project','--assignee','cli-person');
  assert.equal(item.code,0,item.stderr);assert.equal(JSON.parse(item.stdout).workItem.assigneeId,'cli-person');
  const colored=await cli(server.url,'set-color','--id','cli-project','--color','#aabbcc');
  assert.equal(colored.code,0,colored.stderr);assert.equal(JSON.parse(colored.stdout).project.color,'#aabbcc');
  const history=await cli(server.url,'history-add','--id','cli-note','--title','Meeting','--content','Notes','--references',JSON.stringify([{type:'ticket',id:'cli-item'}]));
  assert.equal(history.code,0,history.stderr);assert.equal(JSON.parse(history.stdout).historyEntry.references[0].id,'cli-item');
  const workSnapshot=await client.snapshot();
  await stop(server.proc);server=await start(file);
  assert.deepEqual(await new OrganizationClient(server.url).snapshot(),workSnapshot);
 }finally{if(server)await stop(server.proc);await rm(dir,{recursive:true,force:true});}
});

test('HTTP adapter invokes host fetch with the global receiver and injected requests without a receiver',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=function(url){assert.equal(this,globalThis);assert.equal(url,'/api/organization');return Promise.resolve({ok:true,json:async()=>({revision:0})});};
  assert.deepEqual(await new OrganizationClient().snapshot(),{revision:0});
  const injected=function(){assert.equal(this,undefined);return Promise.resolve({ok:true,json:async()=>({revision:1})});};
  assert.deepEqual(await new OrganizationClient('',injected).snapshot(),{revision:1});
 }finally{globalThis.fetch=original;}
});
