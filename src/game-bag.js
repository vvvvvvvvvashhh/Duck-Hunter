import {Group,Vector3,Quaternion,Vector4,Matrix4} from 'three';
import {bindAnimalLight} from './sunlight.js';
import {setPlumage} from './duckPlumage.js';
import {step,stepBed,release,skinBody,makeBed} from './soft-quarry.js';
import {ramp} from './math.js';

function trackGrip(group){
  const q=new Quaternion(),v=new Vector3(),spin=new Vector3(),center=new Vector3();
  const past=new Vector3(),old=new Quaternion(),delta=new Quaternion(),size=new Vector3();
  const bones=Array.from({length:8},()=>new Matrix4());
  const grip={q,v,spin,center,bones,sign:1,scale:1,time:-1};
  function update(t){
    if(!group.visible)return;
    const dt=t-grip.time;
    if(dt<=0)return;
    const bird=group.children[0];
    old.copy(q);past.copy(center);
    group.matrixWorld.decompose(center,q,size);
    grip.scale=1000*size.y;grip.sign=Math.sign(bird.scale.x);
    const pose=bird.material.uniforms.bones.value;
    for(let i=0;i<bones.length;i++)bones[i].copy(pose[i]);
    if(dt<.167){
      v.subVectors(center,past).multiplyScalar(1/dt).clampLength(0,.85);
      delta.copy(q).multiply(old.invert());
      spin.set(delta.x,delta.y,delta.z).multiplyScalar(2*Math.sign(delta.w)/dt).clampLength(0,6);
    }else{v.setScalar(0);spin.setScalar(0)}
    grip.time=t;
  }
  return {grip,update};
}

// A record of the hunt and its visible loads have separate lifetimes.
// Reuse the folded geometry and the linked plumage shader after release.
export function createBag(scene,quarry,sun,camera){
  const viewPoint=new Vector3();
  // Retire down the runout, after the highest joint plus a feather
  // allowance is outside the actual camera. A downward look at the dog
  // can still include the bottom of the slope.
  function clearOfView(b){
    const e=camera.projectionMatrix.elements,m=camera.matrixWorldInverse;
    for(const node of b.nodes){
      const v=viewPoint.copy(node.p).applyMatrix4(m);
      const r=node.r+.057*b.scale;
      if(e[5]*v.y+(e[9]-1)*v.z+r*Math.hypot(e[5],e[9]-1)>=0)return false;
    }
    return true;
  }
  const group=new Group(),bank=new Vector4(0,0,0,0),active=[],pool=[];
  group.name='At the hunter’s feet';
  scene.add(group);
  const trackers=[trackGrip(quarry.group),trackGrip(quarry.partner.group)];
  let bed,record=null,seen=0,last=0,debt=0,compression=0,px=0,pz=0;
  function recycle(i){
    const bird=active[i].mesh;
    group.remove(bird);pool.push(bird);
    active.splice(i,1);
  }
  function update(h){
    const {bag,weather,dog,time}=h;
    if(record!==bag){
      while(active.length)recycle(0);
      bed=null;record=bag;seen=0;last=time;debt=0;compression=0;
      for(const t of trackers)t.grip.time=-1;
    }
    const dt=time-last;
    last=time;
    if(active.some(b=>!b.sleep&&!b.out)){
      debt+=Math.max(0,dt);
      while(debt+1e-9>=step){
        stepBed(active);debt-=step;
        if(active.every(b=>b.out||b.sleep)){debt=0;break}
      }
    }else debt=0;
    for(let i=active.length-1;i>=0;i--){
      const b=active[i];
      if(b.out)recycle(i);
    }
    let j=0;
    while(seen<bag.length){
      const entry=bag[seen++],source=trackers[j++]?.grip;
      if(!source||source.time<0||time-source.time>.198||time-entry.landed>.2)continue;
      bed??=makeBed(h.bankX);
      const body=release(entry,source,bed);
      body.clearOfView=clearOfView;
      const mesh=body.mesh=pool.pop()||quarry.restingBird();
      mesh.userData.slot=entry.slot;
      bindAnimalLight(mesh,sun);
      group.add(mesh);active.push(body);
    }
    for(const t of trackers)t.update(time);
    const target=dog.giveTo;
    let pressure=target&&!target.release?ramp(.003,.751,dog.drop):0;
    let x=target?.x??h.bankX,z=-3.55;
    h.bedCrown=0;
    let weight=pressure,ax=pressure*(x||0),az=pressure*z;
    for(const b of active){
      const mesh=b.mesh;
      if(!b.sleep||!b.locked)skinBody(b,mesh);
      b.locked=b.sleep;
      b.weather=weather;b.kind=b.site.kind;b.hen=b.site.hen;
      setPlumage(mesh.material.uniforms,b);
      if(Math.abs(b.center.x-h.bankX)<.324&&Math.abs(b.center.z+3.55)<.25){
        for(let j=0;j<5;j++){
          const node=b.nodes[j];
          h.bedCrown=Math.max(h.bedCrown,node.p.y+node.r);
        }
      }
      const impact=ramp(-2.751,-3.32,b.center.z);
      ax+=impact*b.center.x;az+=impact*b.center.z;weight+=impact;
      pressure=Math.max(pressure,impact);
    }
    if(weight>0){
      const k=compression>.005?1-Math.exp(-18*Math.max(0,dt)):1;
      px+=(ax/weight-px)*k;pz+=(az/weight-pz)*k;
    }
    compression=Math.max(pressure,compression*Math.exp(-7.95*Math.max(0,dt)));
    bank.set(px,pz,bed?.pad??.305,compression);
    return bank;
  }
  return {group,active,update};
}
