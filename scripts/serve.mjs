import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname,resolve,relative,isAbsolute} from 'node:path';
import {SqliteWorkspace} from '../src/infrastructure/sqlite-workspace.js';
import {RevisionConflict} from '../src/application/workspace-state.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=resolve(process.env.LOOMWORK_DATA??resolve(root,'.loomwork/workspace.sqlite'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const port=Number(process.env.PORT??4173);
const workspace=new SqliteWorkspace(file);
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new Error('JSON request required');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>24*1024*1024)throw new Error('Request too large');chunks.push(chunk);}
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(size>16384&&!input?.command?.attachments?.length)throw new Error('Request too large');
  return input;
}
createServer(async(req,res)=>{
  try {
    const requestUrl=new URL(req.url,'http://localhost');
    const pathname=decodeURIComponent(requestUrl.pathname);
    if(pathname==='/api/organization'&&req.method==='GET'){json(res,200,workspace.snapshot());return;}
    if(pathname==='/api/organization/image'&&req.method==='GET'){
      const note=requestUrl.searchParams.get('note'),id=requestUrl.searchParams.get('image');
      const image=note&&id?workspace.getImage(note,id):null;
      if(!image){json(res,404,{error:'Image not found'});return;}
      res.writeHead(200,{'Content-Type':image.mime,'Content-Length':image.bytes.byteLength,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(image.bytes);return;
    }
    if(pathname==='/api/organization/commands'&&req.method==='POST'){
      const input=await body(req);
      json(res,200,workspace.execute(input.command,input.revision));return;
    }
    if(pathname.startsWith('/api/')){json(res,404,{error:'Unknown API route'});return;}
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    const rel=relative(root,path);
    if(rel.startsWith('..')||isAbsolute(rel)||!(rel==='index.html'||rel.startsWith('src/')||rel.startsWith('src\\'))||!Object.hasOwn(mime,extname(path))) {res.writeHead(404);res.end('Not found');return;}
    const contents=await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)],'X-Content-Type-Options':'nosniff'});
    res.end(contents);
  } catch(error) {
    if(req.url?.startsWith('/api/'))json(res,error instanceof RevisionConflict?409:400,{error:error.message});
    else{res.writeHead(404);res.end('Not found');}
  }
}).listen(port,'127.0.0.1',function(){console.log('Loomwork: http://127.0.0.1:'+this.address().port);});
