/** Transport adapter shared by browser and CLI.
 * @implements {import('./workspace-state.js').WorkspaceClient}
 */
export class OrganizationClient {
  constructor(baseUrl='',request=(...args)=>globalThis.fetch(...args)) {this.baseUrl=baseUrl.replace(/\/$/,'');this.request=request;}
  async call(path,options) {
    const request=this.request;
    const response=await request(this.baseUrl+path,options);
    const data=await response.json();
    if(!response.ok) throw new Error(data.error??'Request failed: '+response.status);
    return data;
  }
  /** @returns {Promise<import('./workspace-state.js').WorkspaceSnapshot>} */
  snapshot() {return this.call('/api/organization');}
  /**
   * @param {import('./commands.js').Command} command
   * @param {number} revision
   * @returns {Promise<import('./workspace-state.js').WorkspaceSnapshot>}
   */
  execute(command,revision) {
    return this.call('/api/organization/commands',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command,revision})});
  }
}
