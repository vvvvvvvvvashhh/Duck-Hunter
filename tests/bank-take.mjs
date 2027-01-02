import {session} from './session.mjs';
import {encode} from './take-audio.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [id='bank',rate='30',exercise='trios',screen='wide']=process.argv.slice(2);
const base='review/HDR/'+id,fps=+rate,phone=screen==='phone';
const g=await session({width:phone?412:1280,height:phone?892:720,silent:true,touch:phone,quality:phone?0:3,exercise:exercise==='normal'?'':exercise});
await mkdir(base,{recursive:true});
const p=g.page;
try{
  await p.context().setOffline(true);
  if(exercise==='normal')await p.locator('#gauge').click();
  await p.keyboard.press('1');
  const pre=await p.evaluate(()=>({hits:0,t:__reed.hunt.t,n:__reed.hunt.flights.slice(0,2).reduce((a,n)=>a+n)}));
  const frames=[];
  for(let i=0;i<42*fps;i++){
    const entry=await p.evaluate(fps=>{
      const r=__reed,h=r.hunt,d=h.dog,w=r.world;
      if(h.wave<2){
        const b=h.birds.find(b=>b.state==='fly'&&b.age>.58&&b.y<.53&&b.y>.08);
        if(b&&h.ammo&&!h.reload&&h.cooldown<=0){
          const pt=w.marks().find(a=>a.slot===b.slot);
          r.moveScope(pt.x,pt.y);
          r.fire(pt.x,pt.y);
        }
      }
      r.step(1/fps);
      const jaw=w.dog.mouthSocket,pt=jaw.getWorldPosition(w.dog.gait.head.clone());
      const pos=a=>a.getWorldPosition(pt.clone()).toArray();
      const held=jaw.children.filter(c=>c.visible&&c.name==='Retrieve');
      return {t:h.t,time:h.time,wave:h.wave,count:h.bag.length,load:d.carry,unload:d.unload,drop:d.drop,bank:d.giveTo?.seats,
        held:held.map(pos),jaw:pt.toArray(),physics:w.bag.active.map(b=>({id:b.site.slot,age:b.age,sleep:b.sleep,hit:b.collisions,p:b.nodes.map(n=>n.p.toArray())})),rest:w.bag.group.children.filter(c=>c.visible).map(pos),phase:d.phase,
        head:w.dog.gait.yaw,chest:w.dog.gait.heading,wind:h.wind,weather:{...h.weather}};
    },fps);
    frames.push(entry);
    await p.screenshot({path:base+'/'+String(i).padStart(4,'0')+'.jpg',type:'jpeg',quality:95,timeout:20000});
    if(entry.wave>1&&i-frames.findIndex(f=>f.wave>1)>1.1*fps)break;
  }
  const cues=await p.evaluate(start=>__reed.cues.filter(c=>c.time>=start),pre.t);
  const log={fps,pre,frames,cues};
  await writeFile(base+'/log.json',JSON.stringify(log));
  console.log(pre,'frames',frames.length,'touch',frames.findIndex(f=>f.count>0),'wave',frames.findIndex(f=>f.wave>1),'errors',g.errors,'requests',g.requests);
  assert.equal(frames.at(-1).count,pre.n);assert.equal(frames.at(-1).wave,2);
  assert.deepEqual(g.errors,[]);assert.deepEqual(g.requests,[]);
  for(const f of frames){
    assert.ok(f.rest.length<=f.count);
    if(f.unload>.01&&f.load>0)assert.ok(f.held.length>0);
  }
  const actions=frames.flatMap((q,i)=>i&&q.rest.length!==frames[i-1].rest.length?[[i,+((i+1)/fps).toFixed(2),q.count,q.physics.map(b=>b.id)]]:[]);
  console.log('actions',JSON.stringify(actions));
  await writeFile(base+'/actions.json',JSON.stringify(actions));
  await encode(g,base,log);
}finally{await g.close()}
