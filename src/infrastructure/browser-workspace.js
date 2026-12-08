import {Organization} from '../domain/organization.js';
import {applyCommand} from '../application/commands.js';
import {createDemo} from './demo.js';

/** Static-site adapter. Same command contract; storage is local to this browser. */
export class BrowserWorkspace {
  constructor(storage,key='loomwork:demo:v1'){this.storage=storage;this.key=key;}
  async snapshot(){
    const saved=this.storage.getItem(this.key);
    if(saved){
      const data=JSON.parse(saved);
      return {revision:data.revision,records:Array.from(new Organization(data.records).values())};
    }
    return {revision:0,records:Array.from(createDemo(2,2,3).values())};
  }
  async execute(command,revision){
    const current=await this.snapshot();
    if(current.revision!==revision)throw new Error('Revision conflict; reload and retry');
    const next=applyCommand(new Organization(current.records),command);
    const result={revision:revision+1,records:Array.from(next.values())};
    this.storage.setItem(this.key,JSON.stringify(result));return result;
  }
}
