import {Organization} from '../domain/organization.js';
import {Workspace} from '../application/workspace.js';
import {LayoutPreferences} from '../application/layout-preferences.js';
import {fixture,initialExpanded} from './fixtures.js';

/** Integration fixtures supply validated containment records and navigation
 * state, not synthetic marker coordinates, sizes, colors or edge geometry.
 * The pinned scenario supplies an explicit parent-relative manual anchor.
 * All other geometry must come from the normal Structure scene pipeline.
 */
export function createLaboratoryWorkspace(name){
 const source=fixture(name,{island:true});
 const records=[...source.records,...source.entering].map(({id,name,parentId})=>({id,name,parentId}));
 const org=new Organization(records);
 const pins=name==='pinned'?[{id:'neighbor',parentId:'root',anchor:{x:0,y:180}}]:[];
 const w=new Workspace(org,new LayoutPreferences(pins),new LayoutPreferences(pins));
 const expanded=initialExpanded(source);
 for(const n of org.values())if(org.childrenOf(n.id).length&&w.isCollapsed(n.id)===expanded.has(n.id))w.toggle(n.id);
 w.select('parent');
 return w;
}
