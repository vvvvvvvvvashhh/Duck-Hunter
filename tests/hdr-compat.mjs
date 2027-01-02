import {openBrowser,monitor} from './browser.mjs';
import {installDisplay} from './hdr-display.mjs';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await openBrowser();
const file=pathToFileURL('dist/index.html').href+'?lab&silent';
const cases=[];
await mkdir('review/HDR',{recursive:true});
try{
  for(const kind of ['touch','unsupported','precision','frame']){
    const p=await browser.newPage({offline:true,hasTouch:true,isMobile:true,
      viewport:{width:412,height:892},locale:'zh-CN'});
    const errors=monitor(p),network=[];
    p.on('request',m=>{if(/^https?:/i.test(m.url()))network.push(m.url())});
    await p.addInitScript(installDisplay,true);
    if(kind==='unsupported')await p.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
    // Emulate a driver truncating values at 1 during the actual probe.
    if(kind==='precision')await p.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype,clear=proto.clearBufferfv;
      proto.clearBufferfv=function(k,i,data,...rest){
        if(data[1]===1.25)data=data.map(v=>Math.min(v,1));
        return clear.call(this,k,i,data,...rest);
      };
    });
    let game=p;
    if(kind==='frame'){
      await p.goto(pathToFileURL('src/shell.html').href);
      await p.setContent('<iframe width="400" height="800" src="'+file+'"></iframe>');
      game=p.frames()[1];
    }else await p.goto(file);
    await game.waitForFunction(()=>window.__reed&&__reed.display.status().reason!=='checking',null,{timeout:45000});
    const state=()=>game.evaluate(()=>__reed.display.status());
    const row={kind,start:await state()};
    assert.equal(row.start.reason,kind==='touch'?'active':kind);
    if(kind==='touch'){
      await p.locator('#gauge').tap();
      await p.evaluate(()=>__reed.step(.26));
      await p.locator('#menuBtn').tap();
      await p.locator('#hdrOption').tap();
      await p.locator('#hdrPattern').tap();
      const bar=await p.locator('#hdrWhite').boundingBox();
      await p.touchscreen.tap(bar.x+.81*bar.width,bar.y+bar.height/2);
      assert.ok((await state()).white>1.1);
      await p.locator('#hdrDefaults').tap();
      await p.locator('[data-hdr=off]').tap();
      assert.equal((await state()).reason,'off');
      await p.locator('[data-hdr=on]').tap();
      await p.waitForFunction(()=>__reed.display.status().active);
      await p.keyboard.press('f');
      await p.waitForFunction(()=>!!document.fullscreenElement);
      await p.evaluate(()=>document.exitFullscreen());
      await p.locator('#hdrBack').tap();await p.keyboard.press('p');
      row.gesture=await p.evaluate(()=>{
        const r=__reed;r.step(.3);return [r.hunt.mode,r.hunt.paused,r.display.status().active];
      });
      assert.deepEqual(row.gesture,['play',false,true]);
      await p.touchscreen.tap(206,196);
      await p.evaluate(()=>__reed.step(.15));
      assert.equal(await p.evaluate(()=>__reed.hunt.shots),1);
    }else{
      await game.evaluate(()=>__reed.step(.3));
      assert.ok(await game.locator('#hdrView').isHidden());
      assert.ok(await game.evaluate(()=>!__reed.world.stats().displayHDR&&getComputedStyle(document.querySelector('#stage')).opacity==='1'));
    }
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    cases.push(row);console.log(kind,row.start.reason);
    await writeFile('review/HDR/compat.json',JSON.stringify(cases,null,2));
    await p.close();
  }
}finally{await browser.close()}
