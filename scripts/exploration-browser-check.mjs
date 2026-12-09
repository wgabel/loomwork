import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';

/** Exercise the actual painted DOM, not merely transition flags or endpoints. */
export async function verifyExplorationLab(browser,url){
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto(url+'/src/labs/exploration.html');
      const idle=()=>page.waitForFunction(()=>document.querySelector('#lab-stage').dataset.transition==='idle');
      await idle();await page.selectOption('#scenario','crowded');await idle();
      const sample=async selector=>page.evaluate(async selector=>{
        const stage=document.querySelector('#lab-stage'),shell=document.querySelector('#shell'),node=document.querySelector('[data-id=eng]');
        const frames=[];
        document.querySelector(selector).click();
        for(let i=0;i<240;i++){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const s=shell.getBoundingClientRect(),n=node.querySelector('.lab-dot').getBoundingClientRect(),v=stage.getBoundingClientRect(),style=getComputedStyle(shell);
          frames.push({x:n.x+n.width/2,y:n.y+n.height/2,nodeRight:n.right,nodeBottom:n.bottom,
            panelLeft:s.left,panelTop:s.top,panelRight:s.right,panelBottom:s.bottom,
            stageRight:v.right,stageBottom:v.bottom,opacity:Number(style.opacity),visible:style.visibility==='visible',
            side:shell.dataset.side,clip:style.clipPath,width:s.width,height:s.height});
          if(i>2&&stage.dataset.transition==='idle')return frames;
        }
        throw new Error('Exploration transition did not settle');
      },selector);
      const opening=await sample('[data-id=eng]');
      assert.ok(opening.some(f=>f.visible&&f.opacity>0&&f.opacity<1&&f.clip.includes('%')),'actual clipped intermediate reveal');
      const side=mobile?'bottom':'right';
      function protectedNode(frames){
        for(const f of frames.filter(f=>f.visible&&f.opacity>0)){
          assert.equal(f.side,side);
          assert.ok(side==='right'?f.panelLeft>=f.nodeRight:f.panelTop>=f.nodeBottom,'panel crossed selected node');
        }
      }
      protectedNode(opening);
      const quick=opening.at(-1);
      assert.ok(quick.panelRight<=quick.stageRight+1&&quick.panelBottom<=quick.stageBottom+1,'quick panel fits');
      await page.selectOption('#variant','rings');
      const entering=await sample('#focus-toggle'),end=entering.at(-1),axis=mobile?'y':'x';
      protectedNode(entering);
      assert.ok(entering.some(f=>Math.abs(f[axis]-quick[axis])>1&&Math.abs(f[axis]-end[axis])>1),'actual camera intermediate');
      assert.ok(end.panelRight<=end.stageRight+1&&end.panelBottom<=end.stageBottom+1,'focus panel fits');
      assert.equal(await page.locator('#lab-stage').getAttribute('data-mode'),'rings');
      assert.equal(await page.locator('[data-id=eng] .lab-ring').evaluate(n=>getComputedStyle(n).opacity),'1');
      if(process.env.LOOMWORK_SCREENSHOTS){
        await mkdir(process.env.LOOMWORK_SCREENSHOTS,{recursive:true});
        await page.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'exploration-focus-'+(mobile?'mobile':'desktop')+'.png')});
      }
      const exiting=await sample('#focus-toggle');protectedNode(exiting);
      const back=exiting.at(-1);
      assert.ok(Math.abs(back.x-quick.x)<2&&Math.abs(back.y-quick.y)<2,'restore prior camera');
      // Reverse from a genuinely painted intermediate camera frame.
      const reversed=await page.evaluate(async()=>{
        const stage=document.querySelector('#lab-stage'),toggle=document.querySelector('#focus-toggle'),node=document.querySelector('[data-id=eng] .lab-dot');
        const point=()=>{const r=node.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};};
        const before=point();toggle.click();
        for(let i=0;i<240;i++){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const f=Number(stage.dataset.focus);
          if(f>.30&&f<.70){
            const middle=point();toggle.click();
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const next=point();
            for(let j=0;j<240;j++){
              if(stage.dataset.transition==='idle')return{before,middle,next,after:point()};
              await new Promise(resolve=>requestAnimationFrame(resolve));
            }
          }
        }
        throw new Error('Focus reversal did not settle');
      });
      const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
      assert.ok(distance(reversed.middle,reversed.before)>3,'camera actually traveled');
      assert.ok(distance(reversed.middle,reversed.next)<distance(reversed.middle,reversed.before),'no instant snap on reversal');
      assert.ok(distance(reversed.before,reversed.after)<2,'restore original camera after reversal');
      const shellBefore=await page.locator('#shell').boundingBox();
      await page.getByRole('button',{name:'Rename',exact:true}).click();await idle();
      await page.locator('#edit input').fill('Engineering revised');
      const shellAfter=await page.locator('#shell').boundingBox();
      assert.ok(Math.abs(shellBefore.x-shellAfter.x)<2&&Math.abs(shellBefore.y-shellAfter.y)<2,'editor stays in same shell');
      await page.getByRole('button',{name:'Save',exact:true}).click();await idle();
      assert.equal(await page.locator('[data-id=eng]').getAttribute('aria-label'),'Engineering revised');
      const closing=await sample('#action-toggle');protectedNode(closing);
      assert.ok(closing.some(f=>f.visible&&f.opacity>0&&f.opacity<1),'actual intermediate exit');
      assert.equal(closing.at(-1).visible,false);
      await page.locator('#reduce').check();
      const instant=await sample('#action-toggle');
      assert.equal(instant.at(-1).opacity,1);
      assert.ok(!instant.some(f=>f.opacity>0&&f.opacity<1),'reduced motion settles');
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
}
