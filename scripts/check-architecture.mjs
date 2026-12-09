import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {resolve,relative,sep,posix} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {SourceTextModule} from 'node:vm';
import {isBuiltin} from 'node:module';

// Parse, never link or evaluate, repository modules. The VM parser is only
// used by this Node 22 tooling process, not by the browser or server.
const root=resolve(process.argv[2]??fileURLToPath(new URL('../',import.meta.url)));
const slash=path=>path.split(sep).join('/');
function modules(dir){
  if(!existsSync(dir))return [];
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const file=resolve(dir,entry.name);
    if(entry.isDirectory())return modules(file);
    return entry.isFile()&&/\.(?:js|mjs)$/.test(entry.name)?[slash(relative(root,file))]:[];
  });
}
const files=['src','scripts','test'].flatMap(dir=>modules(resolve(root,dir))).sort();
const known=new Set(files),graph=new Map(files.map(file=>[file,[]]));
const edges=[],violations=[];
const layer=file=>file.startsWith('src/')?file.split('/')[1]:null;
const allowed={
  domain:new Set(['domain']),
  application:new Set(['domain','application']),
  infrastructure:new Set(['domain','application','infrastructure'])
};
function violation(code,details){violations.push({code,...details});}
for(const from of files){
  let requests;
  try{
    const parsed=new SourceTextModule(readFileSync(resolve(root,from),'utf8'),{identifier:from});
    requests=parsed.dependencySpecifiers;
  }catch(error){violation('parse',{from,message:error.message});continue;}
  for(const specifier of requests){
    const local=specifier.startsWith('./')||specifier.startsWith('../');
    let to=specifier;
    if(local){
      try{to=slash(relative(root,fileURLToPath(new URL(specifier,pathToFileURL(resolve(root,from))))));}
      catch(error){violation('missing',{from,to:specifier,message:error.message});continue;}
    }
    const edge={from,to,specifier,external:!local};
    edges.push(edge);
    if(local){
      if(known.has(to))graph.get(from).push(to);
      else violation('missing',{from,to,specifier});
    }
    const owner=layer(from),policy=allowed[owner];
    if(policy&&!(local?policy.has(layer(to)):owner==='infrastructure'&&isBuiltin(specifier)))
      violation('boundary',{from,to,allowed:[...policy]});
  }
}

// A back edge identifies a concrete circular dependency path.
const visited=new Set(),active=new Set(),stack=[];
function visit(file){
  if(visited.has(file))return;
  active.add(file);stack.push(file);
  for(const next of graph.get(file)){
    if(active.has(next))violation('cycle',{path:[...stack.slice(stack.indexOf(next)),next]});
    else if(!visited.has(next))visit(next);
  }
  stack.pop();active.delete(file);visited.add(file);
}
for(const file of files)visit(file);

function reachable(entries){
  const seen=new Set(),pending=[...entries];
  while(pending.length){
    const file=pending.pop();
    if(seen.has(file)||!known.has(file))continue;
    seen.add(file);
    for(const next of graph.get(file))pending.push(next);
  }
  return [...seen].sort();
}
const entrypoints=['src/main.js','scripts/serve.mjs','scripts/cli.mjs'];
for(const from of entrypoints)if(!known.has(from))violation('entrypoint',{from});
const browser=reachable([entrypoints[0]]),server=reachable([entrypoints[1]]),cli=reachable([entrypoints[2]]);
const browserSet=new Set(browser);
for(const edge of edges)if(browserSet.has(edge.from)&&edge.external)
  violation('browser-external',{from:edge.from,to:edge.to});
if(browserSet.has('src/infrastructure/sqlite-workspace.js'))
  violation('browser-node-storage',{to:'src/infrastructure/sqlite-workspace.js'});
const runtime=new Set([...browser,...server,...cli]);
const tooling=new Set(reachable(files.filter(file=>file.startsWith('test/')||file.startsWith('scripts/')&&!entrypoints.includes(file))));
const source=files.filter(file=>file.startsWith('src/'));
const toolingOnly=source.filter(file=>!runtime.has(file)&&tooling.has(file));
const unreferenced=source.filter(file=>!runtime.has(file)&&!tooling.has(file));
const counts={modules:files.length,source:source.length,staticEdges:edges.length,browser:browser.length,server:server.length,cli:cli.length};
console.log(JSON.stringify({counts,entrypoints,browser,server,cli,toolingOnly,unreferenced,edges,violations}));
if(violations.length)process.exitCode=1;
