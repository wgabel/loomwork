import {parseArgs} from 'node:util';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {workCommandTypes} from '../src/application/work-commands.js';
import {historyCommandTypes} from '../src/application/history-commands.js';
import {deletionCommandTypes} from '../src/application/deletion.js';
import {exportNote} from '../src/application/note-export.js';
import {OrganizationClient} from '../src/application/organization-client.js';

const help=`Loomwork CLI (run npm start in another terminal)
  npm run cli -- list
  npm run cli -- add --parent d-0-t-0 --name "Any child node"
  npm run cli -- add --name "Separate root"
  npm run cli -- rename --id NODE --name NAME --mentions '["TARGET_ID"]'
  npm run cli -- link --external OTHER_ROOT --internal PRIMARY_NODE
  npm run cli -- unlink --id LINK
  npm run cli -- project-add --title "Migration" --owner d-0
  npm run cli -- project-update --id PROJECT --participants '["NODE"]'
  npm run cli -- history-add --title "Meeting" --content "Notes" --references '[{"type":"node","id":"d-0"}]'
  npm run cli -- history-update --id NOTE --content "Revised notes"
  npm run cli -- history-add --title "Rich note" --document '{"version":1,"blocks":[{"type":"text","text":"Notes"}]}' --references '[{"type":"node","id":"d-0"}]'
  npm run cli -- history-update --id NOTE --document JSON --attachments-file attachments.json
  npm run cli -- history-image --id NOTE --image IMAGE --output screenshot.png
  npm run cli -- history-export --id NOTE --format html --output note.html
  npm run cli -- history-remove --id NOTE
  npm run cli -- work-remove --id ITEM
  npm run cli -- project-remove --id PROJECT
  npm run cli -- node-remove --id NODE
  npm run cli -- work-add --title "Review API" --project PROJECT --assignee d-0-t-0
  npm run cli -- work-update --id ITEM --status in-progress
  npm run cli -- dependency-add --id ITEM --dependency PREDECESSOR
  npm run cli -- dependency-remove --id ITEM --dependency PREDECESSOR
  npm run cli -- rename --id ENTITY --name "New name"
  npm run cli -- set-color --id ENTITY --color "#7398d1" (or inherit)
  npm run cli -- move --id ENTITY --parent NEW_PARENT
Options: --url http://127.0.0.1:4173, --id (optional for add).
Output is JSON; failures use stderr and nonzero exit status.`;
try{
  const {values,positionals}=parseArgs({allowPositionals:true,options:{help:{type:'boolean'},url:{type:'string',default:process.env.LOOMWORK_URL??'http://127.0.0.1:4173'},id:{type:'string'},mentions:{type:'string'},parent:{type:'string'},name:{type:'string'},external:{type:'string'},internal:{type:'string'},title:{type:'string'},owner:{type:'string'},project:{type:'string'},assignee:{type:'string'},status:{type:'string'},dependency:{type:'string'},color:{type:'string'},participants:{type:'string'},timestamp:{type:'string'},content:{type:'string'},document:{type:'string'},'attachments-file':{type:'string'},image:{type:'string'},format:{type:'string'},output:{type:'string'},kind:{type:'string'},references:{type:'string'}}});
  const [type,...extra]=positionals;
  if(values.help||!type){console.log(help);}
  else{
    if(extra.length||!['list','history-image','history-export','add','rename','move','link','unlink','set-color',...workCommandTypes,...historyCommandTypes,...deletionCommandTypes].includes(type))throw new Error('Unknown command; use --help');
    const client=new OrganizationClient(values.url);
    const snapshot=await client.snapshot();
    if(type==='list')console.log(JSON.stringify(snapshot,null,2));
    else if(type==='history-export'){
      if(!values.id||!values.output)throw new Error('history-export requires --id and --output');
      const entry=snapshot.history.find(note=>note.id===values.id);
      if(!entry)throw new Error('History entry not found');
      const result=await exportNote(entry,values.format??'html',(noteId,imageId)=>client.getImage(noteId,imageId));
      writeFileSync(values.output,result.text,{flag:'wx',encoding:'utf8'});
      console.log(JSON.stringify({mime:result.mime,byteLength:Buffer.byteLength(result.text),output:values.output}));
    }
    else if(type==='history-image'){
      if(!values.id||!values.image||!values.output)throw new Error('history-image requires --id, --image and --output');
      const image=await client.getImage(values.id,values.image);
      if(!image)throw new Error('Image not found');
      writeFileSync(values.output,image.bytes,{flag:'wx'});
      console.log(JSON.stringify({mime:image.mime,byteLength:image.bytes.byteLength,output:values.output}));
    }
    else{
      const id=values.id??(['add','link','project-add','work-add','history-add'].includes(type)?randomUUID():undefined);
      const result=await client.execute({type,id,parentId:type==='add'&&!values.parent?null:values.parent,name:values.name,mentionIds:values.mentions===undefined?undefined:JSON.parse(values.mentions),externalId:values.external,internalId:values.internal,title:values.title,ownerId:values.owner,projectId:values.project,assigneeId:values.assignee,status:values.status,dependencyId:values.dependency,color:values.color==='inherit'?null:values.color,participantIds:values.participants===undefined?undefined:JSON.parse(values.participants),timestamp:values.timestamp??(type==='history-add'?new Date().toISOString():undefined),content:values.content,document:values.document===undefined?undefined:JSON.parse(values.document),attachments:values['attachments-file']===undefined?undefined:JSON.parse(readFileSync(values['attachments-file'],'utf8')),kind:values.kind,references:values.references===undefined?undefined:JSON.parse(values.references)},snapshot.revision);
      console.log(JSON.stringify({revision:result.revision,entity:result.records.find(n=>n.id===id),relationship:result.relationships?.find(l=>l.id===id),project:result.work?.projects.find(p=>p.id===id),workItem:result.work?.items.find(i=>i.id===id),historyEntry:result.history?.find(n=>n.id===id)},null,2));
    }
  }
}catch(error){console.error(error.message);process.exitCode=1;}
