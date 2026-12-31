import * as T from 'three';
import {random,TAU,ramp} from './math.js';

const up=new T.Vector3(0,1,0);
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function bundle(){
  const p=[],c=[],uv=[],idx=[];
  const point=(v,color,k=1,s=0,t=0)=>{
    p.push(v.x,v.y,v.z);
    c.push(color.r*k,color.g*k,color.b*k);uv.push(s,t);
    return p.length/3-1;
  };
  const rod=(a,b,w,h,tone,f=1,sections=4)=>{
    const u=b.clone().sub(a).normalize();
    const r=V().crossVectors(u,Math.abs(u.z)<.76?V(0,0,1):up).normalize();
    const n=V().crossVectors(u,r);
    const base=p.length/3;
    for(let i=0;i<sections;i++){
      const t=i*TAU/sections;
      const m=r.clone().multiplyScalar(Math.cos(t)).addScaledVector(n,Math.sin(t));
      const light=(.67+.38*(-m.x*.70+m.y*.69+m.z*.37))*f;
      point(a.clone().addScaledVector(m,w),tone,light);
      point(b.clone().addScaledVector(m,h),tone,light*1.18);
      const k=base+2*i,j=base+2*((i+1)%sections);
      idx.push(k,j,j+1,k,j+1,k+1);
    }
  };
  const blade=(a,b,width,bend,tone,k,axis)=>{
    const q=a.clone().lerp(b,.46);
    q.y+=bend;
    const ortho=V(Math.cos(axis),.14,Math.sin(axis)).multiplyScalar(width);
    const root=point(a,tone,k*.55);
    point(q.clone().add(ortho),tone,k);point(q.clone().sub(ortho),tone,k*.66);
    point(b,tone,k*1.38);
    idx.push(root,root+2,root+1,root+1,root+2,root+3);
  };
  function geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(c,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(idx);return g;
  }
  return {idx,point,rod,blade,geometry};
}
function sorrel(r,material){
  const b=bundle(),leaf=new T.Color(0x718030),stalk=new T.Color(0x954124);
  const flowers=[0xd43f28,0x9d2b18,0x842619,0xd07936].map(x=>new T.Color(x));
  for(let i=0;i<29;i++){
    const x=(r()-.46)*.73,z=r()*.91;
    const h=.33+.42*r();
    const end=V(x+(r()-.3)*.24,h,z+r()*.09);
    const start=V(x,0,z);
    const mid=V(x+.034,h*.5,z);
    b.rod(start,mid,.009,.0048,leaf);
    b.rod(mid,end,.0048,.0027,stalk);
    for(let j=0;j<5;j++){
      const length=.126+r()*.22,angle=r()*TAU;
      const stem=start.clone().lerp(mid,.23+.69*r());
      const tip=stem.clone().add(V(length*Math.cos(angle),length*r(),length*Math.sin(angle)));
      b.blade(stem,tip,.011+r()*.041,.061,leaf,.71+r()*.68,angle+1.08);
    }
    for(let j=0;j<6;j++){
      const u=r();
      const a=TAU*r();
      const d=(r()*.087+.025)*(1-u);
      const point=mid.clone().lerp(end,.61+.37*u);
      const tip=point.clone().add(V(d*Math.cos(a),.019+r()*.039,d*Math.sin(a)));
      b.rod(point,tip,.0024,.0013,stalk,.75,3);
      for(let l=0;l<4;l++){
        const p=tip.clone().add(V((r()-.5)*.038,-r()*.031,(r()-.5)*.038));
        b.blade(p,p.clone().add(V(.005,r()*.017+.018,.003)),.0084,.004,flowers[(r()*4)|0],.71+r()*.87,r()*.8);
      }
    }
  }
  const m=new T.Mesh(b.geometry(),material);
  m.name='Sorrel';return m;
}

