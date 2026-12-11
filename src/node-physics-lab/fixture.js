import {Organization} from '../domain/organization.js';
import {Workspace} from '../application/workspace.js';

/** Generic containment records, not solver-specific island coordinates. */
export function createPhysicsWorkspace(){
 const records=[
 ['root','Workspace',null],
 ['product','Product','root'],['engineering','Engineering','root'],
 ['operations','Operations','root'],['clients','Clients','root'],
 ['design','Design','product'],['roadmap','Roadmap','product'],['features','Features','product'],
 ['ux','UX','design'],['visual','Visuals','design'],['research','Research','design'],
 ['frontend','Frontend','engineering'],['backend','Backend','engineering'],['testing','Testing','engineering'],
 ['api','API','backend'],['database','Database','backend'],['auth','Auth','backend'],
 ['infra','Infrastructure','operations'],['delivery','Delivery','operations'],['monitor','Monitoring','operations'],
 ['alpha','Alpha','clients'],['beta','Beta','clients'],['gamma','Gamma','clients']
 ].map(([id,name,parentId])=>({id,name,parentId}));
 const workspace=new Workspace(new Organization(records));
 workspace.toggle('operations');workspace.toggle('clients');
 workspace.select('product');
 return workspace;
}
