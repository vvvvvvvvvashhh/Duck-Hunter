import assert from 'node:assert/strict';
import {session} from './session.mjs';

for(const [exercise,touch,width,height] of [['trios',false,1536,864],['trios',true,412,892],['pairs',true,844,390]]){
  const file=process.argv[2]||'dist/index.html';
  const g=await session({file,width,height,touch,scale:touch?2:1,quality:touch?1:3,silent:true,exercise});
  try{
    const n=exercise==='trios'?3:2,p=g.page;
    await p.evaluate(()=>{
      const h=__reed.hunt,prev=h.emit;
      window.carried=[];
      h.emit=(name,data)=>{if(name==='present')window.carried.push(data.count);prev(name,data)};
    });
    await g.step(1.548);
    const visible=(await g.state()).birds.filter(b=>b.state==='fly');
    assert.equal(visible.length,n);
    assert(visible.every(b=>b.x>0&&b.x<1&&b.y<.60));
    await p.screenshot({path:'test-results/'+exercise+width+'.jpg',type:'jpeg',quality:90});
    for(let i=0;i<n;i++){
      const b=(await g.state()).birds.filter(b=>b.state==='fly').sort((a,b)=>b.r-a.r)[0];
      if(touch)await p.touchscreen.tap(b.x*width,b.y*height);
      else await p.mouse.click(b.x*width,b.y*height);
      assert.equal((await g.state()).hits,i+1);
      await g.step(.267);
    }
    await p.evaluate(()=>{
      let k=0;
      while(__reed.hunt.wave===0&&k++<140)__reed.step(.085);
    });
    assert.deepEqual(await p.evaluate(()=>window.carried),n===3?[2,1]:[2]);
    assert.equal((await g.state()).waves,1);
    assert.deepEqual(g.errors,[]);
    assert.deepEqual(g.requests,[]);
    console.log({exercise,width,shots:n,retrieved:n});
  }finally{await g.close()}
}
