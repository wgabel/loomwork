import {packLabels,labelLinesOutside} from './labels.js';

/** Shared screen-space font measurement and label painting across graph layers.
 * Callers own scene geometry, overlay resolution and the frame clock.
 */
function useFont(ctx,theme,kind){
  const next=kind==='identity'?(theme.identityFont??theme.font):(theme.detailFont??theme.font);
  if(ctx.font!==next)ctx.font=next;
}
export function packCanvasLabels(ctx,candidates,width,height,theme,options){
  return packLabels(candidates,width,height,(text,kind)=>{
    useFont(ctx,theme,kind);return ctx.measureText(text).width;
  },options);
}
export function paintCanvasLabels(ctx,labels,theme,{overlay=null,motion=null,alphaFor=()=>1}={}){
  ctx.textAlign='center';ctx.textBaseline='top';
  for(const label of labels){
    const visible=labelLinesOutside(label,overlay);
    const rows=motion?motion.present(label,visible):visible;
    const opacity=label.node.opacity??1;
    for(const line of rows){
      useFont(ctx,theme,line.kind);
      ctx.globalAlpha=opacity;ctx.fillStyle=theme.background;
      ctx.fillRect(line.box.left,line.box.top,line.box.right-line.box.left,line.box.bottom-line.box.top);
      ctx.fillStyle=line.kind==='detail'?theme.muted:label.selected?theme.selection:theme.label;
      ctx.globalAlpha=opacity*(line.alpha??1)*alphaFor(label.node);
      ctx.fillText(line.text,line.x,line.y);
    }
  }
  ctx.globalAlpha=1;
}
