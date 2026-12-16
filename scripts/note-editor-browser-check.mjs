import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {OrganizationClient} from '../src/application/organization-client.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
const fixture=Buffer.from(png,'base64');

/** Isolated final browser scenario: native paste, actual database persistence,
 * discard, retry and media lifetime. No real screenshot or user information. */
export async function verifyInlineScreenshotNotes(browser,url,chooseAction){
  const client=new OrganizationClient(url);
  for(const local of [false,true]){
    const page=await browser.newPage({viewport:local?{width:390,height:844}:{width:1440,height:900},hasTouch:local,isMobile:local,reducedMotion:local?'reduce':'no-preference'});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const title='Inline screenshot fixture '+(local?'local':'HTTP');
    let reads=0;
    page.on('request',request=>{if(request.url().includes('/api/organization/image?'))reads++;});
    if(local)await page.route(url+'/',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace('<html lang="en">','<html lang="en" data-hosting="static">')});
    });
    try{
      await page.addInitScript(()=>{
        const create=URL.createObjectURL,revoke=URL.revokeObjectURL;
        window.notePreviewUrls=new Set();
        URL.createObjectURL=function(...args){const value=create.apply(this,args);window.notePreviewUrls.add(value);return value;};
        URL.revokeObjectURL=function(value){window.notePreviewUrls.delete(value);return revoke.call(this,value);};
      });
      await page.goto(url+'/');
      await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
      if(local){
        await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Browser-local demo'));
        await page.evaluate(async()=>{
          const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
          const get=BrowserWorkspace.prototype.getImage;
          window.noteImageReads=0;
          BrowserWorkspace.prototype.getImage=function(...args){window.noteImageReads++;return get.apply(this,args);};
        });
      }
      const largePng=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1000;
        const context=canvas.getContext('2d');context.fillStyle='#192532';context.fillRect(0,0,1600,1000);
        context.fillStyle='#8fa9ef';context.fillRect(100,100,1400,800);
        return canvas.toDataURL('image/png').split(',')[1];
      });
      const imageData=[png,largePng];
      const shell=page.locator('#editor-panel'),toolbar=page.locator('#context-toolbar'),scroll=page.locator('#editor-panel-content'),text=shell.locator('[name=history-content]');
      const waitOpen=mode=>page.waitForFunction(mode=>{const p=document.querySelector('#editor-panel'),w=document.querySelector('#atlas-workspace'),mobile=innerWidth<=600;const expected=mode==='read'?(mobile ? .48 : .4):.7;return w.dataset.editorOpen==='true'&&!p.inert&&p.dataset.mode===mode&&(p.dataset.document==='true')===(mode!=='read')&&Math.abs((mobile?p.clientHeight/w.clientHeight:p.clientWidth/w.clientWidth)-expected)<.005;},mode);
      const waitClosed=()=>page.waitForFunction(()=>{const p=document.querySelector('#editor-panel');return document.querySelector('#atlas-workspace').dataset.editorOpen==='false'&&(innerWidth<=600?p.clientHeight:p.clientWidth)<1;});
      const readSnapshot=()=>local?page.evaluate(async()=>{
        const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
        const workspace=new BrowserWorkspace();try{return await workspace.snapshot();}finally{await workspace.close();}
      }):client.snapshot();
      const readImage=(noteId,imageId)=>local?page.evaluate(async({noteId,imageId})=>{
        const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
        const workspace=new BrowserWorkspace();try{
          const payload=await workspace.getImage(noteId,imageId);
          return payload?btoa(String.fromCharCode(...payload.bytes)):null;
        }finally{await workspace.close();}
      },{noteId,imageId}):client.getImage(noteId,imageId).then(payload=>payload?Buffer.from(payload.bytes).toString('base64'):null);
      await page.locator('[data-layer-target=notes]').click();
      await page.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='notes'&&document.querySelector('[data-surface=notes]').getAnimations().length===0);
      await page.waitForFunction(()=>document.querySelector('#canvas').dataset.layerTransition!=='running');
      assert.equal(await page.locator('[data-surface=notes] .atlas-context-label button').count(),0);
      await page.locator('#canvas').focus();await page.keyboard.press('Shift+F10');
      await page.locator('#canvas-context-menu').getByRole('button',{name:'Create note',exact:true}).click();await waitOpen('create');
      assert.equal(await shell.locator('.manuscript-form').count(),1);
      assert.equal(await shell.locator('.manuscript-details').evaluate(el=>el.inert),true);
      // Measure external space, not padding inside the editable text.
      // Both keyboard-focused fields must retain their normal, quiet edges.
      const fields=await page.evaluate(()=>{
        const body=document.querySelector('.note-document-editor'),title=document.querySelector('.manuscript-title'),paper=document.querySelector('.manuscript-paper'),attachment=document.querySelector('.note-block-heading'),workspace=document.querySelector('.editor-panel-inner');
        const b=body.getBoundingClientRect(),p=paper.getBoundingClientRect();
        const appearance=el=>{const s=getComputedStyle(el);return [s.borderColor,s.borderWidth,s.backgroundColor];};
        const focusAppearance=el=>{
          const before=appearance(el);
          el.focus({preventScroll:true});
          const style=getComputedStyle(el);
          return {focused:document.activeElement===el,outline:style.outlineStyle,shadow:style.boxShadow,unchanged:JSON.stringify(before)===JSON.stringify(appearance(el))};
        };
        // Move focus away from the title/body before measuring each edge.
        document.querySelector('#editor-panel-back').focus({preventScroll:true});
        const titleFocus=focusAppearance(title),bodyFocus=focusAppearance(body);
        return {left:b.left-p.left,right:p.right-b.right,above:b.top-title.getBoundingClientRect().bottom,below:attachment.getBoundingClientRect().top-b.bottom,
          background:getComputedStyle(body).backgroundColor,container:getComputedStyle(workspace).backgroundColor,titleFocus,bodyFocus};
      });
      assert.ok(fields.left>=8&&fields.right>=8,'external side margins around the actual writing area');
      assert.ok(fields.above>=12&&fields.below>=8,'title and screenshot controls do not touch the writing area');
      assert.notEqual(fields.background,fields.container,'writing area has a distinct background');
      for(const field of [fields.titleFocus,fields.bodyFocus]){
        assert.equal(field.focused,true);
        assert.equal(field.outline,'none','no focus outline on editable fields');
        assert.equal(field.shadow,'none','no substitute focus halo');
        assert.equal(field.unchanged,true,'focus does not change field border or surface');
      }
      await shell.locator('[name=history-title]').fill(title);
      assert.equal(await text.count(),1);
      assert.equal(await text.getAttribute('contenteditable'),'true');
      assert.equal(await shell.locator('textarea').count(),0);
      const tokens=()=>text.evaluate(async el=>(await import('/src/presentation/note-block-editor.js')).readNoteTokens(el));
      // Removing the inherited context must not permit an unlinked save.
      // Count DOM reference rows, not role matches during the disclosure
      // transition (hidden controls are excluded from role queries).
      const details=shell.locator('.manuscript-details');
      const picker=shell.getByRole('searchbox',{name:'Find reference'});
      const removes=details.locator('.history-reference .manuscript-remove');
      const settleDetails=()=>details.evaluate(async el=>{
        // Force style resolution before collecting the CSS transitions.
        el.getBoundingClientRect();
        await Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{})));
      });
      await shell.getByRole('button',{name:'Details',exact:true}).click();
      await picker.waitFor();
      await settleDetails();
      while(await removes.count())await removes.first().click();
      // Exercise the real caret, picker and linked-context draft before
      // returning to the existing unlinked note validation scenario.
      await text.pressSequentially('@loomwork.comp');
      const suggestions=shell.getByRole('listbox',{name:'Matching nodes'});
      await suggestions.waitFor({timeout:3000});
      await text.press('Escape');
      assert.equal(await suggestions.count(),0);
      await text.press('a');
      await suggestions.waitFor({timeout:3000});
      await text.press('Enter');
      assert.equal((await text.innerText()).trim(),'@loomwork.company');
      assert.equal(await removes.count(),1);
      await removes.first().click();
      assert.equal(await removes.count(),0);
      assert.equal(await shell.locator('.manuscript-chip').count(),0);
      assert.match(await shell.locator('.manuscript-references').textContent(),/Linked context required/);
      await shell.getByRole('button',{name:'Details',exact:true}).click();
      await settleDetails();
      assert.equal(await details.evaluate(el=>el.inert),true);
      await text.fill('Unlinked draft');
      // Use the focused Save button's native keyboard activation so a sticky
      // footer moving as the disclosure settles cannot redirect the click.
      const save=shell.getByRole('button',{name:'Save',exact:true});
      await save.focus();
      await save.press('Enter');
      assert.equal(await shell.locator('.manuscript-form').count(),1,'an unlinked draft must stay open');
      assert.equal(await details.getAttribute('data-open'),'true','missing context must open the picker');
      await picker.waitFor();
      await settleDetails();
      assert.equal(await picker.getAttribute('aria-invalid'),'true');
      assert.equal(await shell.locator('.manuscript-details').evaluate(el=>el.inert),false);
      assert.match(await shell.locator('[role=status]').textContent(),/Link a node, project or task before saving/);
      assert.equal((await readSnapshot()).history.some(entry=>entry.title===title),false);
      assert.equal(await text.textContent(),'Unlinked draft');
      await shell.getByRole('searchbox',{name:'Find reference'}).fill('Loomwork Company');
      await shell.getByRole('button',{name:'Add reference Loomwork Company',exact:true}).click();
      assert.equal(await picker.getAttribute('aria-invalid'),null);
      await shell.getByRole('button',{name:'Details',exact:true}).click();
      await settleDetails();
      await text.fill('Before replace After');
      await text.evaluate(el=>{
        el.focus();const range=document.createRange(),selection=document.getSelection();
        range.setStart(el.firstChild,7);range.setEnd(el.firstChild,14);selection.removeAllRanges();selection.addRange(range);
      });
      if(!local){
        // A mixed invalid batch must not partially insert or replace text.
        await text.evaluate((el,png)=>{
          const transfer=new DataTransfer();
          transfer.items.add(new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],'valid.png',{type:'image/png'}));
          transfer.items.add(new File(['not a PNG'],'bad.png',{type:'image/png'}));
          el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
        },png);
        await shell.locator('[role=status]').filter({hasText:'Invalid PNG'}).waitFor();
        assert.equal(await shell.locator('[data-image-id]').count(),0);
        assert.deepEqual(await tokens(),[{type:'text',text:'Before replace After'}]);
        const frames=await text.evaluate(async(el,images)=>{
          el.focus();const range=document.createRange(),selection=document.getSelection();
          range.setStart(el.firstChild,7);range.setEnd(el.firstChild,14);selection.removeAllRanges();selection.addRange(range);
          const transfer=new DataTransfer();
          for(const [i,data] of images.entries())transfer.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'shot-'+i+'.png',{type:'image/png'}));
          el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
          return new Promise((resolve,reject)=>{
            const frames=[],start=performance.now();let appeared=null;
            function sample(now){
              const row=document.querySelector('#editor-panel [data-image-id]');
              if(row){
                appeared??=now;frames.push({height:row.getBoundingClientRect().height,opacity:Number(getComputedStyle(row).opacity)});
                if(now-appeared>350){resolve(frames);return;}
              }
              if(now-start>8000){reject(new Error('Screenshot row never appeared'));return;}
              requestAnimationFrame(sample);
            }requestAnimationFrame(sample);
          });
        },imageData);
        const end=frames.at(-1);
        assert.ok(frames.some(frame=>frame.height>0&&frame.height<end.height-1&&frame.opacity>0&&frame.opacity<1),'actual intermediate screenshot row geometry');
      }else{
        await shell.locator('input[type=file]').setInputFiles([{name:'first.png',mimeType:'image/png',buffer:fixture},{name:'second.png',mimeType:'image/png',buffer:Buffer.from(largePng,'base64')}]);
      }
      await page.waitForFunction(()=>document.querySelectorAll('#editor-panel [data-image-id]').length===2&&!document.querySelector('#editor-panel button[type=submit]').disabled);
      assert.equal(await text.count(),1);
      assert.equal(await shell.locator('textarea').count(),0);
      assert.equal(await text.locator('[data-image-id][contenteditable=false]').count(),2);
      const afterPaste=await tokens();
      assert.deepEqual(afterPaste.map(t=>t.type),['text','image','image','text']);
      assert.equal(afterPaste[0].text,'Before ');
      assert.equal(afterPaste[3].text,' After');
      // Both inserted images share the original editing host and caret.
      assert.equal(await text.evaluate(el=>el===document.activeElement),true);
      await page.keyboard.insertText('middle');
      assert.equal((await tokens()).at(-1).text,'middle After');
      // Restore fixture text through the same caret without another field.
      // Select exactly the six inserted characters using native caret motion.
      for(let i=0;i<6;i++)await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Backspace');
      assert.equal((await tokens()).at(-1).text,' After');
      const ids=await shell.locator('[data-image-id]').evaluateAll(nodes=>nodes.map(node=>node.dataset.imageId));
      assert.notEqual(ids[0],ids[1]);
      // Closing while dirty must be guarded, including a draft with images.
      page.once('dialog',dialog=>dialog.dismiss());
      await shell.locator('#editor-panel-back').click();
      assert.equal(await shell.locator('[data-image-id]').count(),2);
      assert.equal(await text.count(),1);
      if(!local){
        const route='**/api/organization/commands';
        await page.route(route,r=>r.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'Injected screenshot save failure'})}));
        await shell.getByRole('button',{name:'Save',exact:true}).click();
        await shell.locator('[role=status]').filter({hasText:'Injected screenshot save failure'}).waitFor();
        assert.equal(await shell.locator('[data-image-id]').count(),2);
        await page.unroute(route);
      }
      await shell.getByRole('button',{name:'Save',exact:true}).click();await waitClosed();
      await page.waitForFunction(title=>document.querySelector('#atlas-details h2')?.textContent===title,title);
      await page.waitForFunction(()=>window.notePreviewUrls.size===0);
      assert.equal(local?await page.evaluate(()=>window.noteImageReads):reads,0,'hidden backing editor must not fetch screenshots');
      let saved=(await readSnapshot()).history.find(entry=>entry.title===title);
      assert.equal(saved.content,'Before  After');
      assert.deepEqual(saved.document.blocks.map(block=>block.type),['text','image','image','text']);
      assert.deepEqual(saved.document.blocks.filter(block=>block.type==='image').map(block=>block.id),ids);
      assert.ok(!JSON.stringify(saved).includes(png));
      for(const [i,id] of ids.entries())assert.equal(await readImage(saved.id,id),imageData[i]);
      await chooseAction(page,'explore');
      await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1);
      await toolbar.locator('.context-note-preview').first().click();await waitOpen('read');
      const frames=shell.locator('.atlas-reading-body .note-image-frame');
      assert.equal(await frames.count(),2);
      for(let i=0;i<2;i++){
        const frame=frames.nth(i);await frame.scrollIntoViewIfNeeded();
        await page.waitForFunction(i=>document.querySelectorAll('#editor-panel .atlas-reading-body .note-image-frame')[i]?.dataset.state==='ready',i);
        assert.equal(await frame.locator('img').evaluate(img=>img.naturalWidth),i===0?1:1600);
      }
      const trigger=frames.nth(1).getByRole('button',{name:'View original'});
      await trigger.scrollIntoViewIfNeeded();
      const beforeScroll=await scroll.evaluate(el=>el.scrollTop);
      const beforeReads=local?await page.evaluate(()=>window.noteImageReads):reads;
      const beforeUrl=await frames.nth(1).locator('img').getAttribute('src');
      await trigger.click();
      const viewer=page.getByRole('dialog',{name:'Screenshot viewer'});
      await viewer.waitFor();await viewer.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});
      assert.equal(await viewer.locator('img').getAttribute('src'),beforeUrl,'reuse preview URL');
      const fit=await viewer.locator('img').evaluate(el=>el.getBoundingClientRect().width);
      assert.ok(fit<1600);
      if(!local){
        const widths=await viewer.getByRole('button',{name:'Actual size',exact:true}).evaluate(async button=>{
          button.click();const img=button.closest('dialog').querySelector('img');
          return new Promise(resolve=>{const values=[],start=performance.now();function sample(now){values.push(img.getBoundingClientRect().width);if(now-start>300)resolve(values);else requestAnimationFrame(sample);}requestAnimationFrame(sample);});
        });
        assert.ok(widths.some(width=>width>fit+1&&width<1599),'actual intermediate original-size geometry');
      }else await viewer.getByRole('button',{name:'Actual size',exact:true}).click();
      await page.waitForFunction(()=>Math.abs(document.querySelector('dialog[data-screenshot-viewer] img').getBoundingClientRect().width-1600)<1);
      const extent=await viewer.locator('.screenshot-viewer-stage').evaluate(el=>({width:el.scrollWidth,client:el.clientWidth}));
      assert.ok(extent.width>extent.client);
      await viewer.getByRole('button',{name:'Fit image',exact:true}).click();
      await page.waitForFunction(fit=>Math.abs(document.querySelector('dialog[data-screenshot-viewer] img').getBoundingClientRect().width-fit)<1,fit);
      await page.keyboard.press('Escape');
      await viewer.waitFor({state:'detached'});
      assert.equal(await page.locator('#atlas-workspace').getAttribute('data-editor-open'),'true','Escape returns to the reader');
      assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
      assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-beforeScroll)<2,'restore reader scroll');
      assert.equal(local?await page.evaluate(()=>window.noteImageReads):reads,beforeReads,'viewer must not refetch');
      // Both database adapters use the same local export implementation.
      for(const format of ['html','json']){
        await shell.getByRole('combobox',{name:'Note export format'}).selectOption(format);
        const pending=page.waitForEvent('download');
        await shell.getByRole('button',{name:'Export note',exact:true}).click();
        const download=await pending;assert.ok(download.suggestedFilename().endsWith('.'+format));
        const exported=await readFile(await download.path(),'utf8');
        if(format==='html'){
          assert.ok(exported.includes('data:image/png;base64,'+png)&&exported.includes('data:image/png;base64,'+largePng));
          // Parse and decode the portable file offline in a detached test page.
          const offline=await browser.newPage();
          try{
            await offline.context().setOffline(true);
            await offline.setContent(exported);
            await offline.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));
            assert.deepEqual(await offline.locator('article img').evaluateAll(imgs=>imgs.map(img=>img.naturalWidth)),[1,1600]);
          }finally{await offline.close();}
        }else{
          const data=JSON.parse(exported);assert.equal(data.version,1);assert.deepEqual(data.note,saved);
          assert.deepEqual(data.attachments,ids.map((id,i)=>({id,data:imageData[i]})));
        }
      }
      await shell.locator('#editor-panel-back').click();await waitClosed();
      await chooseAction(page,'explore');
      await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0);
      await page.waitForFunction(()=>window.notePreviewUrls.size===0);
      await chooseAction(page,'edit-history');await waitOpen('edit');
      assert.equal(await text.count(),1);
      const reopened=await tokens();
      assert.equal(reopened[0].text,'Before ');assert.equal(reopened.at(-1).text,' After');
      // Select text runs in the single DOM document without touching images.
      await text.evaluate(el=>{
        el.focus();const r=document.createRange(),s=document.getSelection(),first=el.firstChild;
        r.setStart(first,0);r.setEnd(first,first.length);s.removeAllRanges();s.addRange(r);
      });
      await page.keyboard.insertText('Edited before ');
      assert.deepEqual(await tokens(),[{type:'text',text:'Edited before '},...ids.map(id=>({type:'image',id})),{type:'text',text:' After'}],'editing before a screenshot must not insert a logical newline');
      await text.evaluate(el=>{
        const r=document.createRange(),s=document.getSelection(),last=el.lastChild;
        r.setStart(last,0);r.setEnd(last,last.length);s.removeAllRanges();s.addRange(r);
      });
      await page.keyboard.insertText(' Edited after');
      assert.deepEqual(await tokens(),[{type:'text',text:'Edited before '},...ids.map(id=>({type:'image',id})),{type:'text',text:' Edited after'}]);
      await shell.locator('[data-image-id]').first().getByRole('button',{name:'Remove image',exact:true}).click();
      await page.waitForFunction(()=>document.querySelectorAll('#editor-panel [data-image-id]').length===1);
      assert.deepEqual(await tokens(),[{type:'text',text:'Edited before '},{type:'image',id:ids[1]},{type:'text',text:' Edited after'}]);
      await shell.getByRole('button',{name:'Save',exact:true}).click();await waitClosed();
      saved=(await readSnapshot()).history.find(entry=>entry.title===title);
      assert.equal(saved.content,'Edited before  Edited after');
      assert.deepEqual(saved.document.blocks.filter(block=>block.type==='image').map(block=>block.id),[ids[1]]);
      assert.equal(await readImage(saved.id,ids[0]),null);
      assert.equal(await readImage(saved.id,ids[1]),largePng);
      // Discard another removal; committed bytes and note stay intact.
      await chooseAction(page,'edit-history');await waitOpen('edit');
      await shell.getByRole('button',{name:'Remove image',exact:true}).click();
      page.once('dialog',dialog=>dialog.accept());
      await shell.locator('#editor-panel-back').click();await waitClosed();
      assert.deepEqual((await readSnapshot()).history.find(entry=>entry.id===saved.id),saved);
      assert.equal(await readImage(saved.id,ids[1]),largePng);
      await page.waitForFunction(()=>window.notePreviewUrls.size===0);
      assert.deepEqual(errors,[]);
      if(!local){const snapshot=await client.snapshot();await client.execute({type:'history-remove',id:saved.id},snapshot.revision);}
    }finally{await page.close();}
  }
}
