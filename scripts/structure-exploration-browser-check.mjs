import assert from 'node:assert/strict';

/** Read actual canvas drawing calls and DOM geometry across a focus round trip.
 * This is intentionally outside performance timing. */
export async function verifyStructureExploration(page){
  const toolbar=page.locator('#context-toolbar');
  await toolbar.waitFor({state:'visible'});
  await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar')).opacity)===1&&document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
  const frames=await page.evaluate(async()=>{
    const canvas=document.querySelector('#canvas'),shell=document.querySelector('#context-toolbar'),ctx=canvas.getContext('2d');
    const original=ctx.arc,selection=getComputedStyle(document.documentElement).getPropertyValue('--accent-selection').trim().toLowerCase();
    let marker=null,ring=null;
    ctx.arc=function(x,y,r,start,end,...rest){
      if(this.lineWidth===2&&this.strokeStyle.toLowerCase()===selection&&end-start>6)marker={x,y,r};
      if(this.lineWidth===3&&this.strokeStyle.toLowerCase()==='#64d8b0')ring={x,y,r,alpha:this.globalAlpha};
      return original.call(this,x,y,r,start,end,...rest);
    };
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const read=()=>{
      const summary=shell.querySelector('.context-focus-summary'),a=canvas.getBoundingClientRect(),b=shell.getBoundingClientRect();
      return {marker,ring,summaryHeight:summary.getBoundingClientRect().height,summaryOpacity:Number(getComputedStyle(summary).opacity),
        side:shell.dataset.side,box:{left:b.left-a.left,top:b.top-a.top,right:b.right-a.left,bottom:b.bottom-a.top},zoom:document.querySelector('#zoom').textContent};
    };
    async function travel(focused){
      shell.querySelector('[data-action=explore]').click();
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
  assert.ok(enter.some(f=>f.ring?.alpha>0&&f.ring?.alpha<1),'painted intermediate ring');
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
