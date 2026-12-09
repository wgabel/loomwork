import * as motionApi from '../src/canvas/camera-motion.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {CameraMotion,FOCUS_DURATION} from '../src/canvas/camera-motion.js';
import {organizationFocusCamera} from '../src/canvas/organization-focus.js';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {folderCamera,scrollForRow} from '../src/presentation/folder-geometry.js';

test('both maps share 320ms smooth camera motion, retargeting from current pose',()=>{
 const c=new Camera(),states=[],m=new CameraMotion(c,state=>states.push(state));
 m.start({x:100,y:80,scale:4},100);
 assert.equal(FOCUS_DURATION,320);assert.equal(m.advance(260),true);
 assert.equal(c.x,50);assert.equal(c.y,40);assert.equal(c.scale,2);
 const mid={...c};m.start({x:-10,y:30,scale:1},260);
 m.advance(260);assert.deepEqual({...c},mid);
 assert.equal(m.advance(580),false);assert.deepEqual({...c},{x:-10,y:30,scale:1});
 assert.deepEqual(states,['running','running','idle']);
});
test('reduced motion settles immediately, manual cancellation preserves pose',()=>{
 const c=new Camera(),m=new CameraMotion(c);
 m.start({x:50,y:10,scale:3},0,0);assert.equal(m.active,false);assert.equal(c.scale,3);
 m.start({x:100,y:50,scale:6},100);m.advance(180);m.cancel();const pose={...c};
 m.advance(420);assert.deepEqual({...c},pose);
});
test('organization focus centers every node kind without changing hierarchy or colors',()=>{
 const w=new Workspace(createPartnerDemo());w.expandAll();
 const s=project(w,'radial'),c=new Camera();c.scale=.3;
 for(const id of ['company','d-0','d-0-t-0','p-0','ext-studio']){
   const n=s.byId.get(id),target=organizationFocusCamera(n,800,600,c);
   assert.ok(target.scale>c.scale);const p=target.worldToScreen(n.x,n.y);
   assert.ok(Math.abs(p.x-370)<1e-8&&Math.abs(p.y-300)<1e-8);
 }
 assert.equal(w.selectedId,'company');assert.deepEqual(w.visibleRoots,w.organization.rootIds);assert.equal(w.isCollapsed('d-0-t-0'),false);
 const table=project(w,'folder'),n=table.byId.get('d-0-t-0'),row=table.nodes.indexOf(n);
 const scroll=scrollForRow(row,0,72,36,table.nodes.length),target=folderCamera(36,scroll);
 assert.equal(target.x,0);assert.equal(target.scale,1);
 assert.ok(target.worldToScreen(n.x,n.y).y>=36&&target.worldToScreen(n.x,n.y).y<=108);
});

test('focus and morph share pose interpolation with independent cameras',()=>{
 assert.equal(typeof motionApi.interpolateCameraPose,'function','shared pose interpolation must exist');
 const a=new Camera(),b=new Camera(),from={x:10,y:-30,scale:.25},target={x:90,y:50,scale:4};
 motionApi.interpolateCameraPose(a,from,target,0);
 assert.deepEqual({...a},from);
 motionApi.interpolateCameraPose(a,from,target,.5);
 assert.deepEqual({...a},{x:50,y:10,scale:1});
 assert.deepEqual({...b},{x:0,y:0,scale:1});
 motionApi.interpolateCameraPose(a,from,target,1);
 assert.deepEqual({...a},target);
 assert.deepEqual(from,{x:10,y:-30,scale:.25});
 assert.deepEqual(target,{x:90,y:50,scale:4});
 const motion=new CameraMotion(b);Object.assign(b,from);
 motion.start(target,0);motion.advance(160);
 motionApi.interpolateCameraPose(a,from,target,.5);
 assert.deepEqual({...b},{...a});
});

test('organization detail camera uses only marker and viewport inputs',()=>{
 assert.equal(organizationFocusCamera.length,4,'detail camera must not require an unused scene argument');
});

test('bounded Structure camera timing survives stalls and background reset',()=>{
 const c=new Camera(),m=new CameraMotion(c,()=>{},{bounded:true});
 m.start({x:1000,y:0,scale:2},0);
 m.advance(16.7);const before=c.x;
 m.advance(2016.7);assert.ok(m.active);assert.ok(c.x>before&&c.x<250);
 const displayed={...c};m.resetClock();m.advance(32016.7);assert.deepEqual({...c},displayed);
 for(let i=1;i<=100&&m.active;i++)m.advance(32016.7+i*16.7);
 assert.deepEqual({...c},{x:1000,y:0,scale:2});assert.equal(m.active,false);
 m.start({x:0,y:0,scale:1},40000);m.finishImmediately();assert.equal(m.active,false);assert.equal(c.x,0);
});
