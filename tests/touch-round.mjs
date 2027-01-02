// Full touch sessions from the portable copy, with the real hit test.
import {session} from './session.mjs';
import assert from 'node:assert/strict';
const file=process.argv[2]||'dist/index.html';
const width=412,height=892;
const g=await session({file,width,height,touch:true,scale:1.35,quality:0,silent:true});
const page=g.page;
try{
  await page.context().setOffline(true);
  await page.locator('#gauge').tap();
  for(const hit of [true,false]){
    const start=await g.state();
    assert.equal(start.mode,'play');
    assert.equal(start.ammo,3);
    assert.equal(start.shots,0);
    const events=[],poses=new Set();
    let prev=-1;
    for(let i=0;i<730;i++){
      const state=await page.evaluate(()=>{
        const r=__reed,h=r.hunt;
        r.step(.111);
        const targets=r.world.marks().filter(b=>b.state==='fly');
        return {mode:h.mode,pose:h.emptyPose,active:h.active(),wave:h.wave,open:h.cooldown<=0&&h.ammo>0&&!h.reload,targets};
      });
      if(state.pose)poses.add(state.pose);
      if(state.mode==='end')break;
      if(!state.open||!state.active)continue;
      if(hit){
        const t=state.targets.filter(b=>b.x>.06&&b.x<.94&&b.y>.145&&b.y<.54).sort((a,b)=>b.r-a.r)[0];
        if(!t)continue;
        await page.touchscreen.tap(t.x*width,t.y*height);
      }else{
        if(prev===state.wave||!state.targets.length)continue;
        const choices=[.088,.222,.44,.67,.91].flatMap(x=>[.14,.295,.45].map(y=>({
          x,y,d:Math.min(...state.targets.map(b=>Math.hypot(width*(x-b.x),height*(y-b.y))))
        }))).sort((a,b)=>b.d-a.d);
        await page.touchscreen.tap(choices[0].x*width,choices[0].y*height);
        prev=state.wave;
      }
      const s=await g.state();
      events.push([s.waves,s.shots,s.hits]);
    }
    const end=await g.state();
    assert.deepEqual([...poses],hit?[]:['ask','tilt','bow','shake','cover']);
    console.log({poses:[...poses],hit,mode:end.mode,shots:end.shots,hits:end.hits,events,score:end.score,t:end.time});
    assert.equal(end.mode,'end');
    assert.equal(end.hits,hit?12:0);
    assert.deepEqual(end.results,Array(12).fill(hit?2:-1));
    assert.equal(end.shots,hit?12:7);
    await page.waitForTimeout(410);
    await page.screenshot({path:'review/搭爪/touch-end-'+(hit?'hit':'miss')+'.jpg',type:'jpeg',quality:94});
    if(hit)await page.locator('#mainAction').tap();
    else await page.locator('#replay').tap();
  }
  const fresh=await g.state();
  assert.equal(fresh.shots,0);
  assert.equal(fresh.ammo,3);
  assert.equal(fresh.mode,'play');
  assert.deepEqual(g.errors,[]);
  assert.deepEqual(g.requests,[]);
  console.log('Restart passed and no external requests.');
}finally{await g.close()}
