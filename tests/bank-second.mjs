import {openBrowser,monitor} from './browser.mjs';
import {installDisplay} from './hdr-display.mjs';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await openBrowser(),folder='review/HDR/second';
await mkdir(folder,{recursive:true});
try{
 const p=await browser.newPage({offline:true,viewport:{width:1280,height:720},locale:'zh-CN'});
 const errors=monitor(p);
 await p.addInitScript(installDisplay,true);
 await p.goto(pathToFileURL('dist/index.html').href+'?lab&silent&q=0');
 await p.waitForFunction(()=>window.__reed?.display.status().active);
 await p.keyboard.press('Enter');
 await p.keyboard.press('1');
 const frames=[];
 for(let i=0;i<30*17;i+=3){
   const block=await p.evaluate(()=>{
     const r=__reed,h=r.hunt,out=[];
     for(let i=0;i<3;i++){
       const b=h.birds.find(b=>b.state==='fly'&&b.age>.58&&b.y<.53&&b.y>.08);
       if(b&&h.ammo&&!h.reload&&h.cooldown<=0)h.fire(b.slot);
       r.step(1/30);
       const data=r.world.bag.active.map(b=>{
         const c=b.nodes[0].p.clone().lerp(b.nodes[1].p,.5);
         const x=c.toArray();
         c.project(r.world.camera);
         return {id:b.site.slot,x,uv:[.5+.5*c.x,.5-.5*c.y],asleep:b.sleep,hits:b.collisions};
       });
       out.push({t:h.time,delivered:h.bag.length,data});
     }
     return out;
   });
   frames.push(...block);
   if([318,366,372,378,387,393,405,432,477].includes(i+3))await p.screenshot({path:folder+'/'+(i+3)+'.jpg',type:'jpeg',quality:94});
 }
 const start=frames.findIndex(f=>f.delivered===2),at=frames[start];
 const summary={before:frames[start-1],at,after:frames[start+20],rest:frames.at(-1)};
 await writeFile(folder+'/test.json',JSON.stringify({summary,frames,errors}));
 console.log(JSON.stringify(summary));
 assert.ok(Math.abs(at.t-12.26667)<.05);
 assert.ok(frames.slice(start).every(f=>f.data.some(b=>Math.abs(b.x[0]-.59)<.26&&b.x[2]<-3.34)));
 assert.ok(frames.at(-1).data.every(b=>b.asleep));
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
