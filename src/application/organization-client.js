/** Transport adapter shared by browser and CLI. */
export class OrganizationClient {
  constructor(baseUrl='',request=globalThis.fetch) {this.baseUrl=baseUrl.replace(/\/$/,'');this.request=request;}
  async call(path,options) {
    const response=await this.request(this.baseUrl+path,options);
    const data=await response.json();
    if(!response.ok) throw new Error(data.error??'Request failed: '+response.status);
    return data;
  }
  snapshot() {return this.call('/api/organization');}
  execute(command,revision) {
    return this.call('/api/organization/commands',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command,revision})});
  }
}
