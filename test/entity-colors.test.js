import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';
import {organizationColor,projectColor,ticketColor} from '../src/presentation/entity-colors.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {buildProjectMap} from '../src/canvas/atlas-layout.js';
import {focusCamera} from '../src/canvas/atlas-focus.js';
import {Camera} from '../src/canvas/camera.js';

test('identity colors are stable across focus and projections, with editable inheritance',()=>{
 let org=createPartnerDemo();
 const old=organizationColor(org,'d-0-t-0');
 const w=new Workspace(org);w.expandAll();
 for(const kind of ['radial','folder'])assert.equal(project(w,kind).byId.get('d-0-t-0').color,old);
 w.focus('d-0-t-0');assert.equal(project(w,'radial').byId.get('d-0-t-0').color,old);
 org=applyCommand(org,{type:'set-color',id:'company',color:'#AB12CD'});
 assert.equal(organizationColor(org,'company'),'#ab12cd');
 assert.equal(organizationColor(org,'d-0-t-0'),'#ab12cd');
 org=applyCommand(org,{type:'set-color',id:'d-0-t-0',color:'#109876'});
 assert.equal(organizationColor(org,'p-0'),'#109876');
 org=applyCommand(org,{type:'set-color',id:'d-0-t-0',color:null});
 assert.equal(organizationColor(org,'p-0'),'#ab12cd');
 assert.equal(organizationColor(org,'ext-studio'),'#e5b763');
 assert.throws(()=>applyCommand(org,{type:'set-color',id:'company',color:'red'}),/hex color/);
 assert.throws(()=>applyCommand(org,{type:'set-color',id:'company'}),/required/);
 assert.throws(()=>applyCommand(org,{type:'set-color',id:'missing',color:'#ffffff'}),/Unknown entity/);
});
test('project and ticket colors persist, inherit, reset and do not change status',()=>{
 let org=createPartnerDemo();
 org=applyCommand(org,{type:'set-color',id:'demo-project',color:'#9155cc'});
 org=applyCommand(org,{type:'set-color',id:'demo-work-2',color:'#ffbb33'});
 assert.equal(projectColor(org.work.project('demo-project')),'#9155cc');
 assert.equal(ticketColor(org,org.work.item('demo-work-1')),'#9155cc');
 assert.equal(ticketColor(org,org.work.item('demo-work-2')),'#ffbb33');
 assert.equal(org.work.item('demo-work-2').status,'in-progress');
 const scene=buildProjectMap(org,org.work.projects);
 assert.equal(scene.byId.get('demo-project').color,'#9155cc');
 assert.equal(scene.byId.get('demo-work-2').color,'#ffbb33');
 org=new Organization([...org.values()],org.relationships,org.work.snapshot());
 assert.equal(org.work.item('demo-work-2').color,'#ffbb33');
 org=applyCommand(org,{type:'set-color',id:'demo-work-2',color:null});
 assert.equal(ticketColor(org,org.work.item('demo-work-2')),'#9155cc');
 assert.throws(()=>applyCommand(org,{type:'set-color',id:'demo-project',color:'transparent'}),/hex color/);
});
test('project focus fits tickets and ticket focus centers at detail scale',()=>{
 const org=createPartnerDemo(),scene=buildProjectMap(org,org.work.projects),camera=new Camera();
 camera.scale=.4;
 const width=800,height=600;
 const p=focusCamera(scene,scene.byId.get('demo-project'),width,height,camera);
 assert.ok(p.scale>camera.scale);
 for(const n of scene.nodes){const s=p.worldToScreen(n.x,n.y);assert.ok(s.x>0&&s.x<width-60&&s.y>0&&s.y<height);}
 const ticket=scene.byId.get('demo-work-2'),t=focusCamera(scene,ticket,width,height,p);
 assert.ok(t.scale>=2.4);
 const point=t.worldToScreen(ticket.x,ticket.y);assert.ok(Math.abs(point.x-(width-60)/2)<1e-8&&Math.abs(point.y-height/2)<1e-8);
});
