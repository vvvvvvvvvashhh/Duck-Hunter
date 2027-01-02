import {session} from './session.mjs';
import assert from 'node:assert/strict';
const g=await session({file:'dist/index.html',width:1100,height:680,quality:0});
try{
  const p=g.page;
  await p.context().setOffline(true);
  await p.evaluate(()=>{
    const start=AudioBufferSourceNode.prototype.start;
    window.calls=[];
    AudioBufferSourceNode.prototype.start=function(...args){
      const r=__reed,c=r.cues.at(-1);
      if(c?.name==='bark'&&Math.abs(c.time-r.hunt.t)<1e-6&&r.hunt.emptyPose){
        const pcm=this.buffer.getChannelData(0);
        let energy=0;
        for(let j=0;j<pcm.length;j++)energy+=pcm[j]*pcm[j];
        calls.push({wave:r.hunt.wave,pitch:this.playbackRate.value,mode:r.hunt.mode,seconds:this.buffer.duration,rms:Math.sqrt(energy/pcm.length)});
      }
      return start.apply(this,args);
    };
  });
  await p.locator('#gauge').click();
  for(const muted of [false,true]){
    if(muted)await p.keyboard.press('m');
    await p.evaluate(()=>{
      const h=__reed.hunt;
      for(let i=0;i<11000&&h.emptyPose!=='cover';i++)h.tick(1/120);
      for(let i=0;i<150;i++)h.tick(1/120);
      __reed.render();
    });
    assert.equal((await p.evaluate(()=>calls.length)),7);
    await p.keyboard.press('p');
    const time=(await g.state()).time;
    await g.step(1.2);
    assert.equal((await g.state()).time,time);
    await p.keyboard.press('p');
    await p.evaluate(()=>{const h=__reed.hunt;for(let i=0;i<280;i++)h.tick(1/120);__reed.render()});
    const events=await p.evaluate(()=>calls);
    console.log('Muted',muted,'cumulative calls',events.length);
    assert.deepEqual(events.map(e=>e.wave),[0,1,2,3,4,5,6]);
    assert.ok(events.every(e=>e.mode==='play'&&e.rms>.01));
    assert.equal((await g.state()).mode,'end');
    await p.locator('#replay').click();
    assert.equal((await g.state()).dog.cover,0);
  }
  assert.deepEqual(g.errors,[]);assert.deepEqual(g.requests,[]);
}finally{await g.close()}
