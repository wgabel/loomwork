import {mkdir,rm,cp,readFile,writeFile} from 'node:fs/promises';
const out=new URL('../dist/',import.meta.url);
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
await writeFile(new URL('index.html',out),html.replace('<html lang="en">','<html lang="en" data-hosting="static">'));
await cp(new URL('../src/',import.meta.url),new URL('src/',out),{recursive:true,filter:source=>!source.endsWith('sqlite-workspace.js')});
await writeFile(new URL('.nojekyll',out),'');
