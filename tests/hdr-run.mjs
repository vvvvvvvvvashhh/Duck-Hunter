// Offline, alternating identical workloads. One fence per six frames;
// in HDR also wait for the WebGPU canvas copy to complete.
import {openBrowser,monitor} from './browser.mjs';
import {installDisplay} from './hdr-display.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [tag='bench',set='03',total='66',reference='dist/Before/4d17b090153d/index.html',candidate='dist/index.html']=process.argv.slice(2);
const modes=(process.env.ORDER||'before,sdr,hdr,hdr,sdr,before').split(',');
const data=[];
await mkdir('review/HDR',{recursive:true});
for(const tier of set){
  for(const mode of modes){
    // Only one game lives at a time. Release the full graphics process
    // between runs so retained 4x FP16 surfaces don't compete for VRAM.
    const browser=await openBrowser(),errors=[];
    try{
      const page=await browser.newPage({offline:true,viewport:{width:1600,height:900},locale:'zh-CN'});
      errors.push(monitor(page));
      await page.addInitScript(installDisplay,mode==='hdr');
      await page.goto(pathToFileURL(mode==='before'?reference:candidate).href+'?lab&silent&trios&q='+tier);
      await page.waitForFunction(()=>window.__reed&&__reed.display?.status().reason!=='checking',null,{timeout:50000});
      const init=await page.evaluate(()=>{
        const r=__reed,w=r.world,h=r.hunt,gl=w.renderer.getContext(),hdr=w.stats().displayHDR;
        const gpu=hdr?document.getElementById('hdrView').getContext('webgpu').getConfiguration().device:null;
        const wait=()=>new Promise(resolve=>{
          const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
          const {port1,port2}=new MessageChannel();
          port1.onmessage=()=>{
            if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){port2.postMessage(1);return}
            gl.deleteSync(fence);port1.close();port2.close();resolve();
          };
          port2.postMessage(1);
        });
        const drain=async()=>{await Promise.all([wait(),gpu?.queue.onSubmittedWorkDone()])};
        h.setWeather(1,true);r.step(.59);
        window.measure=async block=>{
          const start=performance.now();
          for(let i=block*6;i<block*6+6;i++){
            if(i===42||i===51){
              const bird=w.marks().filter(a=>a.state==='fly'&&a.x>.05&&a.x<.95&&a.y<.6).sort((a,b)=>b.r-a.r)[0];
              if(bird)r.fire(bird.x,bird.y);
            }
            if(i===96)h.setWeather(2,true);
            if(i===174)h.setWeather(3,true);
            r.step(1/30);
          }
          const submit=performance.now();
          await drain();
          const end=performance.now(),s=w.stats();
          if(!!s.displayHDR!==!!hdr)throw Error('Display changed');
          return {ms:(end-start)/6,submit:(submit-start)/6,weather:h.weather.mode,
            time:h.t,hits:h.hitCount,load:h.dog.count,bed:w.bag.active.length,calls:s.calls,tris:s.triangles,samples:s.temporal};
        };
        const s=w.stats();
        return drain().then(()=>[!!hdr,s.width,s.height,s.outW,s.outH,s.samples]);
      });
      assert.equal(init[0],mode==='hdr');
      console.log(tier,mode,init.slice(1).join('/'));

      const batches=[];
      for(let j=0;j<+total+4;j++){
        const r=await page.evaluate(n=>measure(n),j);
        if(j>=4)batches.push(r);
      }
      const prev=data.find(a=>a.tier===tier);
      if(prev)for(let i=0;i<batches.length;i++){
        for(const k of ['time','hits','weather','samples','load'])assert.equal(batches[i][k],prev.batches[i][k]);
      }
      function stats(k){
        const seq=batches.map(b=>b[k]).sort((a,b)=>a-b);
        return [seq.reduce((a,b)=>a+b,0)/seq.length,seq[Math.floor(seq.length/2)],seq[Math.floor(seq.length*.95)]].map(n=>+n.toFixed(3));
      }
      assert.deepEqual(errors.flat(),[]);
      const summary={mode,ms:stats('ms'),submit:stats('submit'),calls:stats('calls')};
      console.log(tier,JSON.stringify(summary));
      data.push({tier,init,summary,batches});
      await writeFile('review/HDR/'+tag+'.json',JSON.stringify(data,null,2));
    }finally{await browser.close()}
  }
}
