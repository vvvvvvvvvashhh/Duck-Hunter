import * as T from 'three';
import {random,ramp,clamp} from './math.js';

// A down feather is a bundle of soft curved barbs, loosely joined at the
// calamus. Thin paired ribbons give it a broken, light-catching edge.
function down(){
  const pos=[],col=[],index=[];
  const rand=random(12704);
  function fibre(start,end,y,z,r,curve,luma){
    const off=pos.length/3;
    for(let i=0;i<=7;i++){
      const f=i/7,x=start+(end-start)*f;
      const bend=curve*f*(1.-f);
      const w=r*(1.-.94*f**3);
      const v=(y*f*(2-f)+bend+.073*x*x),h=z*f*(1.8-f)+.071*x*x;
      const l=luma*(.767+.35*f);
      for(const j of [-1,1]){
        pos.push(x,v+j*w,h+j*w*.41);
        col.push(l*(1.06+.097*j),l*(.94+.057*j),l*(.736+.082*j));
      }
      if(i){
        const k=off+2*i;
        index.push(k-2,k-1,k,k,k-1,k+1);
      }
    }
  }
  fibre(0,.957,0,0,.017,.0,.79);
  for(const side of [-1,1]){
    for(let i=0;i<141;i++){
      const u=(i+rand())/141;
      const x=.064+.82*u;
      const tip=x+(.24+.312*(1-u))*(.796+.25*rand())*(1-.55*u);
      const loose=.73+.52*rand()+.119*Math.cos(36*u);
      const y=side*(.064+.134*Math.sin(Math.PI*u)**.71)*(1-.52*u)*loose;
      fibre(x,tip,y,(rand()-.5)*.194,.003+rand()*.008,side*(.21*rand()-.142),.687+.38*rand());
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));
  g.setIndex(index);
  return g;
}
export function createTuft(scene,nose){
  const tint=new T.Color();
  const u={flex:{value:new T.Vector2()},illumination:{value:tint}};
  const mesh=new T.Mesh(down(), new T.ShaderMaterial({
    uniforms:u,vertexColors:true,side:T.DoubleSide,
    vertexShader:`
    uniform vec2 flex;
    varying vec3 rgb;
    void main(){
      vec3 p=position;
      p.yz+=flex*position.x*position.x;
      rgb=color;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`
    uniform vec3 illumination;
    varying vec3 rgb;
    void main(){
      gl_FragColor=vec4(rgb*illumination,1.);
      #include <colorspace_fragment>
    }`
  }));
  mesh.name='Stray down';
  mesh.visible=false;
  scene.add(mesh);
  const angle=new T.Euler(0,0,0,'YXZ'),turn=new T.Quaternion(),release=new T.Quaternion();
  const p=new T.Vector3(),vel=new T.Vector3(),flow=new T.Vector3(),normal=new T.Vector3();
  let attached=false,side=1,time=-9;
  function update(t,dt,d,w){
    if(d.fluff&&(d.snort<0||attached)){
      side=d.fluff;
      mesh.visible=attached=true;
      nose.updateWorldMatrix(true,false);
      p.set(17.7*side,1.1,16.42).applyMatrix4(nose.matrixWorld);
      nose.getWorldQuaternion(mesh.quaternion);
      const shake=.127*Math.sin(t*14.64)+.09*Math.cos(t*27.7);
      angle.set(shake,side>0?-.29:Math.PI+.29,side*(.158+shake-.115*d.vel),'YXZ');
      mesh.quaternion.multiply(turn.setFromEuler(angle));
      const tip=ramp(-.199,-.024,d.snort);
      u.flex.value.set(shake-.226*tip,.089*side*Math.sin(t*22));
      if(d.snort>=0){
        time=t-d.snort;
        release.copy(mesh.quaternion);
        vel.set(side*1.72+.23*w.wind,1.74,1.31);
        attached=false;
      }
    }else if(attached)attached=mesh.visible=false;
    if(!mesh.visible)return;
    const age=attached?0:t-time;
    if(!attached){
      if(age>=1.56||age<0||p.y<.316){mesh.visible=false;return}
      const flutter=age*15.3,wave=Math.sin(flutter);
      angle.set(-.864*wave,.887*Math.sin(age*8.83),
        side*(3.73*age+1.96*Math.sin(age*5.28)),'YXZ');
      mesh.quaternion.copy(release).premultiply(turn.setFromEuler(angle));
      normal.set(0,0,1).applyQuaternion(mesh.quaternion);
      const step=Math.min(age,dt);
      const n=Math.max(1,Math.ceil(step/.009));
      const delta=step/n;
      for(let i=0;i<n;i++){
        const gust=ramp(.042,.387,age);
        flow.set(w.wind*.824*gust+.201*wave,.079*wave,.169+.16*Math.cos(flutter)).sub(vel);
        const across=flow.dot(normal);
        const drag=(1.-.24*w.wet)*(2.58+gust*7.88)*flow.length();
        vel.addScaledVector(flow,1-Math.exp(-drag*delta));
        vel.addScaledVector(normal,across*(1-Math.exp(-7.53*delta*Math.abs(across))));
        vel.y-=9.81*delta;
        p.addScaledVector(vel,delta);
      }
      u.flex.value.set(.124*wave,.18*side*Math.cos(flutter*.81));
    }
    mesh.position.copy(p);
    mesh.scale.setScalar(.0576*(1.-ramp(1.38,1.56,age)));
    const e=(.53+.377*w.sun+.37*w.flash)*(1-.18*w.wet)*(.826+.21*clamp(age*6));
    tint.setRGB(e*(1+.22*w.gold),e,e*(1+.37*w.overcast-.28*w.gold));
  }
  return {update};
}
