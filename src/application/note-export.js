import {noteDocument} from '../domain/note-document.js';
import {pngMetadata,encodeImageData} from '../domain/note-image.js';

export const maxNoteExportBytes=64*1024*1024;
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function filename(title,format){
  const name=String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,100);
  return (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name)?'note-'+name:name||'note')+'.'+format;
}
/** Export one saved entry. No remote markup, no workspace or UI mutation.
 * Check every payload before returning any result; only one raw image is
 * fetched at a time. A note that changed underneath the read fails closed
 * when a referenced image is missing or has incompatible metadata. */
export async function exportNote(entry,format,loadImage,{signal}={}){
  if(!['html','json'].includes(format))throw new Error('Unsupported note export format');
  const document=noteDocument(entry),images=document.blocks.filter(block=>block.type==='image');
  if(images.reduce((sum,block)=>sum+block.byteLength,0)>maxNoteExportBytes)throw new Error('Note export exceeds 64 MiB of screenshots');
  const attachments=[];
  for(const block of images){
    if(signal?.aborted)throw new Error('Note export canceled');
    const payload=await loadImage(entry.id,block.id);
    if(signal?.aborted)throw new Error('Note export canceled');
    if(!payload||payload.mime!==block.mime)throw new Error('Screenshot unavailable: '+block.id);
    const metadata=pngMetadata(payload.bytes);
    if(['mime','width','height','byteLength'].some(key=>metadata[key]!==block[key]))throw new Error('Screenshot metadata mismatch: '+block.id);
    attachments.push({id:block.id,data:encodeImageData(payload.bytes)});
  }
  if(signal?.aborted)throw new Error('Note export canceled');
  const note={id:entry.id,title:entry.title,timestamp:entry.timestamp,kind:entry.kind,content:entry.content,references:entry.references,...(entry.document===undefined?{}:{document})};
  if(format==='json')return {mime:'application/json',filename:filename(entry.title,format),text:JSON.stringify({version:1,note,attachments},null,2)};
  const data=new Map(attachments.map(item=>[item.id,item.data]));
  const body=document.blocks.map(block=>block.type==='text'?'<span>'+escape(block.text)+'</span>':
    '<figure><img src="data:image/png;base64,'+data.get(block.id)+'" width="'+block.width+'" height="'+block.height+'" alt="'+escape(block.alt||'Screenshot')+'">'+
    (block.alt?'<figcaption>'+escape(block.alt)+'</figcaption>':'')+'</figure>').join('');
  const refs=(entry.references??[]).map(ref=>'<li>'+escape(ref.type)+': '+escape(ref.id)+'</li>').join('');
  const text='<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>'+escape(entry.title)+'</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:76ch;margin:2rem auto;padding:0 1rem;color:#17202a;background:#fff}h1{line-height:1.2;overflow-wrap:anywhere}time,small,figcaption{color:#53606b}article{white-space:pre-wrap;overflow-wrap:anywhere}figure{margin:1rem 0}img{display:block;max-width:100%;height:auto}figcaption{font-size:.875rem}li{overflow-wrap:anywhere}</style></head>'+
    '<body><main><h1>'+escape(entry.title)+'</h1><p><time datetime="'+escape(entry.timestamp)+'">'+escape(entry.timestamp)+'</time> · '+escape(entry.kind)+'</p><article>'+body+'</article>'+
    (refs?'<h2>References</h2><ul>'+refs+'</ul>':'')+'</main></body></html>';
  return {mime:'text/html',filename:filename(entry.title,format),text};
}
