import {session} from './session.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

await mkdir('review/HDR',{recursive:true});
const results=[];
for(const phone of [false,true]){
  const g=await session({width:phone?412:1280,height:phone?892:720,touch:phone,quality:phone?0:3,silent:true});
  try{
    const p=g.page;
    await p.context().setOffline(true);
    await p.locator('#gauge').click();
    const data=await p.evaluate(phone=>{
      const r=__reed,w=r.world,h=r.hunt;
      const still=new Map(),drift=[],delivered=new Set(),retired=new Set(),events=[];
      const cadence=phone?[1/18,1/30,.043,.078,.023,.051]:[1/30];
      let prev=[],paused=false,live=0,hits=0,contacts=0,tail=0,steps=0;
      for(let i=0;i<2450;i++){
        const b=h.birds.find(b=>b.state==='fly'&&b.y<.54&&b.age>.58);
        if(b&&h.ammo&&!h.reload&&h.cooldown<=0)h.fire(b.slot);
        const dt=cadence[i%cadence.length];
        for(let t=0;t<dt-1e-7;t+=1/120)h.tick(Math.min(1/120,dt-t));
        w.tick(dt);
        const now=w.bag.active.map(b=>b.site.slot);
        for(const id of now)if(retired.has(id))throw Error('reappeared '+id);
        for(const item of w.bag.active){
          const id=item.site.slot;
          delivered.add(id);
          if(item.nodes.length!==15)throw Error('lost articulation');
          if(!item.mesh.position.toArray().every(Number.isFinite))throw Error('nonfinite');
          if(item.mesh.material.uniforms.breed.value!==item.site.kind)throw Error('breed');
          if(item.collisions)contacts++;
          if(item.sleep){
            const snapshot=item.nodes.map(n=>n.p.toArray());
            if(!still.has(id)||still.get(id).at!==item.collisions){
              const sample={id,start:h.time,at:item.collisions,keel:snapshot[0],bill:snapshot[12],span:0,max:0,snapshot};
              drift.push(sample);still.set(id,sample);
            }
            const sample=still.get(id);
            sample.span=h.time-sample.start;
            for(let j=0;j<15;j++)for(let k=0;k<3;k++)
              sample.max=Math.max(sample.max,Math.abs(snapshot[j][k]-sample.snapshot[j][k]));
          }else still.delete(id);
        }
        if(prev.some(id=>!now.includes(id))||now.some(id=>!prev.includes(id))){
          for(const id of prev)if(!now.includes(id))retired.add(id);
          events.push({time:h.time,hits:h.hitCount,score:h.score,delivered:h.bag.length,now});
          w.draw();
        }
        live=Math.max(live,now.length);
        if(!paused&&now.length===2){
          const pos=()=>JSON.stringify(w.bag.active.map(x=>x.nodes.map(n=>n.p.toArray())));
          const before=pos();h.pause(true);
          for(let k=0;k<5;k++){h.tick(.1);w.tick(0)}
          if(before!==pos())throw Error('pause drift');
          h.pause(false);paused=true;
        }
        prev=now;steps++;
        if(h.mode==='end'&&(tail+=dt)>2.25)break;
      }
      const out={drift:drift.map(({snapshot,...q})=>q),end:w.bag.active.map(b=>[b.site.slot,b.sleep,b.center.toArray()]),phone,steps,hits:h.hitCount,n:h.bag.length,live,delivered:[...delivered],retired:[...retired],paused,contacts,events};
      h.start();w.tick(0);
      out.reset=h.bag.length+w.bag.active.length+w.bag.group.children.length;
      return out;
    },phone);
    results.push(data);
    console.log(JSON.stringify({...data,events:undefined,drift:undefined}));
    await writeFile('review/HDR/bag-round.json',JSON.stringify(results,null,2));
    assert.equal(data.hits,12);assert.equal(data.n,12);
    assert.equal(data.delivered.length,12);assert.equal(data.retired.length+data.end.length,12);
    assert.ok(data.retired.length>=6&&data.end.length>0);
    assert.ok(data.drift.some(b=>b.span>1)&&data.drift.every(b=>b.max===0));
    assert.ok(data.events.every(e=>e.now.length>0),'all loads lost');
    assert.ok(data.end.every(b=>b[1]),'unsettled bed');
    assert.ok(data.paused&&data.live<=7);assert.equal(data.reset,0);
    assert.deepEqual(g.requests,[]);assert.deepEqual(g.errors,[]);
  }finally{await g.close()}
}
