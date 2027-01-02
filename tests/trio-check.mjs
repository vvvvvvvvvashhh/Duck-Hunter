import assert from 'node:assert/strict';
import {Hunt} from '../src/hunt.js';

let shortest=Infinity,shortestClear=Infinity,mean=0;
const dt=1/100;
for(let seed=0;seed<240;seed++){
  const returned=[],caught=[],hits=[];
  const h=new Hunt({seed,emit(name,d){
    if(name==='take')caught.push(d.picked);
    if(name==='hit')hits.push(d.index);
    if(name==='present'){
      assert(!h.active());
      returned.push(d.count);
    }
  }});
  h.setAspect([.451,.8,1,1.777,2.333][seed%5]);
  h.start();h.wave=6;h.flush();
  const flight=h.birds;
  assert.deepEqual(flight.map(b=>b.index),[9,10,11]);
  const mask=seed%8;
  let overlap=0,clear=0;
  for(let i=0;i<1600&&h.mode==='play';i++){
    h.tick(dt);
    let visible=flight.filter(b=>b.state==='fly'&&b.x>.052&&b.x<.948&&b.y<.563);
    if(visible.length===3){
      overlap+=dt;
      const separated=visible.every((a,k)=>visible.slice(k+1).every(b=>Math.hypot((a.x-b.x)*h.aspect,a.y-b.y)>.088));
      if(separated)clear+=dt;
    }
    if(h.time<1.37||h.cooldown>0)continue;
    if(seed%3===0)visible.reverse();
    const b=visible.find(b=>mask&(1<<b.slot));
    if(b)h.fire(b.slot);
  }
  const count=Number(!!(mask&1))+Number(!!(mask&2))+Number(!!(mask&4));
  assert.equal(h.mode,'end');
  assert.equal(h.hitCount,count);
  assert.equal(h.results.filter(n=>n===2).length,count);
  assert.deepEqual(caught,hits);
  assert.deepEqual(returned,[[],[1],[2],[2,1]][count]);
  if(!count){
    shortest=Math.min(overlap,shortest);
    shortestClear=Math.min(clear,shortestClear);
    mean+=overlap/30;
  }
}
assert(shortest>.6);assert(shortestClear>.5);
console.log({trios:240,shortestOverlap:+shortest.toFixed(2),average:+mean.toFixed(2),separable:+shortestClear.toFixed(2)});
