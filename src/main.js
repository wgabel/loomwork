import {createDemo} from './infrastructure/demo.js';
import {Workspace} from './application/workspace.js';
import {buildScene} from './canvas/layout.js';
import {SpatialIndex} from './canvas/spatial.js';
import {Camera} from './canvas/camera.js';
import {CanvasRenderer,visibleNode} from './canvas/renderer.js';
import {bindCanvas} from './canvas/interaction.js';

const byId=id=>document.getElementById(id);
const canvas=byId('canvas'), camera=new Camera(),renderer=new CanvasRenderer(canvas);
let workspace,scene,index,frame=0,width=1,height=1;
const button=(text,action,className='')=>{const el=document.createElement('button');el.type='button';el.textContent=text;el.className=className;el.addEventListener('click',action);return el;};
function invalidate() {
  if (frame) return;
  frame=requestAnimationFrame(()=>{
    frame=0;if(!scene)return;
    renderer.draw(scene,index,camera,workspace.selectedId);
    byId('zoom').textContent=Math.round(camera.scale*1000)/10+'%';
  });
}
function fit() { camera.fit(scene.bounds,width,height);invalidate(); }
function rebuild({refit=true}={}) {
  scene=buildScene(workspace); index=new SpatialIndex(scene.nodes);
  if (refit) fit(); else invalidate();
  updatePanels();
}
function select(id) { if(workspace.select(id)){updatePanels();invalidate();} }
function focus(id) { if(workspace.focus(id)) rebuild(); }
function reveal(id) { if(workspace.reveal(id)) {rebuild(); const n=scene.byId.get(id);if(n&&id!==workspace.focusId){camera.center(n.x,n.y,width,height);invalidate();}} }
function toggle(id) { if(workspace.toggle(id)) rebuild(); }
function updatePanels() {
  const org=workspace.organization;
  const node=org.get(workspace.selectedId);
  byId('scope').textContent=org.get(workspace.focusId).name;
  byId('counts').textContent=scene.nodes.length.toLocaleString()+' visible / '+org.size.toLocaleString()+' total nodes';
  const crumbs=org.pathTo(workspace.focusId).map((item,i)=>{const b=button('› '+item.name,()=>focus(item.id),'nav-item'+(item.id===workspace.focusId?' current':''));b.style.paddingLeft=(8+i*12)+'px';return b;});
  byId('breadcrumbs').replaceChildren(...crumbs);
  const heading=document.createElement('h2');heading.textContent=node.name;
  const subtitle=document.createElement('p');subtitle.textContent=node.kind+' · '+org.childrenOf(node.id).length+' direct children';
  const actions=document.createElement('div');actions.className='actions';
  if(node.kind!=='person') actions.append(button('Focus',()=>focus(node.id)));
  if(org.childrenOf(node.id).length) actions.append(button(workspace.isCollapsed(node.id)?'Expand':'Collapse',()=>toggle(node.id)));
  const children=document.createElement('div');children.className='children';
  for(const id of org.childrenOf(node.id).slice(0,100)) children.append(button(org.get(id).name,()=>scene.byId.has(id)?select(id):reveal(id),'nav-item'));
  if(org.childrenOf(node.id).length>100){const p=document.createElement('p');p.textContent='Use search for remaining children.';children.append(p);}
  byId('details').replaceChildren(heading,subtitle,actions,children);
}
function updateSearch() {
  const matches=workspace.search(byId('search').value);
  const items=matches.map(node=>{
    const b=button(node.name,()=>{reveal(node.id);byId('search').value='';updateSearch();},'result');
    const small=document.createElement('small');small.textContent=node.kind+' · '+workspace.organization.pathTo(node.id).slice(0,-1).map(n=>n.name).join(' / ');b.append(small);return b;
  });
  if(!items.length&&byId('search').value.trim()){const message=document.createElement('p');message.className='muted';message.textContent='No matches';items.push(message);}
  byId('results').replaceChildren(...items);
}
function loadDemo() {
  workspace=new Workspace(byId('dataset').value==='large'?createDemo(16,16,40):createDemo());
  byId('search').value='';updateSearch();rebuild();
}
function hit(point) {
  const p=camera.screenToWorld(point.x,point.y);
  return index.hit(p.x,p.y,3/camera.scale,n=>visibleNode(n,camera.scale));
}
bindCanvas(canvas,{camera,invalidate,pick:p=>{const n=hit(p);if(n)select(n.id);},focus:p=>{const n=hit(p);if(n)focus(n.id);}});
byId('dataset').addEventListener('change',loadDemo);
byId('search').addEventListener('input',updateSearch);
byId('root').addEventListener('click',()=>focus(workspace.organization.rootId));
byId('expand-all').addEventListener('click',()=>{workspace.expandAll();rebuild();});
byId('collapse-all').addEventListener('click',()=>{workspace.collapseTeams();rebuild();});
byId('fit').addEventListener('click',fit);
byId('zoom-in').addEventListener('click',()=>{camera.zoomAt(width/2,height/2,1.3);invalidate();});
byId('zoom-out').addEventListener('click',()=>{camera.zoomAt(width/2,height/2,1/1.3);invalidate();});
const resize=()=>{
  const rect=canvas.getBoundingClientRect();
  const first=width===1&&height===1;
  const center=camera.screenToWorld(width/2,height/2);
  width=Math.max(1,rect.width);height=Math.max(1,rect.height);
  renderer.resize(width,height,window.devicePixelRatio);
  if(scene){if(first)fit();else{camera.center(center.x,center.y,width,height);invalidate();}}
};
new ResizeObserver(resize).observe(canvas);
resize();loadDemo();
