import {LayoutPreferences} from '../application/layout-preferences.js';
export const layoutStorageKey=(dataset,view='radial')=>'loomwork:layout:'+(view==='cluster'?'cluster':'structure')+':v1:'+dataset;
export function loadLayout(storage,dataset,view='radial'){
  try{return new LayoutPreferences(JSON.parse(storage.getItem(layoutStorageKey(dataset,view))??'[]'));}
  catch{return new LayoutPreferences();}
}
export function saveLayout(storage,dataset,prefs,view='radial'){
  try{storage.setItem(layoutStorageKey(dataset,view),JSON.stringify(prefs.snapshot()));return true;}catch{return false;}
}
