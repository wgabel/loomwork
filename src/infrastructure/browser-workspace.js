import {Organization} from '../domain/organization.js';
import {applyCommand} from '../application/commands.js';
import {createDemo} from './demo.js';

/** Static-site adapter. Same command contract; storage is local to this browser. */
export const WORKSPACE_STORAGE_KEY='loomwork:structure:v1';
export class BrowserWorkspace {
  constructor(storage,key=WORKSPACE_STORAGE_KEY){this.storage=storage;this.key=key;}
  async snapshot(){
    const saved=this.storage.getItem(this.key);
    if(saved){
      const data=JSON.parse(saved);
      const org=new Organization(data.records,data.relationships??[],data.work??{});return {revision:data.revision,records:Array.from(org.values()),relationships:org.relationships,work:org.work.snapshot()};
    }
    return {revision:0,records:Array.from(createDemo(2,2,3).values()),relationships:[],work:{projects:[],items:[]}};
  }
  async execute(command,revision){
    const current=await this.snapshot();
    if(current.revision!==revision)throw new Error('Revision conflict; reload and retry');
    const next=applyCommand(new Organization(current.records,current.relationships,current.work),command);
    const result={revision:revision+1,records:Array.from(next.values()),relationships:next.relationships,work:next.work.snapshot()};
    this.storage.setItem(this.key,JSON.stringify(result));return result;
  }
}
