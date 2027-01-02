import assert from 'node:assert/strict';
import {Hunt} from '../src/hunt.js';
import {species} from '../src/flyway.js';

assert.equal(Math.min(...species.map(s=>s.size)),.70);
assert.equal(Math.max(...species.map(s=>s.size)),1);
let late=0,singles=0,miss=0,turns=0;
const unique=new Set();
for(let seed=0;seed<90;seed++){
  const offers=[];
  const h=new Hunt({seed,emit(name,d){
    if(name==='present')offers.push([d.count,d.kind,d.secondKind]);
  }});
  h.setAspect([.45,.8,1.78,2.2][seed%4]);
  h.start();
  const {routes,kinds}=h.deck;
  unique.add(routes.join('.'));
  assert.equal(new Set(routes).size,12);
  assert.equal(new Set(kinds).size,species.length);
  assert(kinds.every((k,i)=>i===0||k!==kinds[i-1]));
  h.wave=3;h.flush();
  const [a,b]=h.birds;
  let count=0,firstTime=-1;
  for(let frame=0;frame<1700&&h.wave===3;frame++){
    h.tick(1/120);
    for(const bird of [a,b]){
      assert.ok(Number.isFinite(bird.x+bird.z+bird.y+bird.phase+bird.yaw));
      if(bird.state==='fly'&&bird.launchDir!==bird.dir)turns++;
    }
    if(count===0&&a.state==='fly'&&a.y<.505&&a.x>.08&&a.x<.92){
      if(seed%3===2){
        h.fire(-1);assert.equal(a.escapes.length,1);
        count=-1;
      }else{
        h.fire(0);count=1;firstTime=h.time;
      }
    }
    if(count===1&&seed%3===0&&b.state==='fly'&&b.age>b.duration*.664&&b.x>.04&&b.x<.96&&b.y<.58){
      assert(h.time-firstTime>1.1);
      assert.equal(offers.length,0);
      h.fire(1);count=2;
    }
  }
  assert.equal(h.wave,4);
  if(seed%3===0){assert.deepEqual(offers,[[2,kinds[3],kinds[4]]]);late++}
  else if(seed%3===1){assert.equal(offers.length,1);assert.equal(offers[0][0],1);singles++}
  else{assert(!offers.length);miss++}
  h.start();
  assert.equal(h.dog.count,0);assert.equal(h.retrievals.length,0);
  assert.equal(h.ammo,3);assert.equal(h.score,0);
}
assert.equal(unique.size,90);assert(turns>0);
for(let i=0;i<18;i++){
  const offerings=[];
  const h=new Hunt({pairs:true,seed:i+420,emit(e,d){if(e==='present')offerings.push(d.count)}});
  h.setAspect(i%2?16/9:9/16);
  h.start();
  for(let f=0;h.mode!=='end'&&f<120*90;f++){
    h.tick(1/120);
    const b=h.birds.find(b=>b.state==='fly'&&b.x>.11&&b.x<.89&&b.y<.51);
    if(b)h.fire(b.slot);
  }
  assert.equal(h.mode,'end');
  assert.equal(h.hitCount,12);
  assert.deepEqual(offerings,[2,2,2,2,2,2]);
}
console.log({late,singles,miss,decks:unique.size,duetRounds:18});
