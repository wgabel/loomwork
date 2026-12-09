import {LayoutPreferences} from '../application/layout-preferences.js';
export const layoutStorageKey=dataset=>'loomwork:layout:structure:v1:'+dataset;
export function loadLayout(storage,dataset){
  try{return new LayoutPreferences(JSON.parse(storage.getItem(layoutStorageKey(dataset))??'[]'));}
  catch{return new LayoutPreferences();}
}
export function saveLayout(storage,dataset,prefs){
  try{storage.setItem(layoutStorageKey(dataset),JSON.stringify(prefs.snapshot()));return true;}catch{return false;}
}