function darter(){
  const group=new T.Group();
  const body=bundle(),red=new T.Color(0xc4511e),bronze=new T.Color(0x60472a),dark=new T.Color(0x2c2418),
    eye=new T.Color(0x3e672e),glint=new T.Color(0xe9dbb8);
  // Local length 1. The slim banded abdomen points aft, the head looks down +X.
  for(let i=0;i<10;i++){
    const f=i/10,l=.075,w=.028-i*.0009;
    const a=V(-i*l,.014-.046*f*f,0),b=V(-(i+1)*l,.014-.046*(f+.1)**2,0);
    const c=a.clone().lerp(b,.85);
    body.rod(a,c,w,w*.86,i>7?bronze:red,1.42,8);
    body.rod(c,b,w*.85,w*.94,dark,.95,7);
  }
  body.rod(V(-.082),V(.03,.018),.036,.083,bronze,1.03,9);
  body.rod(V(.03,.018),V(.129),.083,.058,red,1.22,9);
  body.rod(V(.122),V(.176),.043,.027,dark,1,9);
  for(const side of [-1,1]){
    body.rod(V(.156,.017,.039*side),V(.201,.018,.041*side),.054,.040,eye,.97,9);
    body.rod(V(.201,.018,.041*side),V(.218,.018,.041*side),.04,.004,bronze,1.3,9);
    body.rod(V(.174,.062,.053*side),V(.179,.071,.055*side),.015,.003,glint,1.5,5);
    for(let leg=0;leg<3;leg++){
      const mid=V(-.021+leg*.078,-.066,.095*side);
      body.rod(V(.008+leg*.041,-.017,.035*side),mid,.006,.005,dark,1,3);
      body.rod(mid,V(.012+leg*.081,-.121,.05*side),.005,.003,dark,1,3);
    }
  }
  group.add(new T.Mesh(body.geometry(),new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})));
  const wings=[];
  for(const side of [-1,1]){
    for(let j=0;j<2;j++){
      const foil=bundle();
      const span=j?.68:.638;
      const base=j?.091:.004;
      const spec=new T.Color(0xbbc9b6);
      const p=V(base,.048,0);
      for(let l=0;l<=10;l++){
        const u=l/10,h=Math.sin(u*Math.PI)**.66;
        const x=(j?.068:-.254)*u;
        const lead=V(x+.026*h,.073*h,side*u*span);
        const aft=V(x-(j?.082:.133)*h,.025*h,side*u*span);
        const a=foil.point(lead,spec,1.63,u,0);
        foil.point(aft,spec,.58,u,1);
        if(l>0)foil.idx.push(a-2,a-1,a,a,a-1,a+1);
      }
      const wing=new T.Mesh(foil.geometry(),new T.MeshBasicMaterial({
        side:T.DoubleSide,vertexColors:true,transparent:true,depthWrite:false,opacity:.32
      }));
      wing.material.forceSinglePass=true;
      wing.position.copy(p);
      wing.renderOrder=17;
      group.add(wing);
      wings.push({wing,side,j});
    }
  }
  group.scale.setScalar(.075);
  group.name='Red-veined darter';
  return {
    group,update(t,dt,wind,flinch){
      const phase=(t+1.1)%24.3;
      // Crossing, hover, sudden dart, another hover, then down behind the reeds.
      const a=ramp(4.,6.2,phase),b=ramp(7.75,8.34,phase),c=ramp(10.34,11.54,phase);
      group.visible=phase>3.91&&phase<12;
      if(!group.visible)return;
      const x=-1.95+1.46*a+.42*b+2.57*c+.066*Math.cos(t*4.1)+.051*wind+flinch*.29;
      const y=.30+.823*a-.136*b-.79*c+.028*Math.sin(t*5.1)-.224*flinch;
      const z=-5.69+1.0*a-.81*b-.66*c+.173*Math.cos(t*3.41);
      group.position.set(x,y,z);
      group.rotation.set(.26*Math.cos(t*3.01),-.52+.74*b+.326*Math.sin(t*2.42),
        .091*Math.sin(t*3.6)-.36*flinch);
      for(const {wing,side,j} of wings){
        const angle=Math.sin(t*TAU*33.73+j*1.18+Math.sin(t*7.13));
        wing.rotation.x=side*(angle*.36-.16);
        wing.material.opacity=.257+.114*angle;
      }
    }
  };
}

export function createMargin(scene,grove){
  const r=random(847);
  const u={t:{value:0},air:{value:.5}};
  const m=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,vertexColors:true,vertexShader:`
    uniform float t,air;
    varying vec3 tone;
    void main(){
      vec4 p=modelMatrix*vec4(position,1.);
      float h=position.y;
      float wave=sin(1.9*p.x-3.2*t+p.z);
      p.x+=h*h*air*(.136+.081*wave+.041*cos(6.3*t+position.z*23.));
      p.z+=h*h*.029*cos(t*3.8-7.*p.x);
      tone=color*(.29+.76*smoothstep(.1,.58,h));
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,fragmentShader:`
    varying vec3 tone;
    void main(){
      gl_FragColor=vec4(tone,1.);
      #include <colorspace_fragment>
    }`});
  const a=sorrel(r,m),b=sorrel(r,m),insect=darter();
  scene.add(a,b,insect.group);
  b.scale.set(.59,.70,.72);
  function update(t,dt,wind,since){
    u.t.value=t;u.air.value=wind;
    a.position.set(grove.tree.position.x-.18,0,-11.32);
    b.position.set(grove.bush.position.x-.74,0,-10.28);
    insect.update(t,dt,wind,ramp(0,.13,since)*ramp(.88,.19,since));
  }
  return {update};
}
