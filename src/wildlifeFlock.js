import * as T from 'three';
import {clamp,random,ramp,TAU,fovSpan} from './math.js';
import {shell,daylight,skyShader} from './wildlifeMesh.js';

const {sin,cos,exp,atan,atan2,hypot}=Math;
const V=()=>new T.Vector3();
const nearCount=8,farCount=4;

// Slightly forked tails and swept, pointed primaries give a very different
// silhouette from the game birds, even at a dozen pixels across.
function swallow(sky){
  const m=shell(),navy=0x1d2834,black=0x191b25,blue=0x30404f,cream=0x978d84;
  m.body([
    [-.055,.003,.002,.003,black],[-.039,0,.009,.010,navy,0x978677],
    [-.013,0,.015,.015,blue,cream],[.009,0,.017,.017,navy,cream],
    [.025,.003,.015,.013,navy,0xab9885],[.031,.007,.013,.012,blue,0x82371e],
    [.040,.009,.011,.011,navy,0x89401d],[.047,.007,.006,.007,black],
    [.059,.006,.0004,.0003,black]
  ],0,8);
  for(const side of [-1,1]){
    // Independent shoulder, wrist and primaries. Five chord points capture
    // the airfoil and the narrow pale strip of the underwing.
    let prev;
    for(const [u,front,rear,h] of [
      [.045,.022,-.029,.000],[.23,.028,-.026,.004],[.43,.033,-.019,.006],
      [.57,.031,-.014,.006],[.75,.016,-.021,.003],[.92,-.013,-.030,.000],
      [1,-.034,-.034,-.004]
    ]){
      const first=m.dot(front,h,side*u*.151,blue,.87,side,u,0);
      m.dot(.68*front+.32*rear,h+.003,side*u*.151,u<.6?blue:navy,1.2,side,u,.32);
      m.dot(.42*front+.58*rear,h+.002,side*u*.151,u<.65?0x58606a:navy,.91,side,u,.58);
      m.dot(.09*front+.91*rear,h,side*u*.151,black,.90,side,u,.91);
      m.dot(rear,h-.001,side*u*.151,navy,.95,side,u,1);
      if(prev!==undefined)for(let j=0;j<4;j++)m.quad(prev+j,prev+j+1,first+j+1,first+j);
      prev=first;
    }
    const a=m.dot(-.034,.003,0,black,1,2);
    const b=m.dot(-.041,.004,.007*side,navy,1,2);
    const c=m.dot(-.080,.001,.020*side,navy,.93,2);
    const d=m.dot(-.100,-.001,.028*side,black,.95,2);
    const e=m.dot(-.065,.001,0,black,1,2);
    m.quad(a,b,c,e);m.tri(b,d,c);
  }
  const g=m.geometry();
  const stroke=new T.InstancedBufferAttribute(new Float32Array(4*(nearCount+farCount)),4);
  g.setAttribute('stroke',stroke.setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,uniforms:{...sky},
    vertexShader:/* glsl */`
      attribute vec3 part;
      attribute vec4 stroke;
      varying vec3 ink;
      ${skyShader}
      void main(){
        vec3 p=position;
        float phase=stroke.x, beat=stroke.y, roll=stroke.z;
        float side=part.x, u=part.y, v=part.z;
        float lum=1.;
        if(abs(side)==1.){
          float wrist=max(0.,u-.466)*.151;
          float upper=abs(p.z)-wrist;
          float a=.14+.94*beat*sin(phase)+side*roll*.17;
          float chord=1.-smoothstep(.72,1.,u);
          float b=a-.24+.54*beat*sin(phase-1.57)-.15*v*chord;
          float tuck=beat*max(0.,cos(phase-.32));
          p.y+=upper*sin(a)+wrist*sin(b)-.012*tuck*v*u*chord;
          p.z=side*(upper*cos(a)+wrist*cos(b))*(1.-.18*tuck*u);
          p.x-=(.24*tuck+.06*(1.-beat))*wrist;
          vec3 n=normalize(mat3(instanceMatrix)*vec3(.06,cos(b),-side*sin(b)));
          lum=.74+.65*max(0.,dot(n,wildSun()))+.30*max(0.,-n.z);
        }else if(side==2.){
          p.z*=stroke.w;
          p.y+=(p.x+.036)*(.085*beat*sin(phase-1.)+roll*.15);
        }
        vec4 view=modelViewMatrix*instanceMatrix*vec4(p,1.);
        float haze=.011+.17*smoothstep(12.,38.,-view.z)+.31*smoothstep(35.,60.,-view.z);
        vec3 air=mix(vec3(.34,.62,.72),vec3(.49,.565,.62),light.y);
        air=mix(air,vec3(.71,.49,.30),light.z);
        haze+=dew.y*.18*smoothstep(11.,32.,-view.z);
        ink=wildTone(mix(color*lum,air,haze));
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:/* glsl */`
      varying vec3 ink;
      void main(){
        gl_FragColor=vec4(ink,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(g,material,nearCount+farCount);
  mesh.name='Swallows • grove and far sky';
  mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible=false;
  return {mesh,stroke};
}

function member(){
  return {origin:V(),p:V(),before:V(),after:V(),v:V(),push:V(),slip:V(),active:false};
}

export function createFlock(scene,grove,skyLight=daylight()){
  const {mesh,stroke}=swallow(skyLight);
  scene.add(mesh);
  const flock=Array.from({length:nearCount},member);
  const distant=Array.from({length:farCount},member);
  const r=random(71152),sky=random(8911),pose=new T.Object3D(),gap=V(),relative=V();
  const anchor=V();
  let next=0,dir=1,airborne=0,last=-100,turn=0,drawn=0;
  let crossing=6.5,farDir=-1,crossCount=0;
  function shot(t,aspect){
    if(t<next)return null;
    if(last>0&&r()<.24){next=t+1.27;return null}
    if(last>-90)dir=(r()<.81?-1:1)*dir;
    const shrub=dir<0,pivot=shrub?grove.bush:grove.tree;
    // Use the scaled, live crown as the departure point, including on phones.
    anchor.set(shrub?-.27:.82,shrub?1.29:3.16,.18);
    pivot.localToWorld(anchor);
    last=t;next=t+8.2+5.8*r();turn=4.8+2.6*r();
    airborne=5+Math.floor(4*r());
    for(let i=0;i<airborne;i++){
      const b=flock[i],az=i*2.4+.43*r(),radius=Math.sqrt((i+1)/airborne);
      b.origin.copy(anchor);
      b.origin.x+=.33*cos(az)*radius;
      b.origin.y+=.22*sin(az)*radius;
      b.origin.z-=.25*r();
      b.slip.setScalar(0);
      b.delay=.062+i*.039+.048*r();
      b.size=.95+.217*r();
      b.phase=r()*TAU;b.hz=6.5+1.49*r();
      b.laneX=cos(az)*radius;b.laneY=sin(az)*radius;b.laneZ=r()-.5;
      b.pod=(i%3===0?-.72:.44);
    }
    grove.disturb?.(anchor.x,anchor.y,anchor.z,.42);
    return clamp(2*anchor.x/(-anchor.z*aspect*fovSpan),-1,1);
  }

  // The start is a ballistic rise, then the flock wheels away in two loose
  // groups. Their lateral separation grows with the distance travelled.
  function track(b,age,out,wind){
    const q=age-.116*(1-exp(-8.62*age)),fan=1-exp(-2.1*q);
    const curl=q-1.41*atan(q/1.41),w=q*2.63-.31*b.pod;
    const x=4.98*q-turn*curl+.39*(sin(w)+sin(.31*b.pod));
    const y=(dir<0?2.12:1.70)+.38*q+.31*sin(w*1.32)+.13*sin(5.65*q+b.phase);
    out.copy(b.origin);
    out.x+=dir*x+(.20*wind+.063*b.laneX)*q+fan*(b.laneX*(.86+.28*q)+b.pod*sin(w));
    out.y+=fan*(y+b.laneY*(.65+.26*q)+.39*b.pod*cos(w));
    out.z-=8.72*q-4.82*(1-exp(-1.72*q))+fan*(1.64*b.laneZ+.29*b.laneX*q);
  }

  function fly(b,time,scale,beat,bank){
    const v=b.v;
    const phase=b.phase+TAU*(time*b.hz+.17*sin(time*4.4)+.38*(1-exp(-5*time)));
    pose.position.copy(b.p).add(b.slip);
    pose.position.y+=.0056*beat*sin(phase-1.41)*scale;
    pose.rotation.set(bank,-atan2(v.z,v.x),atan2(v.y,hypot(v.x,v.z))+.04+.024*beat*sin(phase),'YZX');
    pose.scale.setScalar(b.size*scale);
    pose.updateMatrix();
    mesh.setMatrixAt(drawn,pose.matrix);
    stroke.setXYZW(drawn++,phase,beat,bank,.78+.33*beat+.24*Math.abs(bank));
  }

  function scatter(t,dt,wind){
    const elapsed=t-last;
    if(elapsed>7.1)return;
    for(let i=0;i<airborne;i++){
      const b=flock[i],a=elapsed-b.delay;
      b.active=a>0&&a<6.62;
      if(!b.active)continue;
      track(b,a,b.p,wind);
      track(b,Math.max(0,a-.043),b.before,wind);
      track(b,a+.043,b.after,wind);
      b.v.subVectors(b.after,b.before).multiplyScalar(1/(.043+Math.min(.043,a)));
      b.push.setScalar(0);
    }
    // Predict a close pass just ahead of the wings, steer both birds away
    // equally and let them rejoin their own lane with a little inertia.
    for(let i=0;i<airborne;i++){
      const a=flock[i];
      if(!a.active)continue;
      for(let j=0;j<i;j++){
        const b=flock[j];
        if(!b.active)continue;
        gap.subVectors(a.p,b.p);
        relative.subVectors(a.v,b.v);
        const soon=clamp(-gap.dot(relative)/(relative.lengthSq()+.001),0,.116);
        gap.addScaledVector(relative,soon);
        gap.z*=1.4;
        const distance=gap.length();
        if(distance>=.53)continue;
        gap.multiplyScalar(.25*ramp(.53,.12,distance)/Math.max(.035,distance));
        a.push.add(gap);b.push.sub(gap);
      }
    }
    for(let i=0;i<airborne;i++){
      const b=flock[i];
      if(!b.active)continue;
      const a=elapsed-b.delay;
      b.slip.lerp(b.push,1-exp(-dt*23));
      const glide=ramp(.64,.89,a)*ramp(.49,.89,sin(5.28*a+b.phase*.71));
      const bank=clamp(-.78*dir*sin(1.84*a+.31*b.pod)+.21*sin(a*5+b.phase)+2*b.slip.y,-.96,.96);
      fly(b,a,ramp(6.62,4.73,a),1-.88*glide,bank);
    }
  }

  function horizon(t,aspect){
    if(t<crossing)return;
    if(!crossCount){
      // The larger, distant evening flock has this airspace at dusk.
      if(skyLight.dew.value.y>.24||skyLight.light.value.z>.34){crossing=t+2.3;return}
      crossCount=2+Math.floor(3*sky());
      farDir=-farDir;
      const depth=31+6*sky(),height=6.31+4.2*sky();
      for(let i=0;i<crossCount;i++){
        const b=distant[i];
        b.origin.set(-farDir*(depth*fovSpan*aspect*.56+i*1.22),height+sky()*1.66, -depth+sky()*2.7);
        b.phase=sky()*TAU;b.hz=6+1.96*sky();b.size=.94+.21*sky();
      }
    }
    const a=t-crossing;
    if(a>5.6+4.5*aspect){crossing=t+13+sky()*14;crossCount=0;return}
    for(let i=0;i<crossCount;i++){
      const b=distant[i],u=2.17*a+b.phase;
      b.p.copy(b.origin);
      b.p.x+=farDir*7.6*a;
      b.p.y+=.35*sin(u)+.69*cos(.82*a);
      b.p.z+=.82*sin(.91*a+.6*b.phase);
      if(Math.abs(b.p.x)>-.56*b.p.z*fovSpan*aspect)continue;
      b.v.set(farDir*7.6,.76*cos(u)-.57*sin(.82*a),.74*cos(.91*a+.6*b.phase));
      fly(b,a,1,.11+.89*ramp(-.22,.46,sin(3*a+b.phase)),.44*sin(u));
    }
  }

  function update(t,dt,wind,aspect){
    drawn=0;
    scatter(t,dt,wind);
    horizon(t,aspect);
    // Submit the empty batch once to compile the shader before firing.
    mesh.visible=drawn>0||t===0;
    mesh.count=drawn;
    if(drawn)mesh.instanceMatrix.needsUpdate=stroke.needsUpdate=true;
  }
  return {shot,update};
}
