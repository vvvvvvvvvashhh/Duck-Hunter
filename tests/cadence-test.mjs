import assert from 'node:assert/strict';
import {cadence} from '../src/cadence.js';
const auto=cadence();
let level=auto.reset();
function run(n,dt){
  const switches=[];
  for(let i=0;i<n;i++){
    const q=auto.sample(typeof dt==='function'?dt(i):dt);
    if(q){level=q;switches.push(q)}
  }
  return switches;
}
assert.deepEqual(run(2400,i=>i%130===0?.076:1/60),[]);
assert.deepEqual(run(225,1/40),[.893,.784]);
assert.deepEqual(run(90,1/29),[.703]);
assert.deepEqual(run(20,.216),[]);
assert.deepEqual(run(860,1/60),[.784]);
assert.deepEqual(run(120,1/45),[.703]);
assert.deepEqual(run(1800,1/60),[]);
assert.deepEqual(run(2000,1/60),[.784,.893]);
assert.deepEqual(run(1870,1/90),[1]);
assert.equal(level,1);
assert.deepEqual(run(270,1/30),[.893,.784,.703]);
assert.equal(auto.reset(),1);
console.log('Automatic resolution, transient stalls, steady recovery, backoff and reset passed.');
