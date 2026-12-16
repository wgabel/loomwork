import assert from 'node:assert/strict';

/** Read actual canvas drawing calls and DOM geometry across a focus round trip.
 * This is intentionally outside performance timing. */
export async function verifyStructureExploration(page){
  await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
  const frames=await page.evaluate(async()=>{
    const canvas=document.querySelector('#canvas'),shell=document.querySelector('#context-toolbar'),ctx=canvas.getContext('2d');
    const original=ctx.arc,selection=getComputedStyle(document.documentElement).getPropertyValue('--accent-selection').trim().toLowerCase();
    let marker=null,ring=null;
    ctx.arc=function(x,y,r,start,end,...rest){
      if(this.lineWidth===2&&this.strokeStyle.toLowerCase()===selection&&end-start>6)marker={x,y,r};
      if(this.lineWidth===3&&['#8eafff','#b5c5e1','#7084a6'].includes(this.strokeStyle.toLowerCase()))ring={x,y,r,alpha:this.globalAlpha};
      return original.call(this,x,y,r,start,end,...rest);
    };
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const read=()=>{
      const summary=shell.querySelector('.context-focus-summary'),a=canvas.getBoundingClientRect(),b=shell.getBoundingClientRect();
      return {marker,ring,canvasWidth:a.width,railWidth:document.querySelector('.atlas-rail').offsetWidth,summaryHeight:summary.getBoundingClientRect().height,summaryOpacity:Number(getComputedStyle(summary).opacity),
        summaryFirst:shell.querySelector('.context-toolbar-actions').firstElementChild===summary,
        summaryText:summary.innerText,branchCount:summary.querySelectorAll('.context-summary-branch').length,
        side:shell.dataset.side,box:{left:b.left-a.left,top:b.top-a.top,right:b.right-a.left,bottom:b.bottom-a.top},zoom:document.querySelector('#zoom').textContent};
    };
    async function travel(focused){
      canvas.focus();
      canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}));
      document.querySelector('#canvas-context-menu [data-action=explore]').click();
      const list=[];
      for(let i=0;i<240;i++){
        ring=null;await next();const value=read();list.push(value);
        if(i>2&&canvas.dataset.cameraTransition==='idle'&&value.summaryOpacity===(focused?1:0)){
          await next();list.push(read());return list;
        }
      }
      throw Error('Structure focus did not settle');
    }
    try{
      document.querySelector('#show-work').dispatchEvent(new Event('change'));
      await next();await next();
      const before=read(),enter=await travel(true),exit=await travel(false);
      return {before,enter,exit};
    }finally{ctx.arc=original;}
  });
  const {before,enter,exit}=frames,settled=enter.at(-1),returned=exit.at(-1);
  assert.ok(before.marker&&settled.marker&&returned.marker,'selected marker was actually drawn');
  assert.ok(enter.some(f=>f.summaryOpacity>0&&f.summaryOpacity<1&&f.summaryHeight>0),'painted intermediate summary');
  assert.ok(enter.some(f=>f.ring?.alpha>0&&f.ring?.alpha<1),'painted intermediate branch partition');
  assert.ok(settled.summaryFirst&&settled.branchCount>0&&settled.branchCount<=3,'bounded information-first hierarchy');
  assert.ok(!/Root node|Entity overview|direct children \/ all descendants|Engineering\s*$/i.test(settled.summaryText),'no redundant metadata or progress ratio');
  const width=f=>f.box.right-f.box.left;
  assert.ok(before.railWidth>0&&settled.railWidth===0&&returned.railWidth>0,'Explore temporarily covers layer navigation');
  assert.ok(Math.abs(settled.box.right-settled.canvasWidth+8)<2,'Explore fills the right side');
  assert.ok(width(settled)>width(before),'focus surface expands');
  assert.ok(enter.some(f=>width(f)>width(before)+1&&width(f)<width(settled)-1),'actual intermediate shell width');
  assert.ok(Math.abs(width(returned)-width(before))<2,'quick surface restores width');
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  assert.ok(distance(before.marker,settled.marker)>5,'camera moves into focus composition');
  assert.ok(enter.some(f=>f.marker&&distance(f.marker,before.marker)>1&&distance(f.marker,settled.marker)>1),'painted intermediate camera position');
  for(const f of [...enter,...exit].filter(f=>f.marker)){
    const r=f.ring?.r??f.marker.r;
    assert.ok(f.side==='right'?f.box.left>=f.marker.x+r-1:f.box.top>=f.marker.y+r-1,'menu protects selected entity and ring');
  }
  assert.ok(exit.some(f=>f.summaryOpacity>0&&f.summaryOpacity<1),'painted intermediate exit');
  assert.ok(distance(before.marker,returned.marker)<2,'restore pre-focus camera');
  assert.equal(returned.zoom,before.zoom);
}
