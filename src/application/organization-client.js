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
  async getImage(noteId,imageId){
    const response=await this.request(this.baseUrl+'/api/organization/image?note='+encodeURIComponent(noteId)+'&image='+encodeURIComponent(imageId));
    if(response.status===404)return null;
    if(!response.ok)throw new Error('Image request failed: '+response.status);
    const mime=response.headers.get('Content-Type');
    if(mime!=='image/png')throw new Error('Unexpected image MIME type');
    return {mime,bytes:new Uint8Array(await response.arrayBuffer())};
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
