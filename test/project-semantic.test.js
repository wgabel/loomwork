import test from 'node:test';
import assert from 'node:assert/strict';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
import {buildProjectMap} from '../src/canvas/atlas-layout.js';
import {Camera} from '../src/canvas/camera.js';
import {labelCandidates,labelObstacles,packLabels} from '../src/canvas/labels.js';
import {LabelMotion} from '../src/canvas/label-motion.js';
import {drawAtlas} from '../src/canvas/atlas-renderer.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {projectRegionAt} from '../src/canvas/project-block-renderer.js';

const org=createPartnerDemo(),scene=buildProjectMap(org,org.work.projects);
const candidates=(id,scale,selected=null)=>{
  const n=scene.byId.get(id),c=new Camera();c.scale=scale;c.center(n.x,n.y,800,600);
  return labelCandidates([n],c,selected,800,600);
};

test('projection carries actual owner and assignee names without inventing participants',()=>{
  assert.equal(scene.byId.get('demo-project').ownerName,'Engineering');
  assert.equal(scene.byId.get('demo-work-1').assigneeName,'Engineering 1');
  assert.equal(scene.byId.get('demo-work-3').assigneeName,'Project team');
  assert.equal(scene.byId.get('demo-work-3').blocked,true);
  assert.deepEqual(scene.nodes,buildProjectMap(org,org.work.projects).nodes);
});
test('project names are eligible at overview scale; progress and owner disclose by radius',()=>{
  assert.deepEqual(candidates('demo-project',.05)[0].details,[]);
  assert.deepEqual(candidates('demo-project',.6)[0].details,['1 of 3 tickets done']);
  assert.deepEqual(candidates('demo-project',1)[0].details,['1 of 3 tickets done','Owner: Engineering']);
});
test('ticket status is meaningful independently of color, selection and assignment',()=>{
  assert.equal(candidates('demo-work-1',.3).length,0);
  assert.deepEqual(candidates('demo-work-1',.3,'demo-work-1')[0].details,[]);
  assert.deepEqual(candidates('demo-work-1',2)[0].details,['Done']);
  assert.deepEqual(candidates('demo-work-2',2)[0].details,['In progress']);
  assert.deepEqual(candidates('demo-work-3',3)[0].details,['To do · Blocked','Assigned: Project team']);
});
test('project identities precede unselected ticket identities',()=>{
  const c=new Camera();c.scale=1;c.center(220,140,800,600);
  const items=scene.nodes.filter(n=>n.kind!=='structure').reverse();
  assert.equal(labelCandidates(items,c,null,800,600)[0].node.kind,'project');
  assert.equal(labelCandidates(items,c,'demo-work-1',800,600)[0].node.id,'demo-work-1');
});
test('project marker exclusions match the capped rendered geometry and ticket blocking outline',()=>{
  const c=new Camera();c.scale=6;
  const p=scene.byId.get('demo-project'),n=scene.byId.get('demo-work-3');
  const box=labelObstacles([p,n],c,null);
  assert.equal(box[0].right-box[0].left,104);
  assert.equal(box[1].right-box[1].left,104);
  const selected=labelObstacles([n],c,n.id)[0];
  assert.equal(selected.right-selected.left,110);
});
test('shared packing preserves full geometry and yields to reserved controls',()=>{
  const n=scene.byId.get('demo-work-3'),c=new Camera();c.scale=3;c.center(n.x,n.y,420,500);
  const reserved=[{left:220,top:0,right:320,bottom:500}];
  const result=packLabels(labelCandidates([n],c,n.id,320,500),320,500,s=>s.length*7,{reserved,obstacles:labelObstacles([n],c,n.id)});
  assert.equal(result.length,1);
  assert.ok(result[0].lines.every(line=>line.box.right<=220));
  assert.equal(n.x,scene.byId.get(n.id).x);
});
test('actual project draw uses shared fonts, readable status and motion state',()=>{
  const rows=[],ctx={font:'',globalAlpha:1,measureText:s=>({width:Array.from(s).length*6}),fillText(...args){rows.push({text:args[0],font:this.font,alpha:this.globalAlpha,args:args.length});}};
  for(const name of ['setTransform','fillRect','beginPath','moveTo','lineTo','stroke','fill','arc','setLineDash','strokeRect','closePath','roundRect'])ctx[name]=()=>{};
  const theme={background:'#10151e',edge:'#40516a',label:'#cbd5e1',muted:'#9aa8bb',selection:'#8eafff',font:'12px system-ui',identityFont:'14px system-ui',detailFont:'12px system-ui'};
  const n=scene.byId.get('demo-work-3'),c=new Camera();c.scale=3;c.center(n.x,n.y,800,600);
  const motion=new LabelMotion(),index=new SpatialIndex(scene.nodes);
  drawAtlas(ctx,scene,index,c,n.id,800,600,1,theme,'projects',{motion,now:0});
  assert.ok(rows.some(row=>row.text==='To do · Blocked'&&row.font===theme.detailFont&&row.args===3));
  assert.ok(rows.some(row=>row.text==='Assigned: Project team'&&row.alpha<1));
  assert.ok(rows.some(row=>row.font===theme.identityFont&&row.args===3&&row.text.includes('Validate vendor')));
  assert.equal(motion.active,true);
  rows.length=0;
  drawAtlas(ctx,scene,index,c,n.id,800,600,1,theme,'projects',{motion,now:20,reducedMotion:true});
  assert.ok(rows.some(row=>row.text==='Assigned: Project team'&&row.alpha===1));
  assert.equal(motion.active,false);
});

