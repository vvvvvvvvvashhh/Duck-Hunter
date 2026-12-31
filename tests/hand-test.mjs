import assert from 'node:assert/strict';
import {createAimer,readPose,REACH} from '../src/handGesture.js';
import {random,clamp} from '../src/math.js';
import {hand,gaussian} from './hand-model.mjs';

// Play a scripted hand to the aimer and collect its shots.
function play(script,{fps=30,time=2,aimer=createAimer(),start=10,each=()=>{}}={}){
  const shots=[];
  for(let i=0;i<time*fps;i++){
    const t=i/fps,pose=script(t);
    if(!pose)continue;
    const {image,world}=hand(pose),shot=aimer.sample(image,world,start+t);
    if(shot)shots.push({t,...shot});
    each(t,aimer.place(start+t),aimer);
  }
  return shots;
}
const drop=(t,at,fall=.09,stay=.12)=>t<at?1:t<at+fall?1-(t-at)/fall:t<at+fall+stay?0:Math.min(1,(t-at-fall-stay)/.1);
const views=[0,.5,-.5,1,-1,1.5,-1.5].flatMap(yaw=>[-.35,0,.35].map(tilt=>({yaw,tilt})));

const read=pose=>{const {image,world}=hand(pose);return readPose(image,world)};
assert.equal(read({}).gun,true);
assert.equal(read({open:true}).gun,false);

// One drop of the thumb is one shot, from any side and at any camera rate.
for(const view of views)for(const fps of [15,24,30,60])for(const fall of [.05,.09,.2]){
  const noise=gaussian(random(5)),label=JSON.stringify({view,fps,fall});
  const shots=play(t=>({...view,noise,thumb:Math.min(drop(t,.8,fall),drop(t,1.6,fall))}),{fps,time:2.6});
  assert.equal(shots.length,2,label);
  assert.ok(shots[0].t<.8+fall+1.5/fps,label);
}

// A resting hand neither fires nor shakes the sight.
let widest=0;
for(let seed=1;seed<=12;seed++){
  const noise=gaussian(random(seed)),seen=[];
  assert.equal(play(()=>({...views[seed],noise}),{time:20,each:(t,a)=>{if(t>1)seen.push(a.x)}}).length,0);
  const mean=seen.reduce((s,x)=>s+x,0)/seen.length;
  widest=Math.max(widest,Math.sqrt(seen.reduce((s,x)=>s+(x-mean)**2,0)/seen.length));
}
assert.ok(widest<.0045,'jitter '+widest);

// An open hand that waves its thumb is not a gun.
assert.equal(play(t=>({open:true,thumb:drop(t%1,.4)}),{time:6}).length,0);

// Neither is a turn of the wrist a shot.
for(const yaw of [0,.8,1.5])for(const way of [-1,1]){
  const noise=gaussian(random(3));
  assert.equal(play(t=>({yaw,noise,roll:way*1.4*clamp((t-1)/.35)}),{time:3}).length,0,JSON.stringify({yaw,way}));
}

// Fire while following a duck. The falling thumb also nudges the knuckle.
let worst=0;
for(const pace of [-.4,-.2,0,.2,.4]){
  const noise=gaussian(random(9)),path=t=>.5+pace*REACH.w*(t<.7?0:t-.7);
  const [shot]=play(t=>{
    const thumb=drop(t,1.3);
    return {x:path(t),y:.5+(1-thumb)*.02,thumb,noise};
  },{time:1.7});
  worst=Math.max(worst,Math.abs(shot.x-(REACH.homeX+pace*(shot.t-.7))),Math.abs(shot.y-REACH.homeY));
}
assert.ok(worst<.028,'aim error '+worst);

// Every corner of the screen is in reach wherever the player sits.
for(const [sx,sy] of [[.5,.5],[.2,.7],[.85,.8],[.9,.15]]){
  const aimer=createAimer();
  play(()=>({x:sx,y:sy}),{aimer,time:1});
  let clock=11;
  for(const [cx,cy] of [[0,0],[1,0],[1,1],[0,1]]){
    let end;
    const ax=aimer.box.x+(cx-.5)*REACH.w,ay=aimer.box.y+(cy-.5)*REACH.h;
    play(()=>({x:clamp(ax),y:clamp(ay)}),{aimer,start:clock,time:1,each:(t,a)=>{end={...a}}});
    clock+=1;
    assert.ok(Math.abs(end.x-cx)<.01&&Math.abs(end.y-cy)<.01,JSON.stringify({sx,sy,cx,cy,end}));
    assert.ok(ax>0&&ax<1&&ay>0&&ay<1);
  }
}

// A brief dropout keeps the mapping and never fires by itself.
{
  const aimer=createAimer(),ends=[];
  assert.equal(play(t=>t>1&&t<1.8?null:{x:t<.6?.5:.6,thumb:1},{aimer,time:3,each:(t,a)=>ends.push(a.x)}).length,0);
  assert.ok(Math.abs(ends.at(-1)-(.5+.1/REACH.w))<.01);
  assert.equal(aimer.seen(13.2),true);
  assert.equal(aimer.seen(14),false);
}
console.log('Hand passed: '+views.length+' views, jitter '+widest.toFixed(4)+', moving aim error '+worst.toFixed(4));
