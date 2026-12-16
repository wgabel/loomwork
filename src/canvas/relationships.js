/** Project explicit collaboration links; hidden internal endpoints roll up to nearest visible ancestor. */
export function projectRelationships(org,byId){
  const result=[];
  for(const link of org.relationships){
    if(link.kind==='mention')continue;
    const external=byId.get(link.externalId);
    if(!external)continue;
    const internal=org.pathTo(link.internalId).reverse().find(n=>byId.has(n.id));
    if(!internal)continue;
    result.push({id:link.id,from:byId.get(internal.id),to:external,internalId:link.internalId});
  }
  return result;
}
