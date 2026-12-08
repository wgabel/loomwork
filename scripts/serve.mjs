import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {extname,resolve,relative,isAbsolute,dirname} from 'node:path';
import {Organization} from '../src/domain/organization.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=resolve(process.env.LOOMWORK_DATA??resolve(root,'.loomwork/organization.json'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const port=Number(process.env.PORT??4173);
let organization,revision;
if(existsSync(file)){
  const saved=JSON.parse(readFileSync(file,'utf8'));
  organization=new Organization(saved.records,saved.relationships??[],saved.work??{});revision=saved.revision;
}else{organization=createDemo(2,2,3);revision=0;}
function snapshot(org=organization,rev=revision){return {revision:rev,records:Array.from(org.values()),relationships:org.relationships,work:org.work.snapshot()};}
function persist(next,rev){
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file+'.tmp',JSON.stringify(snapshot(next,rev),null,2)+'\n',{mode:0o600});
  renameSync(file+'.tmp',file);
}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new Error('JSON request required');
  let value='';for await(const chunk of req){value+=chunk;if(Buffer.byteLength(value)>16384)throw new Error('Request too large');}
  return JSON.parse(value);
}
createServer(async(req,res)=>{
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(pathname==='/api/organization'&&req.method==='GET'){json(res,200,snapshot());return;}
    if(pathname==='/api/organization/commands'&&req.method==='POST'){
      const input=await body(req);
      if(input.revision!==revision){json(res,409,{error:'Revision conflict; reload and retry'});return;}
      const next=applyCommand(organization,input.command);
      persist(next,revision+1);organization=next;revision++;
      json(res,200,snapshot());return;
    }
    if(pathname.startsWith('/api/')){json(res,404,{error:'Unknown API route'});return;}
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    const rel=relative(root,path);
    if(rel.startsWith('..')||isAbsolute(rel)||!(rel==='index.html'||rel.startsWith('src/')||rel.startsWith('src\\'))||!Object.hasOwn(mime,extname(path))) {res.writeHead(404);res.end('Not found');return;}
    const contents=await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)],'X-Content-Type-Options':'nosniff'});
    res.end(contents);
  } catch(error) {
    if(req.url?.startsWith('/api/'))json(res,400,{error:error.message});
    else{res.writeHead(404);res.end('Not found');}
  }
}).listen(port,'127.0.0.1',function(){console.log('Loomwork: http://127.0.0.1:'+this.address().port);});
