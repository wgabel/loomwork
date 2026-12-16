import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasController} from '../src/presentation/atlas-controller.js';

function host({writable=true,selectedId='chosen',layer='companies',allow=true,historyScope='branch'}={}){
  const calls=[];
  const workspace={selectedId,organization:{get:id=>id==='chosen'?{id}:null,childrenOf:()=>[]}};
  const controller={
    deck:{active:layer},getWorkspace:()=>workspace,getEditState:()=>({writable}),historyScope,
    openNodeContext(id,target){calls.push(['navigate',id,target]);if(allow)this.deck.active=target;return allow;},
    beginCreation(...args){calls.push(['create',...args]);},
    changeScope(scope){calls.push(['scope',scope]);this.historyScope=scope;}
  };
  return {calls,invoke:(kind,id='chosen')=>AtlasController.prototype.createForNode.call(controller,kind,id)};
}
test('selected node creation navigates and carries the exact selected identity',()=>{
  for(const [kind,layer] of [['project','projects'],['history','notes']]){
    const {invoke,calls}=host();
    assert.equal(invoke(kind),true);
    assert.deepEqual(calls,[['navigate','chosen',layer],['create',kind,null,'chosen']]);
  }
});
test('notes restore contextual scope if an earlier visit used All',()=>{
  const {invoke,calls}=host({historyScope:'all'});
  assert.equal(invoke('history'),true);
  assert.deepEqual(calls,[['navigate','chosen','notes'],['scope','direct'],['create','history',null,'chosen']]);
});
test('read-only, stale, invalid and non-Structure actions cannot navigate or create',()=>{
  for(const [options,kind,id] of [[{writable:false},'project','chosen'],[{selectedId:'other'},'history','chosen'],[{selectedId:'missing'},'project','missing'],[{layer:'notes'},'history','chosen'],[{},'task','chosen']]){
    const {invoke,calls}=host(options);assert.equal(invoke(kind,id),false);assert.deepEqual(calls,[]);
  }
});
test('denied layer navigation never starts an editor',()=>{
  const {invoke,calls}=host({allow:false});
  assert.equal(invoke('history'),false);
  assert.deepEqual(calls,[['navigate','chosen','notes']]);
});
