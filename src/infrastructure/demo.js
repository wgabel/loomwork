import { Organization } from '../domain/organization.js';

const departments = ['Engineering','Product','Design','Operations','Finance','People','Sales','Security','Support','Research','Marketing','Legal','Data','Infrastructure','Quality','Strategy'];
const first = ['Alex','Morgan','Sam','Taylor','Jordan','Casey','Jamie','Avery','Riley','Cameron','Drew','Quinn','Robin','Charlie','Blake','Emery'];
const last = ['Chen','Nowak','Rivera','Patel','Kim','Smith','Brown','Singh','Kowalski','Garcia','Martin','Ivanov','Wilson','Tan','Park','Müller'];

/** Deterministic data adapter. No real employee information. */
export function createDemo(departmentCount = 8, teamCount = 8, peopleCount = 16) {
  for (const value of [departmentCount,teamCount,peopleCount]) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid demo size');
  }
  const records = [{id:'company',kind:'company',name:'Loomwork Company',parentId:null}];
  let person = 0;
  for (let d=0; d<departmentCount; d++) {
    const department = 'd-'+d;
    const name = departments[d % departments.length] + (d >= departments.length ? ' '+(d+1) : '');
    records.push({id:department,kind:'department',name,parentId:'company'});
    for (let t=0; t<teamCount; t++) {
      const team = department+'-t-'+t;
      records.push({id:team,kind:'team',name:name+' '+(t+1),parentId:department});
      for (let p=0; p<peopleCount; p++) {
        const i = person++;
        records.push({id:'p-'+i,kind:'person',name:first[i%first.length]+' '+last[Math.floor(i/first.length)%last.length]+' · '+(i+1),parentId:team});
      }
    }
  }
  return new Organization(records);
}

/** Optional multi-company fixture; existing datasets and IDs stay unchanged. */
export function createPartnerDemo(){
  const records=Array.from(createDemo(3,3,6).values()),links=[];
  for(const [id,name,type,internalId] of [['ext-studio','Northstar Studio','contractor','d-1'],['ext-systems','Harbor Systems','vendor','d-0-t-0']]){
    records.push({id,kind:'company',name,parentId:null,organizationType:type});
    records.push({id:id+'-d',kind:'department',name:'Delivery',parentId:id});
    records.push({id:id+'-t',kind:'team',name:'Project team',parentId:id+'-d'});
    for(let p=0;p<3;p++)records.push({id:id+'-p'+p,kind:'person',name:first[p]+' '+last[p],parentId:id+'-t'});
    links.push({id:id+'-link',externalId:id,internalId});
  }
  return new Organization(records,links,{projects:[{id:'demo-project',title:'Platform migration',ownerId:'d-0'}],items:[
    {id:'demo-work-1',title:'Review integration requirements',projectId:'demo-project',assigneeId:'d-0-t-0',status:'done'},
    {id:'demo-work-2',title:'Prepare delivery assets',projectId:'demo-project',assigneeId:'ext-studio-t',status:'in-progress',dependsOn:['demo-work-1']},
    {id:'demo-work-3',title:'Validate vendor integration',projectId:'demo-project',assigneeId:'ext-systems-t',status:'todo',dependsOn:['demo-work-2']}
  ]});
}
