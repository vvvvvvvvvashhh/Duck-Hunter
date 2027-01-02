import assert from 'node:assert/strict';
import {Vector3,Quaternion,Matrix4,Euler} from 'three';
import {release,stepBed,step,bankHeight} from '../src/soft-quarry.js';
function load(id,x=.55,y=.52,z=-3.56,terrain=bankHeight){
  const scale=[.8,1.04,.94,1.18][id%4];
  return release({slot:id},{
    scale,sign:id%2?-1:1,center:new Vector3(x,y,z),
    q:new Quaternion().setFromEuler(new Euler(.23,.07+.13*id,-.22,'YXZ')),
    v:new Vector3(.07,-.246,.146),spin:new Vector3(.38,1.01,-.68),
    bones:Array.from({length:8},()=>new Matrix4())
  },terrain);
}
function track(b){return b.nodes.map(p=>p.p.toArray())}
const flat=()=>.14,rest=load(0,.51,.53,-3.41,flat);
const bed=[rest];
let steps=0;
while(!rest.sleep&&steps++<120*7)stepBed(bed);
assert.ok(rest.sleep,'flat bed must lock when still');
const frozen=track(rest);
for(let i=0;i<120*12;i++)stepBed(bed);
assert.deepEqual(track(rest),frozen);
const drop=load(1,.512,.57,-3.424,flat);
bed.push(drop);
for(let i=0;i<120;i++)stepBed(bed);
assert.ok(rest.collisions>0);assert.notDeepEqual(track(rest),frozen);
for(let i=0;i<120*12;i++)stepBed(bed);
console.log('level bed',{sleepAt:steps*step,driftOver12s:0,afterPush:bed.map(x=>[x.collisions,x.sleep])});
assert.ok(bed.every(x=>x.sleep));
const result=bed.map(track);
for(let i=0;i<600;i++)stepBed(bed);
assert.deepEqual(bed.map(track),result);
function play(pattern){
  let time=0,tick=0,index=0,remaining=0,worst=0,velocity=0;
  const loads=Array.from({length:12},(_,i)=>load(i,.35+.034*i));
  const exits=[];
  while(time<9){
    const dt=pattern[index++%pattern.length];
    time+=dt;remaining+=dt;
    while(remaining+1e-9>=step&&tick<1080){
      remaining-=step;tick++;
      for(const b of loads){
        if(b.out)continue;
        stepBed([b]);
        for(const p of b.nodes){
          worst=Math.max(worst,bankHeight(p.p.x,p.p.z)+p.r-p.p.y);
          velocity=Math.max(velocity,p.speed.length());
        }
        if(b.out)exits.push([b.site.slot,tick]);
      }
    }
  }
  assert.ok(worst<.004&&velocity<2.01);
  const rested=loads.filter(b=>!b.out);
  assert.ok(rested.every(b=>b.sleep));
  const positions=rested.map(track);
  for(let i=0;i<120;i++)stepBed(rested);
  assert.deepEqual(rested.map(track),positions);
  return {exits,worst,velocity,rested:rested.map(b=>b.site.slot)};
}
const controls=play([1/60]);
console.log(controls);
assert.ok(controls.exits.length>0&&controls.rested.length>0);
assert.equal(controls.exits.length+controls.rested.length,12);
for(const rates of [[1/15],[1/24],[1/30],[1/120],[.016,.033,.080,.011,.042,.069]])assert.deepEqual(play(rates),controls);
console.log('Same contact and exit times under all frame patterns.');
