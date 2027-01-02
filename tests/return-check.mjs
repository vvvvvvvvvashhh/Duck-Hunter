// Check the retrieve as a sequence, including a late second shot, taking
// the trailing duck first, variable frame intervals and weather changes.
import assert from 'node:assert/strict';
import {Hunt} from '../src/hunt.js';
let trips=0,doubles=0,wasHen=0,minGap=Infinity;
for(let n=0;n<30;n++){
  const hits=[],seen=[],landings=new Map(),picked=new Set(),shown=new Map();
  const order=[],dz=[1/30,1/60,1/90,1/120,1/40,1/53,1/24];
  let last=-1,offers=0,paused=false,puffs=0,singlesWithDown=0;
  function record(type,data){
    if(type==='hit'){
      hits.push({id:data.index,hen:!!data.hen,lane:data.path.lane});
      order.push(data.index);
    }
    if(type==='land')landings.set(data.index,h.time);
    const j=h.retrievals[0];
    if(type==='take'){
      const target=j.items[j.leg],id=target.slot;
      assert.equal(id,data.picked);
      assert.ok(landings.has(id)&&!picked.has(id));
      const gap=h.time-landings.get(id);
      minGap=Math.min(minGap,gap);
      assert.ok(gap>=.24,'dog got to the bird too soon');
      assert.ok(Math.abs(target.lane-data.x)<.048,'pickup in wrong track');
      picked.add(id);
    }
    if(type==='present'){
      assert(!h.active());
      assert.equal(data.count,j.items.length);
      assert.ok(data.carry>.985&&data.rise>.739);
      assert.ok(!shown.has(j.slot)&&h.time-last>.75);
      for(const [i,item] of j.items.entries()){
        assert(picked.has(item.slot));
        assert.equal(item.kind,i?data.secondKind:data.kind);
        assert.equal(item.size,i?data.secondSize:data.size);
        assert.equal(item.slot,order.shift());
        seen.push({id:item.slot,hen:item.hen,lane:item.lane});
        wasHen+=+item.hen;
      }
      offers++;if(data.count===2)doubles++;
      else if([0,5,11].includes(j.slot))singlesWithDown++;
      shown.set(j.slot,0);last=h.time;
    }
    if(type==='snort'){
      assert.equal(j.items.length,1,'a dog with a double grip should not toss the birds');
      puffs++;
    }
  }
  const h=new Hunt({seed:1985+21*n,emit:record});
  const aspect=[.452,.8,1,16/9,2.39][n%5];
  h.setAspect(aspect);
  h.setWeather(n%5,true);
  h.start(n%2===0);
  for(let i=0;h.time<85&&h.mode!=='end';i++){
    const interval=n%3===0?dz[i%dz.length]:dz[n%4];
    for(let t=0;t<interval-1e-7;t+=1/120)h.tick(Math.min(1/120,interval-t));
    const queue=h.retrievals.length,d=h.dog;
    assert.ok(queue<=2&&Number.isFinite(d.z+d.rise+d.x+d.vel));
    if(d.carry>.93&&queue){
      const slot=h.retrievals[0].slot;
      if(shown.has(slot)&&d.rise>.894)shown.set(slot,shown.get(slot)+interval);
      if(!paused&&slot===3){
        paused=true;h.pause(true);
        const time=h.time;h.tick(.421);assert.equal(time,h.time);h.pause(false);
        h.whistle();h.sweep();
      }
      if(n%2&&d.proud>.643)d.patAt=h.t;
    }
    const targets=h.birds.filter(b=>b.state==='fly'&&b.x>.026&&b.x<.974&&b.y<.56);
    if(n%3===1&&h.birds.some(b=>b.state==='wait'))continue;
    const b=n%3===1?targets.at(-1):targets[0];
    if(b&&b.age>=(n%3===2?1.48:.28)&&!h.reload&&h.ammo&&h.cooldown<=0)h.fire(b.slot);
  }
  assert.equal(h.mode,'end');assert.equal(h.hitCount,12);
  assert.equal(offers,8);assert.equal(puffs,singlesWithDown);assert.equal(order.length,0);
  assert.deepEqual(seen,hits);
  assert.deepEqual(h.bag.map(p=>p.slot),hits.map(p=>p.id));
  assert.deepEqual(h.bag.map(p=>p.hen),hits.map(p=>p.hen));
  for(const duration of shown.values())assert.ok(duration>.39,'a return vanished too early');
  trips+=seen.length;
}
assert.equal(doubles,120);
console.log(JSON.stringify({rounds:30,trips,doubles,wasHen,minGap:+minGap.toFixed(3)}));
