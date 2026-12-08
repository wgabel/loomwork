import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname,resolve,relative,isAbsolute} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const port=Number(process.env.PORT??4173);
createServer(async(req,res)=>{
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    const rel=relative(root,path);
    if(rel.startsWith('..')||isAbsolute(rel)||!(rel==='index.html'||rel.startsWith('src/')||rel.startsWith('src\\'))||!Object.hasOwn(mime,extname(path))) {res.writeHead(404);res.end('Not found');return;}
    const contents=await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)],'X-Content-Type-Options':'nosniff'});
    res.end(contents);
  } catch {res.writeHead(404);res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Loomwork: http://localhost:'+port));
