// Render the normal full frame, then run the same Web Audio graph on its game clock.
import {session} from './session.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import {encode} from './take-audio.mjs';
import assert from 'node:assert/strict';
const id=process.argv[2]||'empty',fps=Number(process.argv[3]||30);
const [scenario='normal',number='6',inspect='none']=process.argv.slice(4);
const phone=inspect==='phone',angles=inspect==='side';
const width=phone?412:1280,height=phone?892:720,base='review/搭爪/'+id;
await mkdir(base,{recursive:true});
const g=await session({file:'dist/index.html',width,height,quality:phone?0:3,touch:phone,silent:true,exercise:scenario==='normal'?'':scenario});
const p=g.page;
try{
  await p.context().setOffline(true);
  if(scenario==='normal')await p.locator('#gauge').click();
  await p.keyboard.press('1');
  const pre=await p.evaluate(({wave,firstHit})=>{
    const r=__reed,h=r.hunt;
    const events=[];
    for(let i=0;i<15000;i++){
      h.tick(1/120);
      if(firstHit&&h.wave===0&&!h.hitCount){
        const mark=h.birds.find(q=>q.state==='fly'&&q.age>.612);
        if(mark)h.fire(mark.slot);
      }
      if(h.emptyPose&&events.at(-1)!==h.emptyPose)events.push(h.emptyPose);
      if(h.wave===wave&&h.birds.every(b=>b.state==='out'||b.state==='fly'&&b.duration-b.age<1.14))break;
    }
    return {hits:h.hitCount,shots:h.shots,wave:h.wave,mode:h.mode,t:h.t,events,n:h.flights[h.wave]};
  },{wave:+number,firstHit:scenario==='normal'&&+number===3});
  console.log(pre);assert.equal(pre.wave,+number);assert.equal(pre.mode,'play');
  const frames=[];
  let last=-1;
  for(let i=0;i<6*fps;i++){
    const data=await p.evaluate(fps=>{
      const r=__reed,h=r.hunt,w=r.world,d=w.dog,g=d.gait,l=g.legs[1];
      r.step(1/fps);
      const nose=d.nose.getWorldPosition(g.head.clone()),paw=g.rig.legs[1].paw;
      const point=(node,x,y,z)=>d.nose.worldToLocal(node.localToWorld(g.head.clone().set(x,y,z))).toArray().map(m=>+(m*1.307).toFixed(2));
      const pad=point(paw,0,.002,0),back=point(paw,0,.053,0),toe=point(g.rig.legs[1].digits,0,-.009,.036);
      return {t:h.t,wave:h.wave,age:h.emptyAt>=0?h.time-h.emptyAt:-1,mode:h.mode,name:h.emptyPose,cover:h.dog.cover,bark:h.dog.replyBeat,question:h.dog.question,roll:h.dog.replyRoll,jaw:d.group.getObjectByName('Lower jaw')?.parent.rotation.x,
        nose:nose.toArray(),pad,back,toe,ankle:l.wrist.toArray(),elbow:l.joint.toArray(),shoulder:l.shoulder.toArray(),
        paw:l.sole.toArray(),support:g.legs.map(a=>a.grounded),feet:g.legs.map(a=>a.sole.toArray()),wind:h.wind,weather:{...h.weather}};
    },fps);
    frames.push(data);
    const fn=String(i).padStart(4,'0')+'.jpg';
    await p.screenshot({path:base+'/'+fn,type:'jpeg',quality:96,timeout:20000});
    if(angles&&data.age>.74&&data.age<3.5){
      const pictures=await p.evaluate(()=>{
        const w=__reed.world,g=w.dog.gait,cam=w.camera.clone(),out=[],hide=[];
        const center=w.dog.nose.getWorldPosition(g.head.clone());center.y+=.012;
        w.scene.traverseVisible(m=>{
          if(!m.isMesh&&!m.isPoints&&!m.isLine)return;
          for(let a=m;a;a=a.parent)if(a===w.dog.group)return;
          if(!['Ochre soil','Grazed bank, bridle path and rolling winter wheat'].includes(m.name))hide.push(m);
        });
        for(const a of hide)a.visible=false;
        cam.clearViewOffset();cam.fov=28;cam.updateProjectionMatrix();
        for(const angle of [1.42,.63,0]){
          const t=g.yaw+angle;
          cam.position.set(center.x+Math.sin(t)*.931,center.y+.185,center.z+Math.cos(t)*.931);
          cam.lookAt(center);cam.updateMatrixWorld();
          w.renderer.setRenderTarget(null);w.renderer.render(w.scene,cam);
          out.push(w.renderer.domElement.toDataURL('image/jpeg',.97).split(',')[1]);
        }
        for(const a of hide)a.visible=true;
        return out;
      });
      for(const [k,pic] of pictures.entries())await writeFile(base+'/'+['side','oblique','front'][k]+fn,Buffer.from(pic,'base64'));
    }
    if(data.name)last=i;
    if(last>=0&&i-last>=.39*fps)break;
  }
  const cues=await p.evaluate(start=>__reed.cues.filter(c=>c.time>=start),pre.t);
  const barks=cues.filter(c=>c.name==='bark');
  const contact=frames.filter(f=>f.cover>.995);
  const first=frames.findIndex(f=>f.name);
  console.log({frames:frames.length,name:frames[first]?.name,at:first/fps,bark:barks.map(b=>b.time-pre.t),last:last/fps,contact:contact.length,touch:contact[0]?.pad,feet:contact[0]?.support,errors:g.errors,requests:g.requests});
  await writeFile(base+'/log.json',JSON.stringify({fps,pre,frames,cues}));
  assert.ok(first>=0&&last>first);
  assert.equal(barks.length,1);
  const voice=barks[0].time;
  assert.ok(frames.some(f=>f.t>=voice&&f.t<voice+.15&&f.jaw>.36));
  assert.ok(frames.some(f=>f.t>=voice+.32&&f.t<voice+.6&&f.jaw<.17&&f.question>.92&&Math.abs(f.roll)>.35));
  if(pre.n===3)assert.ok(contact.length&&contact.every(c=>c.back[1]>c.pad[1]&&c.pad[1]>21&&c.support.every((v,k)=>k===1||v)));
  assert.deepEqual(g.errors,[]);assert.deepEqual(g.requests,[]);
  await encode(g,base,{frames,fps,cues,pre});
}finally{await g.close()}
