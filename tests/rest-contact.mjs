// Five sets of real release transforms. Perturb position, spin and velocity
// at the mouth, never once a duck is down. No renderer or frame clock.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Matrix4,Quaternion,Vector3} from 'three';
import {release,stepBed,makeBed,step} from '../src/soft-quarry.js';

const fixture=await readFile(new URL('rest-input.json',import.meta.url));
const sets=JSON.parse(fixture);
const runs=Number(process.argv[2]||1);
const digest=b=>createHash('sha256').update(b).digest('hex');
const report={input:digest(fixture),solver:digest(await readFile('src/soft-quarry.js')),step,rows:[]};
const coord=b=>b.nodes.flatMap(p=>p.p.toArray());
function run(index,seed){
  let state=seed;
  function noise(amp){
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return seed?(state/2147483648-1)*amp:0;
  }
  const {drops}=sets[index],bed=makeBed(drops[0].x),bodies=[];
  let next=0,last=0,spurious=0,drift=0,woke=0,rest=null;
  const exits=[];
  for(let j=0;j*step<drops.at(-1).t+110;j++){
    const t=j*step;
    while(next<drops.length&&drops[next].t<=t){
      const a=drops[next++];
      const b=release(a,{scale:a.scale,sign:1,center:new Vector3(),q:new Quaternion(),
        spin:new Vector3(),v:new Vector3(),bones:Array.from({length:8},()=>new Matrix4())},bed);
      const drift=new Vector3(noise(.016),noise(.008),noise(.016));
      const velocity=new Vector3(noise(.058),noise(.03),noise(.046));
      const spin=new Vector3(noise(.23),noise(.30),noise(.25));
      const mid=new Vector3().fromArray(a.n[1]);
      b.nodes.forEach((p,i)=>{
        p.p.fromArray(a.n[i]).add(drift);
        p.speed.fromArray(a.n[i],3).add(velocity).add(new Vector3().crossVectors(spin,p.p.clone().sub(mid)));
      });
      bodies.push(b);last=t;rest=null;
    }
    const asleep=bodies.every(b=>b.out||b.sleep);
    stepBed(bodies);
    if(asleep&&bodies.some(b=>!b.out&&!b.sleep))spurious++;
    for(const b of bodies){
      if(b.gone)continue;
      if(b.out){exits.push([b.site.id,j]);b.gone=true;continue}
      if(b.sleep){
        if(!b.sample)b.sample=coord(b);
        else if(j%12===0)for(let k=0;k<b.nodes.length;k++){
          const p=b.nodes[k].p;
          drift=Math.max(drift,Math.abs(p.x-b.sample[3*k]),Math.abs(p.y-b.sample[3*k+1]),Math.abs(p.z-b.sample[3*k+2]));
        }
      }else if(b.sample){woke++;b.sample=null}
    }
    if(next===drops.length&&rest===null&&bodies.every(b=>b.out||b.sleep))rest=+(t-last).toFixed(4);
  }
  const ids=bodies.filter(b=>!b.out).map(b=>b.site.id);
  const awake=bodies.filter(b=>!b.out&&!b.sleep).map(b=>b.site.id);
  report.rows.push({index,seed,ids,exits,awake,rest,spurious,woke,drift});
}
if(runs===1)run(3,17);
else for(let i=0;i<sets.length;i++)for(let seed=0;seed<runs;seed++)run(i,seed);
const failures=report.rows.filter(r=>r.awake.length||r.spurious||r.drift||r.exits.length+r.ids.length!==12);
const special=report.rows.find(r=>r.index===3&&r.seed===17);
report.summary={total:report.rows.length,failures:failures.length,
  latest:Math.max(...report.rows.map(r=>r.rest)),maxDrift:Math.max(...report.rows.map(r=>r.drift)),
  collisionWakes:report.rows.reduce((a,b)=>a+b.woke,0)};
console.log(report.summary,'seed 17',special?.rest,special?.ids);
await mkdir('review/HDR/hitches',{recursive:true});
await writeFile('review/HDR/hitches/rest-'+runs+'.json',JSON.stringify(report));
assert.deepEqual(failures,[]);
if(special)assert.deepEqual(special.ids,[4,11]);
