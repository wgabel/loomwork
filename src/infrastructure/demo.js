import { Organization } from '../domain/organization.js';

const departments = ['Engineering','Product','Design','Operations','Finance','People','Sales','Security','Support','Research','Marketing','Legal','Data','Infrastructure','Quality','Strategy'];
const first = ['Alex','Morgan','Sam','Taylor','Jordan','Casey','Jamie','Avery','Riley','Cameron','Drew','Quinn','Robin','Charlie','Blake','Emery'];
const last = ['Chen','Nowak','Rivera','Patel','Kim','Smith','Brown','Singh','Kowalski','Garcia','Martin','Ivanov','Wilson','Tan','Park','Müller'];

/** Deterministic data adapter. No real employee information. */
export function createDemo(departmentCount = 8, teamCount = 8, peopleCount = 16) {
  for (const value of [departmentCount,teamCount,peopleCount]) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid demo size');
  }
  const records = [{id:'company',name:'Loomwork Company',parentId:null}];
  let person = 0;
  for (let d=0; d<departmentCount; d++) {
    const department = 'd-'+d;
    const name = departments[d % departments.length] + (d >= departments.length ? ' '+(d+1) : '');
    records.push({id:department,name,parentId:'company'});
    for (let t=0; t<teamCount; t++) {
      const team = department+'-t-'+t;
      records.push({id:team,name:name+' '+(t+1),parentId:department});
      for (let p=0; p<peopleCount; p++) {
        const i = person++;
        records.push({id:'p-'+i,name:first[i%first.length]+' '+last[Math.floor(i/first.length)%last.length]+' · '+(i+1),parentId:team});
      }
    }
  }
  return new Organization(records);
}

/** Optional multi-company fixture; illustrative names, identical generic records. */
export function createPartnerDemo(){
  const records=Array.from(createDemo(3,3,6).values()),links=[];
  for(const [id,name,internalId] of [['ext-studio','Northstar Studio','d-1'],['ext-systems','Harbor Systems','d-0-t-0']]){
    records.push({id,name,parentId:null});
    records.push({id:id+'-d',name:'Delivery',parentId:id});
    records.push({id:id+'-t',name:'Project team',parentId:id+'-d'});
    for(let p=0;p<3;p++)records.push({id:id+'-p'+p,name:first[p]+' '+last[p],parentId:id+'-t'});
    links.push({id:id+'-link',externalId:id,internalId});
  }
  return new Organization(records,links,{projects:[{id:'demo-project',title:'Platform migration',ownerId:'d-0'}],items:[
    {id:'demo-work-1',title:'Review integration requirements',projectId:'demo-project',assigneeId:'d-0-t-0',status:'done'},
    {id:'demo-work-2',title:'Prepare delivery assets',projectId:'demo-project',assigneeId:'ext-studio-t',status:'in-progress',dependsOn:['demo-work-1']},
    {id:'demo-work-3',title:'Validate vendor integration',projectId:'demo-project',assigneeId:'ext-systems-t',status:'todo',dependsOn:['demo-work-2']}
  ]});
}

/** Read-only example using the same node, project and journal records as a saved workspace. */
export function createWorkDemo(){
  const nodes=Array.from(createDemo(3,2,2).values());
  const projects=[],items=[],history=[];
  function project(id,title,ownerId,tasks,notes){
    projects.push({id,title,ownerId});
    for(const [index,[task,status]] of tasks.entries()){
      items.push({id:id+'-task-'+index,title:task,status,projectId:id,assigneeId:ownerId});
    }
    for(const [day,subject,content] of notes){
      history.push({id:id+'-note-'+day,title:subject,content,kind:'note',
        timestamp:'2026-12-'+day+'T10:00:00Z',
        references:[{type:'node',id:ownerId},{type:'project',id}]});
    }
  }
  project('search','Search improvements','d-0',[
    ['Review missed searches','done'],['Add synonyms','in-progress'],['Repeat search tests','todo']
  ],[
    ['07','Search misses common terms','Readers searched for “receipt” but the help center only indexed “invoice”. Add both terms to the billing articles.'],
    ['14','Billing searches improved','Both terms now return the billing guide first. Check plural forms before releasing the change.']
  ]);
  project('export','Offline reports','d-0-t-1',[
    ['Build CSV export','done'],['Check spreadsheet compatibility','done']
  ],[
    ['08','Spreadsheet check passed','The exported report preserved accented names and leading zeros in account codes when opened in Excel.']
  ]);
  project('welcome','First workspace tour','d-1',[
    ['Observe first sessions','done'],['Test a shorter tour','in-progress']
  ],[
    ['09','People skipped the tour','Four of five testers closed the introduction before creating a project. Try showing one hint after they name their workspace.'],
    ['15','One hint was enough','All five testers created a project without help. Two still expected to find notes inside the project menu.']
  ]);
  project('feedback','Feedback inbox','d-1-t-0',[
    ['Group recent requests','in-progress'],['Choose routing rules','todo']
  ],[
    ['10','Requests need context','The last three export requests came from different teams. Keep the originating workspace visible when grouping similar feedback.']
  ]);
  project('contrast','Chart accessibility','d-2',[
    ['Audit chart colors','done'],['Add pattern fills','done'],['Review print samples','todo']
  ],[
    ['11','Status colors look alike in print','The green and amber bars are nearly identical in grayscale. Try stripes for incomplete work.'],
    ['16','Print samples ready','The striped bars are clear on the office printer. Review the smaller chart labels at actual size before sign-off.']
  ]);
  return new Organization(nodes,[],{projects,items},history);
}