test('compact blocks contain vertical tasks, keep all IDs and progress, and collapse without changing earlier landmarks',()=>{
  const project=scene.byId.get('demo-project'),tasks=scene.nodes.filter(n=>n.kind==='ticket');
  assert.ok(tasks.every(t=>t.x===project.x&&t.y>project.y));
  for(let i=1;i<tasks.length;i++)assert.ok(tasks[i].y-tasks[i-1].y>=tasks[i].boxHeight);
  const compact=buildProjectMap(org,org.work.projects,{collapsed:new Set([project.id])});
  assert.deepEqual(compact.nodes.map(n=>n.id),scene.nodes.map(n=>n.id));
  const header=compact.byId.get(project.id);
  assert.equal(header.done,project.done);assert.equal(header.total,project.total);
  assert.equal(header.collapsed,true);
  assert.ok(tasks.every(t=>compact.byId.get(t.id).opacity===0&&compact.byId.get(t.id).y===header.y));
  assert.ok(compact.bounds.maxY<scene.bounds.maxY);
});
test('painted project header exposes a chevron, colored identity pills and progress; hidden rows are not interactive',()=>{
  const compact=buildProjectMap(org,org.work.projects,{collapsed:new Set(['demo-project'])}),camera=new Camera();
  camera.center(compact.byId.get('demo-project').x,compact.byId.get('demo-project').y,1000,600);
  const regions=[],rounds=[],fills=[],ctx={font:'',measureText:s=>({width:s.length*6}),fillText(){},roundRect(x,y,w,h,r){rounds.push({x,y,w,h,r});},fillRect(x,y,w,h){fills.push({x,y,w,h,color:this.fillStyle});}};
  for(const name of ['setTransform','beginPath','moveTo','lineTo','stroke','fill','arc','setLineDash','strokeRect','closePath'])ctx[name]=()=>{};
  const theme={background:'#10151e',edge:'#40516a',label:'#cbd5e1',muted:'#9aa8bb',selection:'#8eafff',font:'12px system-ui',identityFont:'14px system-ui'};
  drawAtlas(ctx,compact,new SpatialIndex(compact.nodes),camera,null,1000,600,1,theme,'projects',{now:0,resolveProjectRegions:r=>regions.push(...r)});
  const chevron=regions.find(r=>r.id==='demo-project'&&r.action==='toggle');
  assert.ok(chevron);
  assert.equal(projectRegionAt(regions,{x:(chevron.box.left+chevron.box.right)/2,y:(chevron.box.top+chevron.box.bottom)/2}).action,'toggle');
  assert.ok(regions.some(r=>r.action==='owner'));
  assert.ok(!regions.some(r=>r.id.startsWith('demo-work')));
  assert.ok(rounds.some(r=>r.r===r.h/2&&r.w>r.h));
  const bars=fills.filter(r=>r.h===4);
  assert.equal(bars.length,2);
  assert.ok(Math.abs(bars[1].w/bars[0].w-1/3)<1e-8);
});
