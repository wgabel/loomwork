import {entityPathLabel} from './work-query.js';

export function mentionToken(prefix){
  return prefix.match(/(?:^|[\s([{])(@[\p{L}\p{M}\p{N}_.-]*)$/u)?.[1]??null;
}
const handle=name=>name.normalize('NFC').trim().toLowerCase().replace(/^@/,'').replace(/[^\p{L}\p{M}\p{N}_-]+/gu,'.');

export function mentionChoices(org,query,source=null){
  const key=handle(query),matches=[];
  const occupied=new Set(source===null?[]:org.relationships
    .filter(link=>link.externalId===source&&link.kind!=='mention').map(link=>link.internalId));
  for(const node of org.values()){
    if(occupied.has(node.id))continue;
    if(node.id===source)continue;
    const slug=handle(node.name);
    if(!slug.includes(key))continue;
    const rank=slug===key?0:slug.startsWith(key)?1:2;
    matches.push({id:node.id,token:'@'+slug,rank});
    matches.sort((a,b)=>a.rank-b.rank);
    if(matches.length>6)matches.pop();
    if(!key&&matches.length===6)break;
  }
  return matches.map(match=>({...match,label:entityPathLabel(org,match.id)}));
}

/** Replace only outgoing mentions. Preserve existing relationship identities. */
export function replaceMentions(links,source,targets){
  if(!Array.isArray(targets)||new Set(targets).size!==targets.length)throw new Error('Invalid mention list');
  const previous=new Map();
  for(let i=links.length-1;i>=0;i--){
    const link=links[i];
    if(link.kind==='mention'&&link.externalId===source){
      previous.set(link.internalId,link);
      links.splice(i,1);
    }
  }
  for(const target of targets)links.push(previous.get(target)??{
    kind:'mention',id:JSON.stringify(['mention',source,target]),externalId:source,internalId:target
  });
}

export function addMentionReference(references,id){
  if(references.some(ref=>ref.type==='node'&&ref.id===id))return false;
  references.push({type:'node',id});
  return true;
}
