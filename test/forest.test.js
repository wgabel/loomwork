import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {describeEntity} from '../src/application/entity-inspector.js';
import {SceneMorph} from '../src/canvas/morph.js';
test('multiple roots are independent nodes with identical schemas',()=>{
 const initial=new Organization([{id:'c',name:'Main',parentId:null}]);
 const added=applyCommand(initial,{type:'add',id:'v',name:'Other',parentId:null});
 assert.deepEqual(added.rootIds,['c','v']);assert.deepEqual(added.childrenOf('c'),[]);
 assert.deepEqual(added.get('v'),{id:'v',name:'Other',parentId:null});
});
test('collaboration is separate from containment and validates cross-company endpoints',()=>{
 let org=createPartnerDemo();
 assert.equal(org.relationships.length,2);
 assert.equal(org.pathTo('ext-studio-t')[0].id,'ext-studio');
 assert.throws(()=>applyCommand(org,{type:'move',id:'ext-studio-d',parentId:'company'}));
 assert.throws(()=>applyCommand(org,{type:'link',id:'bad',externalId:'ext-studio',internalId:'ext-systems-t'}));
 assert.throws(()=>applyCommand(org,{type:'link',id:'dup',externalId:'ext-studio',internalId:'d-1'}));
 org=applyCommand(org,{type:'unlink',id:'ext-studio-link'});
 assert.equal(org.relationships.length,1);assert.equal(org.rootIds.length,3);
 assert.equal(describeEntity(org,'ext-studio').linkCandidates.some(n=>n.id==='d-1'),true);
});
test('both projections contain the same forest and separate collaboration edges',()=>{
 const w=new Workspace(createPartnerDemo());w.expandAll();
 const radial=project(w,'radial'),folder=project(w,'folder');
 assert.equal(radial.nodes.length,w.spatialOrganization.size);
 assert.equal(radial.edges.length,radial.nodes.length-3);
 assert.equal(radial.relationships.length,2);
 assert.equal(folder.relationships.length,2);
 assert.deepEqual(radial.nodes.filter(n=>!n.destination).map(n=>n.id).sort(),folder.nodes.map(n=>n.id).sort());
 const internal=radial.nodes.filter(n=>w.spatialOrganization.rootOf(n.id)==='company');
 const external=radial.nodes.filter(n=>w.spatialOrganization.rootOf(n.id)!=='company');
 assert.ok(Math.max(...internal.map(n=>n.x+n.radius))<Math.min(...external.map(n=>n.x-n.radius)));
 assert.equal(radial.byId.get('company').x,0);
 assert.ok(radial.byId.get('ext-studio').radius<radial.byId.get('company').radius);
 const morph=new SceneMorph(radial,folder);assert.equal(morph.sample(.5).relationships.length,2);
 w.focus('ext-studio');assert.equal(w.selectedId,'ext-studio');assert.equal(project(w,'radial').nodes.length,w.spatialOrganization.size);
 w.overview();assert.equal(project(w,'radial').nodes.length,w.spatialOrganization.size);
});

test('collaboration discovery bounds large choices and preserves selected eligible target',()=>{
 const records=[{id:'primary',name:'Primary',parentId:null},{id:'external',name:'External',parentId:null},{id:'wrong',name:'Wrong',parentId:'external'}];
 for(let i=0;i<10000;i++)records.push({id:'node-'+i,name:'Node '+i,parentId:'primary'});
 const org=new Organization(records,[{id:'already',externalId:'external',internalId:'node-0'}]);
 const pathTo=org.pathTo.bind(org);let paths=0;
 org.pathTo=id=>{paths++;return pathTo(id);};
 const model=describeEntity(org,'external');
 assert.equal(model.linkCandidates.length,30,'initial link choices must be bounded');
 assert.equal(paths,30,'only returned link choices need hierarchy labels');
 assert.equal(model.linkCandidates[0].id,'primary');
 assert.equal(typeof model.findLinkTargets,'function');
 assert.deepEqual(model.findLinkTargets(' NODE 9999 ').map(n=>n.id),['node-9999']);
 assert.deepEqual(model.findLinkTargets('no match','node-9999').map(n=>n.id),['node-9999']);
 assert.deepEqual(model.findLinkTargets('Node 0','node-0'),[]);
 assert.deepEqual(model.findLinkTargets('Wrong','wrong'),[]);
 const linked=applyCommand(org,{type:'link',id:'new-link',externalId:'external',internalId:'node-9999'});
 assert.deepEqual(describeEntity(linked,'external').findLinkTargets('Node 9999'),[]);
 assert.throws(()=>applyCommand(linked,{type:'link',id:'duplicate',externalId:'external',internalId:'node-9999'}),/Invalid or duplicate collaboration link/);
});

test('collaboration eligibility matches accepted commands and exhausted choices',()=>{
 const org=new Organization([{id:'p',name:'Primary',parentId:null},{id:'a',name:'A',parentId:'p'},{id:'e',name:'External',parentId:null},{id:'x',name:'Child',parentId:'e'}],[{id:'link-p',externalId:'e',internalId:'p'}]);
 assert.equal(typeof org.canLinkTo,'function','shared domain link rule must exist');
 for(const source of ['p','a','e','x','missing'])for(const target of ['p','a','e','x','missing']){
  let valid=true;try{applyCommand(org,{type:'link',id:'new',externalId:source,internalId:target});}catch{valid=false;}
  assert.equal(org.canLinkTo(source,target),valid,source+' -> '+target);
 }
 assert.deepEqual(describeEntity(org,'e').linkCandidates.map(n=>n.id),['a']);
 const linked=applyCommand(org,{type:'link',id:'link-a',externalId:'e',internalId:'a'});
 assert.deepEqual(describeEntity(linked,'e').linkCandidates,[]);
 assert.deepEqual(describeEntity(linked,'e').findLinkTargets('', 'a'),[]);
 assert.deepEqual(describeEntity(linked,'p').findLinkTargets(),[]);
});
