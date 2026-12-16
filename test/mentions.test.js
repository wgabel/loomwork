import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {applyCommand} from '../src/application/commands.js';
import {mentionChoices,mentionToken} from '../src/application/mentions.js';
import {SqliteWorkspace} from '../src/infrastructure/sqlite-workspace.js';

test('dotted handles preserve identity and distinguish duplicate names',()=>{
  const org=new Organization([{id:'a',name:'Team',parentId:null},...['b','c'].map(id=>({id,name:'John Smith',parentId:'a'}))]);
  assert.equal(mentionToken('mail@example.org'),null);
  assert.equal(mentionToken('Ask @john.s'),'@john.s');
  assert.deepEqual(mentionChoices(org,'@John.S','b').map(x=>x.id),['c']);
  assert.equal(mentionChoices(org,'@john.smith').length,2);
  const rename={type:'rename',name:'Team',id:'a'};
  for(const ids of [['a'],['unknown'],['b','b']])assert.throws(()=>applyCommand(org,{...rename,mentionIds:ids}));
});
test('mentions survive storage and renames and can be removed independently',()=>{
  const db=new SqliteWorkspace(':memory:');
  try{
    const {records:[a,b]}=db.snapshot();
    const run=command=>db.execute(command,db.snapshot().revision);
    const edit={type:'rename',id:a.id,name:a.name};
    run({...edit,mentionIds:[b.id]});
    run({type:'rename',id:b.id,name:'Renamed'});
    assert.ok(db.snapshot().relationships.some(l=>l.kind==='mention'&&l.externalId===a.id&&l.internalId===b.id));
    run({...edit,mentionIds:[]});
    assert.ok(!db.snapshot().relationships.some(l=>l.kind==='mention'));
  }finally{db.close();}
});

import {addMentionReference} from '../src/application/mentions.js';
import {historyInContext} from '../src/application/atlas-query.js';

test('note mentions retain original context without duplicating references',()=>{
  const org=new Organization([{id:'a',name:'Team',parentId:null},{id:'b',name:'John Smith',parentId:'a'}]);
  const references=[{type:'node',id:'a'}];
  assert.ok(addMentionReference(references,'b'));
  assert.equal(addMentionReference(references,'b'),false);
  const saved=applyCommand(org,{type:'history-add',id:'n',title:'Review',content:'Ask @john.smith',timestamp:'2026-12-16T12:00:00.000Z',references});
  for(const ref of references)assert.equal(historyInContext(saved,ref,'direct')[0].id,'n');
  const removed=applyCommand(saved,{type:'node-remove',id:'b'});
  assert.deepEqual(removed.history.get('n').references,[references[0]]);
});
