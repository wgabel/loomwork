import {parseArgs} from 'node:util';
import {randomUUID} from 'node:crypto';
import {OrganizationClient} from '../src/application/organization-client.js';

const help=`Loomwork CLI (run npm start in another terminal)
  npm run cli -- list
  npm run cli -- add --kind person --parent d-0-t-0 --name "Alex Example"
  npm run cli -- add --kind department --parent company --name "Engineering"
  npm run cli -- rename --id ENTITY --name "New name"
  npm run cli -- move --id ENTITY --parent NEW_PARENT
Options: --url http://127.0.0.1:4173, --id (optional for add).
Output is JSON; failures use stderr and nonzero exit status.`;
try{
  const {values,positionals}=parseArgs({allowPositionals:true,options:{help:{type:'boolean'},url:{type:'string',default:process.env.LOOMWORK_URL??'http://127.0.0.1:4173'},id:{type:'string'},kind:{type:'string'},parent:{type:'string'},name:{type:'string'}}});
  const [type,...extra]=positionals;
  if(values.help||!type){console.log(help);}
  else{
    if(extra.length||!['list','add','rename','move'].includes(type))throw new Error('Unknown command; use --help');
    const client=new OrganizationClient(values.url);
    const snapshot=await client.snapshot();
    if(type==='list')console.log(JSON.stringify(snapshot,null,2));
    else{
      const id=values.id??(type==='add'?randomUUID():undefined);
      const result=await client.execute({type,id,kind:values.kind,parentId:values.parent,name:values.name},snapshot.revision);
      console.log(JSON.stringify({revision:result.revision,entity:result.records.find(n=>n.id===id)},null,2));
    }
  }
}catch(error){console.error(error.message);process.exitCode=1;}
