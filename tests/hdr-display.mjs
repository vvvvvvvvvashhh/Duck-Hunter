import assert from 'node:assert/strict';
import {openBrowser,monitor} from './browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Headless only emulates the *notification*. No substitutes for the
// WebGL, WebGPU, compositor surface, shaders or texture readback.
export function installDisplay(high=false){
  const match=window.matchMedia.bind(window),event=new EventTarget();
  Object.assign(event,{matches:high,media:'(dynamic-range: high)'});
  window.matchMedia=q=>q===event.media?event:match(q);
  window.reportScreen=value=>{
    event.matches=value;
    event.dispatchEvent(new Event('change'));
  };
}
export async function readFrame(){
  const r=window.__reed,view=document.getElementById('hdrView');
  r.render();
  const ctx=view.getContext('webgpu'),config=ctx.getConfiguration(),d=config.device;
  const src=ctx.getCurrentTexture(),w=src.width,h=src.height,bytesPerRow=Math.ceil(w/32)*256;
  const b=d.createBuffer({size:bytesPerRow*h,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  const encoder=d.createCommandEncoder();
  encoder.copyTextureToBuffer({texture:src},{buffer:b,bytesPerRow},[w,h]);
  d.queue.submit([encoder.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const v=new Float16Array(b.getMappedRange());
  const decode=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
  let peak=0,bright=0,invalid=0,energy=0;
  const distinct=new Set(),histogram=[0,0,0,0,0];
  for(let y=0;y<h;y++)for(let x=0,i=y*bytesPerRow/2;x<w;x++,i+=4){
    const top=Math.max(v[i],v[i+1],v[i+2]);
    if(!Number.isFinite(top)||top<0||v[i+3]!==1)invalid++;
    peak=Math.max(peak,top);energy+=v[i+1];
    if(top>1){
      bright++;distinct.add(top);
      histogram[top<1.05?0:top<1.15?1:top<1.35?2:top<1.6?3:4]++;
    }
  }
  const rect=document.getElementById('hdrSteps').getBoundingClientRect(),steps=[];
  if(rect.width)for(let j=0;j<6;j++){
    const px=Math.floor((rect.x+rect.width*(j+.5)/6)*w/innerWidth);
    const py=Math.floor((rect.y+rect.height/2)*h/innerHeight);
    const i=py*bytesPerRow/2+px*4;
    steps.push([v[i],v[i+1],v[i+2],decode(v[i])]);
  }
  b.destroy();
  return {size:[w,h],format:src.format,tone:config.toneMapping.mode,space:config.colorSpace,
    peak,linearPeak:decode(peak),bright,distinct:distinct.size,histogram,invalid,avgGreen:energy/(w*h),steps};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const folder='review/HDR';
  await mkdir(folder,{recursive:true});
  const browser=await openBrowser();
  try{
    const page=await browser.newPage({offline:true,locale:'zh-CN',viewport:{width:1280,height:720}});
    const errors=monitor(page),network=[];
    page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url())});
    await page.addInitScript(installDisplay,false);
    const go=async()=>{
      await page.goto(pathToFileURL('dist/index.html').href+'?lab&silent&weather=1');
      await page.locator('#range[data-ready=true]').waitFor({timeout:48000});
    };
    const status=()=>page.evaluate(()=>__reed.display.status());
    const settle=()=>page.waitForFunction(()=>__reed.display.status().reason!=='checking');
    const shot=async label=>page.screenshot({path:folder+'/'+label+'.jpg',quality:94,type:'jpeg'});
    const results={};
    await go();
    console.log('initial',await status());
    assert.equal((await status()).reason,'system');
    await page.evaluate(()=>{__reed.step(.33);reportScreen(true)});
    await settle();
    console.log('promoted',await status());
    assert.equal((await status()).reason,'active');
    for(const sky of [1,2,3,4]){
      await page.evaluate(n=>{__reed.hunt.setWeather(n,true);__reed.step(.28)},sky);
      const f=results[sky]=await page.evaluate(readFrame);
      console.log(sky,f.peak,f.distinct,f.bright,f.histogram,f.invalid);
      assert.equal(f.invalid,0);
      assert.equal(f.format,'rgba16float');assert.equal(f.tone,'extended');
      assert.ok(f.avgGreen>.02&&f.linearPeak<=4.02);
      if(sky===1||sky===4)assert.ok(f.distinct>20);
    }
    await page.evaluate(()=>{__reed.hunt.setWeather(1,true);__reed.step(.16)});
    await shot('scene');
    await page.keyboard.press('p');
    await page.locator('#hdrOption').click();
    await page.locator('#hdrPattern').click();
    const calibrate=async key=>{
      const s=await status(),f=await page.evaluate(readFrame);
      results[key]=f;
      console.log(key,f.size,f.steps.map(a=>a[3].toFixed(3)));
      assert.equal(f.steps.length,6);
      f.steps.forEach(([r,g,b,x],j)=>{
        assert.equal(r,g);assert.equal(g,b);
        const expected=s.white*Math.pow(s.peak/s.white,j/5);
        assert.ok(Math.abs(x-expected)<.004*expected);
      });
    };
    await calibrate('default');
    await shot('panel');
    await page.evaluate(()=>{
      for(const [id,value] of [['hdrWhite',115],['hdrPeak',6]]){
        const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('input'));
      }
    });
    await calibrate('custom');
    for(const [width,height] of [[412,892],[844,390],[1280,720]]){
      await page.setViewportSize({width,height});
      await page.waitForFunction(w=>__reed.world.stats().w===w,width);
      await calibrate('resize'+width);await shot('ui'+width);
    }
    const time=await page.evaluate(()=>__reed.hunt.t);
    await page.click('[data-hdr=off]');assert.equal((await status()).reason,'off');
    await page.click('[data-hdr=on]');await settle();assert.equal((await status()).reason,'active');
    assert.equal(await page.evaluate(()=>__reed.hunt.t),time);
    await page.evaluate(()=>reportScreen(false));assert.equal((await status()).reason,'system');
    await page.evaluate(()=>reportScreen(true));await settle();assert.equal((await status()).reason,'active');
    await page.evaluate(()=>document.getElementById('hdrView').getContext('webgpu').getConfiguration().device.destroy());
    await page.waitForFunction(()=>__reed.display.status().reason==='lost');
    assert.ok(await page.locator('#hdrView').isHidden());
    await page.click('[data-hdr=on]');await settle();assert.equal((await status()).reason,'active');
    await page.keyboard.press('Escape');await page.keyboard.press('p');
    await page.evaluate(()=>__reed.step(.2));
    assert.ok(await page.evaluate(()=>!__reed.hunt.paused&&__reed.hunt.mode==='demo'));
    await go();
    const persisted=await status();
    assert.equal(persisted.mode,'on');assert.equal(persisted.white,1.15);assert.equal(persisted.peak,6);
    await page.keyboard.press('p');await page.click('#hdrOption');await page.click('#hdrDefaults');
    const defaults=await status();
    assert.equal(defaults.mode,'auto');assert.equal(defaults.white,1);assert.equal(defaults.peak,4);
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    await writeFile(folder+'/surface.json',JSON.stringify({notification:'synthetic',results,persisted,defaults,errors,network},null,2));
    console.log('HDR surface, display change, settings, recovery and offline checks passed');
  }finally{await browser.close()}
}
