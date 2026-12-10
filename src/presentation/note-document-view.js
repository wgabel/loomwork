import {element} from './dom.js';
import {noteDocument} from '../domain/note-document.js';

/** Shared reader for contextual notes; example entries carry body rather
 * than content. Preserve exact ordering and line breaks across text blocks. */
export function renderNoteDocument(entry){
  const root=element('div',undefined,'atlas-reading-body');
  const document=noteDocument({...entry,content:entry.content??entry.body??''});
  for(const block of document.blocks){
    if(block.type==='text')root.append(element('span',block.text));
    else root.append(element('p',(block.alt||'Screenshot')+' · '+block.width+' × '+block.height+' px','muted'));
  }
  return root;
}
