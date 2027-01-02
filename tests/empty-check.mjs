import assert from 'node:assert/strict';
import {Hunt} from '../src/hunt.js';

let rounds=0;
const handlers={1:['ask'],2:['tilt','bow','shake'],3:['cover','peek','prance']};
for(const setup of [{},{pairs:true},{trios:true}])for(const fps of [24,30,60,120]){
  for(const play of ['watch','miss','partial','first','all']){
    const seen=[],heard=[],looked=new Set(),strikes=new Set(),shots=new Set();
    const h=new Hunt({...setup,emit:(name,value)=>{
      if(name!=='empty'&&name!=='woof')return;
      const n=h.flights[h.wave];
      assert.equal(h.mode,'play');
      assert.ok(n>=1&&!h.active()&&!h.waveHit&&!h.retrievals.length);
      assert.ok(h.birds.every(b=>b.state==='out'));
      const start=h.flights.slice(0,h.wave).reduce((a,b)=>a+b,0);
      assert.ok(h.results.slice(start,start+n).every(x=>x===-1));
      if(name==='empty')seen.push([h.wave,value]);
      else{
        assert.equal(h.dog.replyBeat,1);
        assert.equal(h.dog.question,0);
        assert.equal(h.dog.cover,n===3?1:0);
        assert.equal(h.dog.barkAt,h.t);
        assert.notEqual(heard.at(-1),h.wave);
        heard.push(h.wave);
      }
    }});
    h.start();
    const advance=()=>h.tick(1/fps);
    let paused=false,up=-1,on=-1;
    for(let i=0;i<fps*150&&h.mode==='play';i++){
      advance();
      const b=h.birds.find(b=>b.state==='fly'&&b.y<.55);
      if(b){
        assert.ok(!h.emptyPose&&h.emptyAt<0);
        if(play==='miss'&&!shots.has(h.wave)&&h.fire(-1))shots.add(h.wave);
        if(play==='all'||play==='partial'&&!strikes.has(h.wave)||play==='first'&&h.wave===0){
          const hits=h.hitCount;
          h.fire(b.slot);
          if(h.hitCount>hits)strikes.add(h.wave);
        }
      }
      if(!h.dog.cover)up=-1;
      if(!h.emptyPose)continue;
      if(h.dog.question>.95){
        assert.equal(heard.at(-1),h.wave);
        assert.ok(h.t-h.dog.barkAt>.3);
        if(Math.abs(h.dog.replyRoll)>.35&&Math.abs(h.dog.replyYaw)<.21)looked.add(h.wave);
      }
      assert.equal(h.whistle(),false);
      assert.equal(h.fire(-1),false);
      if(h.dog.cover>0&&up<0)up=h.time;
      if(h.dog.cover===1){
        if(on<0){
          on=h.time;
          assert.ok(Math.abs(on-up-.55)<1.01/fps);
        }
        assert.equal(h.dog.peek,1);
        if(!paused){
          const t=h.t,events=heard.length;
          h.pause(true);for(let k=0;k<2*fps;k++)advance();
          assert.equal(h.t,t);assert.equal(h.dog.cover,1);
          assert.equal(heard.length,events);h.pause(false);paused=true;
        }
      }else if(on>=0){
        assert.ok(Math.abs(h.time-on-.695)<1.01/fps);
        on=-1;
      }
    }
    assert.equal(h.mode,'end');
    for(let i=0;i<fps*2;i++)advance();
    const expected=[],barks=[],counter=[0,0,0,0];
    h.flights.forEach((n,i)=>{
      if(strikes.has(i))return;
      expected.push([i,handlers[n][counter[n]++%handlers[n].length]]);
      barks.push(i);
    });
    assert.deepEqual(seen,expected);assert.deepEqual(heard,barks);assert.deepEqual([...looked],barks);
    assert.equal(h.shots,play==='watch'?0:play==='all'?12:play==='first'?h.flights[0]:h.flights.length);
    assert.equal(h.bag.length,h.hitCount);
    assert.equal(new Set(h.bag.map(item=>item.slot)).size,h.hitCount);
    assert.equal(h.hitCount,play==='miss'?0:h.shots);
    h.start();
    assert.equal(h.bag.length,0);
    assert.equal(h.emptyAt,-1);assert.equal(h.dog.cover,0);assert.equal(h.dog.handler,0);
    assert.equal(h.dog.barkAt,-99);assert.equal(h.dog.question,0);assert.equal(h.dog.replyBeat,0);assert.equal(h.dog.pair,0);assert.equal(h.shots,0);
    rounds++;
  }
}
const h=new Hunt({trios:true});
h.start();
for(let i=0;i<900&&h.dog.cover!==1;i++)h.tick(1/60);
assert.equal(h.dog.cover,1);h.start();
for(let i=0;i<180;i++)h.tick(1/60);
assert.equal(h.emptyPose,null);assert.equal(h.dog.cover,0);assert.equal(h.dog.barkAt,-99);
console.log('Passed',rounds,'rounds at 24/30/60/120 Hz including no shots, miss, partial, prior hits, all hits, holds, pause and replay.');
