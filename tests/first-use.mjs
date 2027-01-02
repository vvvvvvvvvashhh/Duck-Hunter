import assert from 'node:assert/strict';
import {openBrowser,monitor} from './browser.mjs';
import {installDisplay} from './hdr-display.mjs';
import {pathToFileURL} from 'node:url';
import {writeFile,mkdir} from 'node:fs/promises';
const [tag='initial',file='dist/index.html',mode='hdr',tier='0',run='field']=process.argv.slice(2);
const browser=await openBrowser();
try{
 const p=await browser.newPage({offline:true,viewport:{width:766,height:434},deviceScaleFactor:1.65});
 const errors=monitor(p);
 await p.addInitScript(installDisplay,mode!=='off');
 await p.goto(pathToFileURL(file).href+'?lab&silent&q='+tier);
 await p.locator('#range[data-ready=true]').waitFor({timeout:50000});
 await p.waitForFunction(on=>window.__reed?.display.status().active===on,mode!=='off');
 await p.keyboard.press('1');
 if(run!=='fast')await p.evaluate(()=>__reed.step(.15));
 await p.keyboard.press('Enter');
 const result=await p.evaluate(run=>{
   const r=__reed,h=r.hunt,w=r.world,g=w.renderer,gl=g.getContext();
   const stages=[],programs=[],slow=[],inventory=[],shots=[];
   let obj,prevHit=0,stage='begin',serial=0,last=0;
   const seen=new Set(),forced=new Set(),probes=[];
   const leader=w.scene.children.filter(o=>o.name==='Mallard');
   // Drivers can invalidate a material when HDR promotion changes
   // targets. Request the exact isolated program on each slot once,
   // independently of the browser's first-visible-frame order.
   function probe(group){
     const mesh=group.children[0],slot=leader.indexOf(group);
     if(slot<0||mesh.material.name!=='Mallard plumage'||forced.has(slot))return;
     forced.add(slot);
     mesh.material.needsUpdate=true;
     const rt=g.getRenderTarget();
     const cache=g.properties.get(mesh.material).programs;
     probes.push([+h.time.toFixed(3),slot,rt.width,rt.height,rt.texture.type,rt.texture.colorSpace,cache?.size||0]);
   }
   const take=()=>[+h.time.toFixed(4),g.info.render.calls,stage,obj?.name||obj?.type,g.getRenderTarget()?.width??0];
   for(const [o,k] of [[g,'renderBufferDirect'],[g,'render'],[gl,'getProgramInfoLog'],[gl,'linkProgram'],[gl,'shaderSource']]){
     const f=o[k];
     o[k]=function(...a){
       if(k==='render'){
         stage=a[0].name||a[0].type;
         if(run==='probe'&&stage==='Mallard')probe(a[0]);
       }
       if(k==='renderBufferDirect'){
         obj=a[4];
         const key=[stage,obj.name||obj.type,obj.id,a[3].name,a[3].id].join('/');
         if(!seen.has(key)){seen.add(key);inventory.push([...take(),key])}
         if(h.time>20.038&&h.time<20.074)stages.push([...take(),key]);
       }
       if(k==='shaderSource')programs.push([...take(),a[1].length,a[1].slice(0,355)]);
       const t=performance.now(),v=f.apply(this,a),dt=performance.now()-t;
       if(dt>6)slow.push([...take(),k,+dt.toFixed(2)]);
       return v;
     };
   }
   while(h.mode==='play'&&h.time<(run==='short'?23:68)){
     const b=w.marks().filter(b=>b.state==='fly'&&b.x>.055&&b.x<.945&&b.y>.09&&b.y<.56&&h.birds[b.slot].age>.56).sort((a,b)=>b.r-a.r)[0];
     if(b&&h.ammo&&!h.reload&&h.cooldown<=0&&h.time-prevHit>.272){r.fire(b.x,b.y);prevHit=h.time;shots.push(+h.time.toFixed(3))}
     if((run==='rain'||run==='probe')&&h.time>24+serial*8&&serial<4){h.setWeather([2,3,4,1][serial++],true)}
     if(run==='fast'&&h.time<18&&!h.active()&&!h.retrievals.length)r.step(.13333);
     else r.step(1/60);
     if(h.time===last)break;last=h.time;
   }
   return {probes,stages,programs,inventory,shots,slow,hits:h.hitCount,n:g.info.programs.length};
 },run);
 await mkdir('review/HDR/hitches',{recursive:true});
 await writeFile('review/HDR/hitches/'+tag+'.json',JSON.stringify({...result,errors}));
 console.log('isolated tiles',result.probes);
 console.log('programs',result.programs.map(a=>a.slice(0,6)),'hits',result.hits,'slow',result.slow.sort((a,b)=>b.at(-1)-a.at(-1)).slice(0,5));
 assert.deepEqual(errors,[]);
 if(run==='probe'&&!tag.startsWith('pre-')){
   assert.equal(result.hits,12);
   assert.equal(result.probes.length,3);
   assert.ok(result.probes.every(a=>a.at(-1)>=2));
   assert.deepEqual(result.programs.filter(a=>a[0]>1||a[2]==='Mallard'),[]);
 }
}finally{await browser.close()}
