import test from 'node:test';
import assert from 'node:assert/strict';
import {drawAtlas} from '../src/canvas/atlas-renderer.js';
import {paintNodeGlyph} from '../src/canvas/node-glyph.js';

function capture(node,kind='projects'){
  const paths=[],fills=[],strokes=[];
  let path=[];
  const ctx={
    setTransform(){},fillRect(){},setLineDash(){},measureText(s){return {width:s.length*7};},fillText(){},
    beginPath(){path=[];},moveTo(x,y){path.push(['M',x,y]);},lineTo(x,y){path.push(['L',x,y]);},
    arc(x,y,r){path.push(['A',x,y,r]);},closePath(){path.push(['Z']);},
    fill(){fills.push(path.slice());},stroke(){strokes.push(path.slice());},
    strokeRect(x,y,w,h){strokes.push([['rect',x,y,w,h]]);}
  };
  const n={id:'n',name:'Example',x:200,y:200,radius:12,color:'#64d8b0',record:{status:'todo',time:'09:00',body:'Example'},done:1,total:2,...node};
  const scene={nodes:[n],byId:new Map([[n.id,n]]),edges:[],first:0,last:0};
  const camera={scale:1,bounds:()=>({minX:0,maxX:400,minY:0,maxY:400}),worldToScreen:(x,y)=>({x,y})};
  const theme={background:'#10151e',edge:'#40516a',label:'#cbd5e1',muted:'#9aa8bb',font:'12px system-ui'};
  if(kind==='projects')paintNodeGlyph(ctx,n,n.x,n.y,n.radius,theme);
  else drawAtlas(ctx,scene,{query:()=>[n]},camera,null,400,400,1,theme,kind,{now:0});
  return {fills,strokes};
}
test('project uses a filled diamond, not a circular progress marker',()=>{
  const {fills}=capture({kind:'project'});
  assert.ok(fills.some(p=>JSON.stringify(p)===JSON.stringify([['M',200,188],['L',212,200],['L',200,212],['L',188,200],['Z']])));
  assert.ok(!fills.some(p=>p.some(v=>v[0]==='A')));
});
test('structure keeps its circular silhouette',()=>{
  assert.ok(capture({kind:'structure'}).fills.some(p=>p.some(v=>v[0]==='A')));
});
test('open ticket has an outlined square and center dot',()=>{
  const {fills,strokes}=capture({kind:'ticket'});
  assert.ok(strokes.some(p=>p.some(v=>v[0]==='rect')));
  assert.ok(fills.some(p=>p.some(v=>v[0]==='A')));
});
test('history entries use a closed folded page and a fold stroke',()=>{
  for(const kind of ['note','meeting','decision']){
    const {fills,strokes}=capture({kind},'notes');
    assert.ok(fills.some(p=>p.length===6&&p.at(-1)[0]==='Z'),kind);
    assert.ok(strokes.some(p=>p.length===3&&p[0][0]==='M'&&p[1][0]==='L'&&p[2][0]==='L'),kind);
  }
});
