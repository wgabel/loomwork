import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasController} from '../src/presentation/atlas-controller.js';

function host({writable=true,selectedId='chosen',layer='companies',allow=true}={}){
  const calls=[];
  const workspace={selectedId,organization:{get:id=>id==='chosen'?{id}:null}};
  const controller={
    deck:{active:layer},getWorkspace:()=>workspace,getEditState:()=>({writable}),
    openNodeContext(id,target){calls.push(['navigate',id,target]);if(allow)this.deck.active=target;return allow;},
    beginCreation(...args){calls.push(['create',...args]);}
  };
  return {calls,invoke:(id='chosen')=>AtlasController.prototype.createProjectForNode.call(controller,id)};
}
test('selected node project creation navigates with the exact selected identity',()=>{
  const {invoke,calls}=host();
  assert.equal(invoke(),true);
  assert.deepEqual(calls,[['navigate','chosen','projects'],['create','project',null,'chosen']]);
});
test('read-only, stale, invalid and non-Structure project actions cannot navigate or create',()=>{
  for(const [options,id] of [[{writable:false},'chosen'],[{selectedId:'other'},'chosen'],[{selectedId:'missing'},'missing'],[{layer:'notes'},'chosen'],[{selectedId:null},null]]){
    const {invoke,calls}=host(options);assert.equal(invoke(id),false);assert.deepEqual(calls,[]);
  }
});
test('denied layer navigation never starts an editor',()=>{
  const {invoke,calls}=host({allow:false});
  assert.equal(invoke(),false);
  assert.deepEqual(calls,[['navigate','chosen','projects']]);
});
