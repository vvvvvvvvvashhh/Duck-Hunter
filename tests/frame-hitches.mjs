// Run in an isolated offline browser with its real frame clock. Set
// NATIVE_WINDOW=1 to test desktop HDR without emulating media queries.
import {chromium} from 'playwright';
import {openBrowser,monitor} from './browser.mjs';
import {installDisplay} from './hdr-display.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [tag='window',file='dist/index.html',mode='auto',scene='normal',duration='0']=process.argv.slice(2);
const native=process.env.NATIVE_WINDOW==='1';
const diag=process.env.TRACE_GL==='1';
const browser=native?await chromium.launch({
  executablePath:join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),headless:false,
  ignoreDefaultArgs:['--force-color-profile=srgb'],
  args:['--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-component-update',
    '--disable-features=CalculateNativeWinOcclusion','--disable-sync','--window-position=-2500,-600','--window-size=765,520']
}):await openBrowser();
const dir='review/HDR/hitches';
try{
  await mkdir(dir,{recursive:true});
  const p=await browser.newPage({offline:true,viewport:native?null:{width:1264,height:716}});
  const errors=monitor(p),requests=[];
  p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  if(!native)await p.addInitScript(installDisplay,mode!=='off');
  if(mode==='off')await p.addInitScript(()=>localStorage.setItem('wild-reed/hdr','off'));
  const url=pathToFileURL(file).href+'?profile&silent'+(scene==='trios'?'&trios':'')+(scene==='ultra'?'&q=3':'');
  const report={tag,hash:createHash('sha256').update(await readFile(file)).digest('hex'),mode,native,diag,scene,chrome:browser.version(),errors,requests};
  const t=Date.now();
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.locator('#range[data-ready=true]').waitFor({timeout:65000});
  await p.waitForFunction(on=>window.__reed&&__reed.display.status().active===on,mode!=='off',{timeout:14000});
  report.ready=Date.now()-t;
  report.start=await p.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio,matchMedia('(dynamic-range: high)').matches,__reed.display.status()]);
  console.log('Ready',tag,report.ready,JSON.stringify(report.start));
  await p.keyboard.press('1');if(scene!=='trios')await p.keyboard.press('Enter');
  report.run=await p.evaluate(({duration,scene,diag})=>new Promise((done,fail)=>{
    const r=__reed,w=r.world,h=r.hunt,g=w.renderer,gl=g.getContext(),t0=performance.now();
    const rows=[],slow=[],draws=[],hits=[],events=[],programs=[],allocations=[];
    let last=0,previous='',shaderCount=0,draw=0,prevShot=0,weather=0,hidden=false;
    const n=x=>+x.toFixed(2),elapsed=()=>n(performance.now()-t0);
    function hook(o,k,tag,watch=false){
      if(!o?.[k])return;
      const orig=o[k];
      o[k]=function(...a){
        const t=performance.now(),v=orig.apply(this,a),delta=performance.now()-t;
        if(delta>5||watch){
          let name=tag;
          if(k==='render')name+=' '+(a[0].name||a[0].type)+' '+(g.getRenderTarget()?.width||0);
          if(k==='renderBufferDirect')name+=' '+(a[3]?.name||a[4]?.name||a[4]?.type);
          if(k==='setRenderTarget')name+=' '+(a[0]?.width||0);
          const row=[n(t-t0),n(delta),h.wave,name];
          if(delta>5)slow.push(row);
          if(watch)allocations.push(row);
        }
        return v;
      };
    }
    const before=w.draw;
    w.draw=function(...args){
      const t=performance.now();
      const v=before.apply(this,args);
      draw=performance.now()-t;
      if(g.info.programs.length!==shaderCount){
        shaderCount=g.info.programs.length;
        programs.push([elapsed(),shaderCount,g.info.programs.at(-1)?.name]);
      }
      if(draw>12)draws.push([elapsed(),n(draw),h.wave,h.birds.map(b=>b.state),g.info.memory.textures,shaderCount]);
      return v;
    };
    if(!diag){
      hook(gl,'linkProgram','linkProgram',true);
      hook(gl,'getProgramInfoLog','getProgramInfoLog',true);
    }
    if(diag){
      for(const k of ['render','setRenderTarget','renderBufferDirect','clear'])hook(g,k,k);
      for(const [o,k] of [[w.display,'present'],[w.exposure,'begin'],[w.cast,'draw'],[w.medium,'draw'],[w.solarTree,'update'],[w.sunMap,'project']])hook(o,k,'pass '+k);
      for(const k of ['linkProgram','compileShader','texStorage2D','renderbufferStorage','texStorage3D','renderbufferStorageMultisample','bufferData'])hook(gl,k,k,true);
      for(const k of ['drawArrays','drawElements','drawElementsInstanced','getProgramParameter','getShaderParameter','getProgramInfoLog','getUniformLocation','getActiveUniform','getActiveAttrib','getParameter','blitFramebuffer','bindFramebuffer','generateMipmap','texSubImage2D','bufferSubData','getError','flush','useProgram','bindTexture','copyTexSubImage2D','drawBuffers','checkFramebufferStatus','texParameteri','createFramebuffer','createTexture','texImage2D','viewport','uniformMatrix4fv','clearColor','uniform3fv','deleteTexture','deleteFramebuffer'])hook(gl,k,k);
      if(window.GPUQueue)hook(GPUQueue.prototype,'copyExternalImageToTexture','transfer');
    }
    function tick(ts){
      try{
        const ms=ts-t0,t=h.time;
        if(document.hidden)hidden=true;
        const sig=[h.wave,h.birds.map(b=>b.state).join('/'),h.bag.length,w.bag.active.length,w.display.active,gl.drawingBufferWidth].join(' ');
        if(sig!==previous){events.push([n(ms),n(t),sig]);previous=sig}
        if(last)rows.push([n(ms),n(ts-last),n(draw),h.wave]);
        last=ts;
        if(scene==='rain'){
          const target=t<4?1:t<11?2:t<17?3:t<23?4:1;
          if(weather!==target){weather=target;h.setWeather(target,true);events.push([elapsed(),n(t),'weather '+weather])}
        }
        if(h.mode==='play'&&h.ammo>0&&!h.paused&&!h.reload&&h.cooldown<=0&&t-prevShot>.272){
          const pt=w.marks().filter(m=>m.state==='fly'&&m.x>.055&&m.x<.945&&m.y>.09&&m.y<.56&&h.birds[m.slot].age>.56).sort((a,b)=>b.r-a.r)[0];
          if(pt){const n0=h.hitCount;r.fire(pt.x,pt.y);prevShot=t;hits.push([n(t),pt.slot,h.hitCount>n0])}
        }
        if(h.mode==='end'||(duration&&ms>duration*1000)){
          const values=rows.filter(row=>row[0]>1200);
          const measure=k=>{
            const a=values.map(v=>v[k]).sort((a,b)=>a-b);
            return [a[Math.floor(a.length*.5)],a[Math.floor(a.length*.95)],a.at(-1),a.filter(v=>v>50).length];
          };
          return done({elapsed:elapsed(),hidden,hits,score:h.score,delivered:h.bag.length,mode:h.mode,active:w.display.active,
            frames:rows.length,interval:measure(1),draw:measure(2),programs,draws,events,slow,allocations,rows});
        }
        if(ms>97000)return fail(Error('round timeout'));
        requestAnimationFrame(tick);
      }catch(e){fail(e)}
    }
    requestAnimationFrame(tick);
  }),{scene,diag,duration:Number(duration)});
  const a=report.run;
  await writeFile(dir+'/'+tag+'.json',JSON.stringify(report));
  console.log('interval, draw, deliveries',a.interval,a.draw,a.delivered,'longest',JSON.stringify(a.slow.sort((l,r)=>r[1]-l[1]).slice(0,6)));
  if(!tag.startsWith('pre-')){
    assert.deepEqual(a.allocations.filter(row=>row[3]==='linkProgram'&&row[0]>1000),[],'new in-round shader');
    assert.ok(a.draw[2]<300,'blocked while drawing');
    assert.ok(!a.rows.some(row=>row[1]>500),'refresh stalled');
    if(!Number(duration)&&scene==='normal'){
      assert.ok(a.events.some(e=>e[2].includes('3 fly/fly/')),'missed the first pair');
      assert.ok(a.events.some(e=>e[2].includes('fly/fly/fly')),'missed the trio');
      assert.equal(a.hits.filter(h=>h[2]).length,12);
    }
  }
  assert.equal(a.active,mode!=='off');assert.equal(a.hidden,false);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  if(!Number(duration))assert.equal(a.delivered,12);
}finally{await browser.close()}
