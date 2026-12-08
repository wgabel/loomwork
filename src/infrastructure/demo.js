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
