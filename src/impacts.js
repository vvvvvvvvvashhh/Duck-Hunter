import * as T from 'three';
import {clamp,ramp,random,TAU} from './math.js';

// Locate the nearest actual crown. The visible leaf instances share their
// attribute buffer with the CPU hit test, so the spaces between branches count.
export function createImpacts(scene,camera,grove,reeds){
  const caster=new T.Raycaster();
  const r=random(1237),point=new T.Vector3(),direction=new T.Vector3();
  const localRay=new T.Ray(),inverse=new T.Matrix4(),q=new T.Vector3();
  const woody=[],green=[];
  grove.group.traverse(node=>{
    if(!node.isMesh)return;
    if(node.geometry.getAttribute('iBase'))green.push(node);
    else woody.push(node);
  });
  const debris=new T.BufferGeometry();
  debris.setAttribute('position',new T.Float32BufferAttribute([
    .00,-.51,0, -.52,-.02,.18, 0,-.07,.08, .498,.03,.205,
    -.33,.30,.09, .0,.51,-.035, .276,.31,.107
  ],3));
  debris.setIndex([0,2,1,0,3,2,1,2,4,4,2,5,5,2,6,6,2,3]);
  debris.computeVertexNormals();
  const chips=new T.InstancedMesh(debris,new T.MeshLambertMaterial({side:T.DoubleSide}),128);
  chips.setColorAt(0,new T.Color(1,1,1));
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  chips.count=0;chips.frustumCulled=false;
  scene.add(chips);
  const palettes={
    reed:[0xb39c43,0x66802a,0xd5b561,0x606b32,0x9aab69],
    wood:[0xc9844c,0x94603e,0xb98a5b,0x704932,0x452014],
    leaf:[0x99af54,0x6a7733,0xc9b55b,0x7d8c39,0x677532]
  };
  const live=[],dummy=new T.Object3D();
  function shreds(p,kind,count,power){
    const pal=palettes[kind],heavy=kind==='wood',leaf=kind==='leaf';
    for(let i=0;i<count;i++){
      const a=TAU*r(),l=(.3+r())*(leaf?.083:heavy?.052:.041);
      const magnitude=(r()+.45)*power;
      live.push({age:0,angle:a,phase:r()*TAU,freq:4+r()*3.3,
        p:p.clone().add(new T.Vector3(r()-.5,r()-.5,r()-.5).multiplyScalar(leaf?.3:.13)),
        color:new T.Color(pal[(pal.length*r())|0]),
        life:leaf?2.46+r():.61+r()*.68,width:(leaf?.41:heavy?.38:.19)*l,length:l,heavy,
        v:new T.Vector3(Math.cos(a)*1.36*magnitude, (heavy?1.5:1)*(r()+.61)*magnitude,Math.sin(a)*.77*magnitude)});
    }
    if(live.length>128)live.splice(0,live.length-128);
  }
  function grass(x,z,power=1){
    const depth=clamp(z,-5.81,-3.58);
    if(reeds.disturb)reeds.disturb(x,depth,power);
    shreds(new T.Vector3(x,-depth*.131,depth),'reed',Math.floor(7+11*power),power*1.21);
  }
  function miss(x,y){
    caster.setFromCamera({x:x*2-1,y:1-y*2},camera);
    const ray=caster.ray;
    let best=60,material='air';
    for(const depth of [3.89,4.72,5.53,5.86]){
      const d=(-depth-ray.origin.z)/ray.direction.z;
      ray.at(d,q);
      if(q.y<.13*depth+.112){
        grass(q.x,q.z,.97);return 'reed';
      }
    }
    const hits=caster.intersectObjects(woody,false);
    if(hits.length){
      material='wood';
      best=hits[0].distance;
      point.copy(hits[0].point);
    }
    for(const leaves of green){
      const {geometry:g,matrixWorld}=leaves;
      if(!g.boundingBox)continue;
      inverse.copy(matrixWorld).invert();
      localRay.copy(ray).applyMatrix4(inverse);
      if(!localRay.intersectsBox(g.boundingBox))continue;
      const base=g.getAttribute('iBase'),along=g.getAttribute('iAlong');
      for(let i=0;i<base.count;i++){
        q.fromBufferAttribute(base,i);
        q.addScaledVector(direction.fromBufferAttribute(along,i),.5);
        if(localRay.distanceSqToPoint(q)>.0034)continue;
        q.applyMatrix4(matrixWorld);
        const z=q.distanceTo(ray.origin);
        if(z<best){
          best=z;material='leaf';point.copy(q);
        }
      }
    }
    if(material!=='air'){
      grove.disturb?.(point.x,point.y,point.z,material==='leaf'?1:.67);
      shreds(point,material,material==='leaf'?11:18,1.25);
    }
    return material;
  }
  function update(dt,wind){
    let n=0;
    for(let i=live.length-1;i>=0;i--){
      const a=live[i];
      a.age+=dt;
      if(a.age>a.life||a.p.y<.21){live.splice(i,1);continue}
      const d=1-Math.exp(-(a.heavy?1.87:3.12)*dt);
      const swish=Math.sin(a.phase+a.age*a.freq);
      a.v.x+=d*((wind*.53+.63*swish)*(a.heavy?.12:1)-a.v.x);
      a.v.y=a.v.y*(1-d)-dt*(a.heavy?8.6:4.53+swish);
      a.v.z+=d*(.26*Math.cos(a.phase+a.age*a.freq)-a.v.z);
      a.p.addScaledVector(a.v,dt);
      const fall=1-ramp(a.life-.21,a.life,a.age);
      dummy.position.copy(a.p);
      dummy.rotation.set(a.angle+swish,a.age*7+a.phase,a.age*a.freq*2+a.angle);
      dummy.scale.set(a.width*fall,a.length*fall,a.length*fall);
      dummy.updateMatrix();
      chips.setMatrixAt(n,dummy.matrix);chips.setColorAt(n,a.color);n++;
    }
    chips.count=n;chips.visible=n>0;
    if(n){chips.instanceMatrix.needsUpdate=true;chips.instanceColor.needsUpdate=true}
  }
  return {grass,miss,update};
}
