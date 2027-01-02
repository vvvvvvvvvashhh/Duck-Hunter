// Deterministic in-game frames, never source assets. Run after npm run build:ab.
import {session} from './session.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [label='B',file='dist/Duck-Hunter-'+label+'.html',quality='3',w='1920',take='all']=process.argv.slice(2);
const dir='review/'+label;
await mkdir(dir,{recursive:true});
const g=await session({width:+w,height:Math.round(w*9/16),locale:'en-US',file,quality:+quality,silent:true});
const p=g.page;
const data={};
try{
  await p.keyboard.press('h');
  async function grab(name){
    const s=await g.state();
    data[name]={t:s.t,mode:s.mode,hits:s.hits,dog:[s.dog.x,s.dog.rise,s.dog.count],birds:s.birds.map(b=>[b.x,b.y,b.r,b.kind]),q:s.graphics.quality};
    data[name].pose=await p.evaluate(()=>{
      const {hunt:h,world:w}=window.__reed;
      return {
        weather:[h.weather.mode,h.weather.skyTime,h.weather.overcast,h.weather.rain,h.weather.gold],
        birds:h.birds.map(b=>[b.state,b.z,b.roll,b.yaw,b.pitch,b.phase,b.size]),
        dog:[h.dog.z,h.dog.turn,h.dog.carry,h.dog.pair,h.dog.kind,h.dog.secondKind],
        camera:w.camera.matrixWorld.elements.concat(w.camera.projectionMatrix.elements)
      };
    });
    await p.screenshot({path:dir+'/'+name+'.jpg',type:'jpeg',quality:97});
  }
  await g.step(.214);
  await grab('flight');
  const duck=(await g.state()).birds[0];
  await p.mouse.click(duck.x*w,duck.y*Math.round(w*9/16));
  assert.equal((await g.state()).hits,1);
  await g.step(2.325);
  await grab('single');
  await p.evaluate(()=>{
    const r=__reed,h=r.hunt;
    h.start();h.wave=3;h.flush();r.step(.988);
    let i=0;
    while(i++<120&&h.dog.phase!=='offer'){
      const b=h.birds.find(x=>x.state==='fly'&&x.x>.126&&x.x<.85&&x.y<.56);
      if(b)h.fire(b.slot);
      r.step(.067);
    }
    if(h.dog.count!==2)throw Error('Missing double');
  });
  await g.step(.327);await grab('two');
  await g.step(.608);await grab('proud');
  if(take==='all'||take==='quick'){
    await p.evaluate(()=>{
      const h=__reed.hunt;
      h.start();h.wave=6;h.flush();
    });
    await g.step(1.905);
    assert.equal((await g.state()).birds.filter(b=>b.state==='fly').length,3);
    await grab('trio');
  }
  if(take==='all'){
    await p.reload();await p.locator('#range[data-ready=true]').waitFor({timeout:40000});
    await p.keyboard.press('h');await p.keyboard.press('c');
    await g.step(.55);
    await p.keyboard.press('2');await g.step(2.32);await grab('squall');
    await g.step(3.06);await grab('storm');
    await p.keyboard.press('3');await g.step(3.86);await grab('shower');
    await p.keyboard.press('4');await g.step(5.61);await grab('sunset');
    // Field guide plates are a separate controlled pose, at the same
    // distance and phase for every bird. The game view above is untouched.
    await p.reload();await p.locator('#range[data-ready=true]').waitFor({timeout:40000});
    await p.keyboard.press('h');
    await g.step(.21);
    const height=Math.round(w*9/16);
    for(let k=0;k<6;k++){
      await p.evaluate(k=>{
        const r=window.__reed,h=r.hunt,b=h.birds[0];
        Object.assign(b,{kind:k,hen:k===1,size:[1,.946,.70,.97,.83,.89][k],
          x:.546,y:.302,z:2.485,phase:1.33,roll:-.552,pitch:.256,yaw:-.287});
        r.render();
      },k);
      await p.screenshot({path:dir+'/plate'+k+'.jpg',type:'jpeg',quality:97,
        clip:{x:Math.round(.386*w),y:Math.round(.082*height),width:Math.round(.31*w),height:Math.round(.407*height)}});
    }
  }
  await writeFile(dir+'/shots.json',JSON.stringify(data,null,2));
  assert.deepEqual(g.errors,[]);assert.deepEqual(g.requests,[]);
  console.log(label,quality,Object.keys(data).join(' '));
}finally{await g.close()}
