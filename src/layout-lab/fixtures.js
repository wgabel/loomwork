/** Deliberately controlled, synthetic geometry, independent of production
 * cold-layout algorithms. Nodes are in parent-before-child order. */
const node=(id,parentId,x,y,radius=10,pinned=false)=>({id,parentId,name:id,kind:'node',x,y,radius,pinned,root:parentId===null,color:id==='parent'?'#9db8ff':'#7088bf'});
export const scenarios=['free','collision','pinned','dense','nested','islands','1000','10000','playground'];
export function fixture(name,{count=3,angle=0,island=false}={}){
 const root=node('root',null,-150*Math.cos(angle),-150*Math.sin(angle),20),parent=node('parent','root',0,0,18);
 // The strict island scenarios use a genuinely unrelated distant island.
 // Legacy solvers retain their original controlled marker fixtures.
 const far=name==='10000'?6000:name==='1000'?2500:500;
 const records=[root,parent,node('distant',island?null:'root',island?far:350,island?far:500,12)];
 if(['collision','pinned','nested'].includes(name)){
  records.push(node('neighbor','root',64,0,12,name==='pinned'),node('neighbor-child','neighbor',110,0,8));
 }
 if(name==='islands'){
  // All individual marker pairs clear the preferred ring, but two
  // unrelated family reservations overlap its empty interior.
  records.push(node('neighbor','root',120,0,12),node('neighbor-child','neighbor',120,-65,8),node('neighbor-child-2','neighbor',120,65,8));
 }
 if(name==='playground'){
  records.push(node('neighbor','root',120,0,14),node('side','root',0,95,14));
  for(let i=0;i<4;i++){const a=i*Math.PI/2;records.push(node('root-leaf-'+i,'root',root.x+64*Math.cos(a),root.y+64*Math.sin(a),10));}
 }
 if(name==='dense'){
  for(let i=0;i<6;i++){const a=i*Math.PI/3;records.push(node('neighbor-'+i,'root',64*Math.cos(a),64*Math.sin(a),12));}
 }
 if(name==='1000'||name==='10000'){
  const remaining=Number(name)-records.length;
  for(let i=0;i<remaining;i++)records.push(node('distant-'+i,island?'distant':'root',500+(i%100)*48,700+Math.floor(i/100)*48,8));
 }
 const entering=Array.from({length:count},(_,i)=>node('child-'+i,'parent',0,0,10));
 if(name==='playground'){
  entering.push(node('neighbor-child','neighbor',0,0,8),node('neighbor-extra-0','neighbor',0,0,10),node('neighbor-extra-1','neighbor',0,0,10),node('side-child-0','side',0,0,10),node('side-child-1','side',0,0,10));
 }
 if(name==='nested'||name==='playground')entering.push(node('grandchild-0','child-1',0,0,8),node('grandchild-1','child-1',0,0,8));
 return {records,entering};
}
/** Initial disclosure state is derived from visible containment, not names. */
export function initialExpanded(f){
 return new Set(f.records.filter(n=>n.parentId!==null).map(n=>n.parentId));
}
export function sceneFor(f,expanded){
 const all=[...f.records,...f.entering];
 const explicit=expanded instanceof Set;
 const visible=new Set();
 const nodes=(explicit?all.filter(n=>{
  const show=n.parentId===null||visible.has(n.parentId)&&expanded.has(n.parentId);
  if(show)visible.add(n.id);return show;
 }):[...f.records,...(expanded?f.entering:[])]).map(n=>({...n}));
 const byId=new Map(nodes.map(n=>[n.id,n])),counts=new Map(),shownCounts=new Map();
 for(const n of nodes)shownCounts.set(n.parentId,(shownCounts.get(n.parentId)??0)+1);
 for(const n of [...f.records,...f.entering])counts.set(n.parentId,(counts.get(n.parentId)??0)+1);
 for(const n of nodes){n.childCount=counts.get(n.id)??0;n.collapsed=n.childCount>(shownCounts.get(n.id)??0);n.depth=n.root?0:n.parentId==='root'?1:2;}
 const edges=nodes.filter(n=>n.parentId!==null).map(to=>{
  const from=byId.get(to.parentId);
  return {from,to,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)};
 });
 const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 for(const n of nodes){bounds.minX=Math.min(bounds.minX,n.x-n.radius);bounds.minY=Math.min(bounds.minY,n.y-n.radius);bounds.maxX=Math.max(bounds.maxX,n.x+n.radius);bounds.maxY=Math.max(bounds.maxY,n.y+n.radius);}
 return {nodes,byId,edges,bounds,relationships:[]};
}
