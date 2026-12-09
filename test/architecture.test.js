import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../scripts/check-architecture.mjs',import.meta.url));
function check(root){
 return spawnSync(process.execPath,['--experimental-vm-modules',script,root],{encoding:'utf8'});
}
function fixture(files,run){
 const root=mkdtempSync(join(tmpdir(),'loomwork-architecture-'));
 try{
  for(const [path,source] of Object.entries(files)){const file=join(root,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,source);}
  return run(root);
 }finally{rmSync(root,{recursive:true,force:true});}
}
const valid={
 'src/main.js':"import { value } from './application/service.js'; console.log(value);",
 'src/application/service.js':"export {\n value\n} from '../domain/model.js';",
 'src/domain/model.js':"// import '../presentation/ui.js'\nconst text=\"import '../missing.js'\"; export const value=1;",
 'src/presentation/ui.js':"export const ui=1;",
 'scripts/serve.mjs':"import {readFile} from 'node:fs/promises';",
 'scripts/cli.mjs':"import '../src/application/service.js';",
 'test/fixture.test.js':"import '../src/presentation/ui.js';"
};
test('architecture gate parses multiline re-exports and ignores comment and string lookalikes',()=>{
 fixture(valid,root=>{
  const result=check(root);
  assert.equal(result.status,0,result.stderr||result.stdout);
  const report=JSON.parse(result.stdout);
  assert.equal(report.violations.length,0);
  assert.deepEqual(report.browser,['src/application/service.js','src/domain/model.js','src/main.js']);
  assert.ok(report.toolingOnly.includes('src/presentation/ui.js'));
  assert.ok(report.edges.some(e=>e.from==='src/application/service.js'&&e.to==='src/domain/model.js'));
 });
});
test('architecture gate detects inward-boundary violations, missing modules, cycles and browser Node imports',()=>{
 fixture({...valid,
  'src/domain/model.js':"import '../application/service.js'; import '../presentation/ui.js'; export const value=1;",
  'src/application/service.js':"export {value} from '../domain/model.js'; import '../infrastructure/storage.js';",
  'src/infrastructure/storage.js':"import 'node:fs'; import './missing.js';"
 },root=>{
  const result=check(root);
  assert.equal(result.status,1,result.stderr||result.stdout);
  const {violations}=JSON.parse(result.stdout);
  for(const code of ['boundary','missing','cycle','browser-external'])assert.ok(violations.some(v=>v.code===code),code);
  assert.ok(violations.some(v=>v.code==='boundary'&&v.from==='src/domain/model.js'&&v.to==='src/presentation/ui.js'));
 });
});
test('current repository satisfies architecture gate',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),result=check(root);
 assert.equal(result.status,0,result.stderr||result.stdout);
 const report=JSON.parse(result.stdout);
 assert.ok(report.browser.includes('src/main.js'));
 assert.ok(report.server.includes('src/infrastructure/sqlite-workspace.js'));
 assert.ok(!report.browser.includes('src/infrastructure/sqlite-workspace.js'));
});
