import {performance} from 'node:perf_hooks';
import {createDemo} from '../src/infrastructure/demo.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {incrementalDisclosure} from '../src/canvas/incremental-disclosure.js';
import {createRelaxation} from '../src/canvas/local-relaxation.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

for(const view of ['radial','cluster'])for(const [d,t,p] of [[8,8,16],[16,16,40],[20,25,40]]) {
  const samples=[];
  let count;
  for(let i=0;i<7;i++){
    const start=performance.now();
    const org=createDemo(d,t,p);const model=performance.now();
    const workspace=new Workspace(org);workspace.expandAll();
    const scene=project(workspace,view);const layout=performance.now();
    const index=new SpatialIndex(scene.nodes);const indexed=performance.now();
    let hits=0;
    for(let q=0;q<100;q++) hits+=index.query({minX:q*10-500,minY:-500,maxX:q*10+500,maxY:500}).length;
    const end=performance.now();count=scene.nodes.length;
    if(i>1)samples.push({model:model-start,layout:layout-model,index:indexed-layout,queries:end-indexed,hits});
  }
  const median=key=>samples.map(s=>s[key]).sort((a,b)=>a-b)[2].toFixed(2);
  console.log(view+' | '+count+' nodes | median ms: model '+median('model')+', workspace+layout '+median('layout')+', index '+median('index')+', 100 queries '+median('queries'));
}

// Headless solver comparison; this measures preparation plus executed
// simulation ticks, not wall-clock animation duration or browser frame cost.
for(const name of ['free','collision','pinned','dense','nested','chain','1000','10000']){
 const f=fixture(name==='chain'?'collision':name);
 if(name==='chain')f.records.push({...f.records[2],id:'chain',x:152,y:0,radius:12});
 const before=sceneFor(f,false),target=sceneFor(f,true);
 for(const solver of ['incremental','relaxation']){
  const samples=[];let result,status,steps,woken,residual;
  for(let i=0;i<5;i++){
   const start=performance.now();
   if(solver==='incremental'){
    result=incrementalDisclosure(before,target);
    status=result.disclosure.conflicts.length?'unresolved':'endpoint';steps=0;woken=result.disclosure.movedGroups;
   }else{
    const session=createRelaxation(before,target);
    while(session.status==='running')session.step(1/60);
    result=session.snapshot();status=session.status;steps=session.metrics.ticks;woken=session.metrics.wokenGroups;
   }
   if(i>1)samples.push(performance.now()-start);
  }
  const index=new SpatialIndex(result.nodes);residual=0;
  let moved=0,maxDisplacement=0;
  for(const n of result.nodes){
   const old=before.byId.get(n.id);
   if(old){const d=Math.hypot(n.x-old.x,n.y-old.y);if(d>1e-6)moved++;maxDisplacement=Math.max(maxDisplacement,d);}
   for(const other of index.query({minX:n.x,minY:n.y,maxX:n.x,maxY:n.y},n.radius+index.maxRadius+16)){
    if(n.id!==other.id)residual=Math.max(residual,n.radius+other.radius+16-Math.hypot(n.x-other.x,n.y-other.y));
   }
  }
  console.log('disclosure '+name+' | '+solver+' | '+status+' | '+steps+' ticks | '+woken+' groups | '+moved+' moved | max travel '+maxDisplacement.toFixed(2)+' | residual '+residual.toFixed(4)+' | median solve ms '+samples.sort((a,b)=>a-b)[1].toFixed(2));
 }
}
