import {performance} from 'node:perf_hooks';
import {createDemo} from '../src/infrastructure/demo.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {SpatialIndex} from '../src/canvas/spatial.js';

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
