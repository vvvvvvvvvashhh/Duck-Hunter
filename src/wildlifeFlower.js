import * as T from 'three';
import {random,ramp,clamp,damp,fovSpan,TAU} from './math.js';
import {shell,daylight,skyShader} from './wildlifeMesh.js';

const {cos,sin,sqrt}=Math;
const headX=.047,headY=.736,headZ=.015,top=headY+.016;
const violet=0xa391d0,bud=0x685b45,green=0x65732d;

// One clump of field scabious. The landing pad is the centre of the live
// disc florets, rather than a point floating over a random blade of grass.
function scabious(){
  const m=shell(),r=random(4403);
  const main=[
    [0,0,0,.0044],[-.012,.216,.009,.0039],[.005,.394,-.008,.003],
    [.023,.516,-.021,.0024],[.042,.601,-.018,.0022],
    [.044,.688,.008,.00197],[headX,headY,headZ,.00188,0x6e6230]
  ];
  m.stalk(main,green,7);
  m.stalk([[.012,.446,-.014,.0021],[-.006,.515,.006,.002],[-.026,.593,.034,.0016],
    [-.043,.627,.048,.0015],[-.048,.662,.053,.0015]],0x757335);
  m.stalk([[.026,.53,-.022,.0018],[.068,.591,-.032,.0016],
    [.092,.641,-.042,.0014],[.096,.695,-.046,.0013]],0x6d6934);
  function leaf(x,y,z,az,len,w){
    const dx=cos(az),dz=sin(az);
    let old;
    for(let i=0;i<=8;i++){
      const u=i/8,h=sin(u*Math.PI)**.87;
      const width=h*w*(i%2?.81:1.14);
      const a=x+dx*len*u,b=y+.52*len*h+len*u*.14,c=z+dz*len*u;
      const j=m.dot(a-dz*width,b-.35*width,c+dx*width,0x687835,.91+.14*u);
      m.dot(a,b,c,0x9da457,1.1);
      m.dot(a+dz*width,b-.46*width,c-dx*width,0x62662b);
      if(i){m.quad(old,old+1,j+1,j);m.quad(old+1,old+2,j+2,j+1)}
      old=j;
    }
  }
  for(let i=0;i<6;i++){
    const a=main[2+Math.floor(i/2)];
    leaf(a[0],a[1],a[2],i*3.1+.4,.114-i*.011,.019-.0018*i);
  }
  function flower(x,y,z,size,mature){
    const base=(a,radius,h,color,k=1)=>{
      const u=radius*cos(a),v=radius*sin(a);
      return m.dot(x+u*size,y+(h+.11*u-.21*v)*size,z+v*size,color,k);
    };
    const stem=m.dot(x,y-.004*size,z,0x6d7932);
    for(let i=0;i<16;i++){
      const a=i*TAU/16;
      const s=base(a,.013,.004,0x646827);
      base(a+.36,.014,.005,green,.81);
      base(a+.1,.016+.005*r(),.006+.003*r(),0x969044);
      m.tri(stem,s,s+1);m.tri(s,s+2,s+1);
      const tip=.026+.005*r(),rise=(mature?.006:.014)+.006*r();
      const c=mature?(r()>.3?0xc4b5eb:0xd3c4ed):0x9d89bb;
      const j=base(a,.009,.006,0x6b5088);
      base(a-.16,.019,rise+.003,violet);
      base(a,.020,rise+.004,0xb4a3dc);
      base(a+.17,.019,rise+.002,0x9987bc);
      base(a-.13,tip,rise,c);
      base(a-.03,tip*.92,rise,c);
      base(a+.05,tip,rise+.001,c);
      base(a+.14,tip*.86,rise-.001,violet);
      m.tri(j,j+1,j+2);m.tri(j,j+2,j+3);
      m.quad(j+1,j+4,j+5,j+2);m.quad(j+2,j+5,j+6,j+3);m.tri(j+3,j+6,j+7);
    }
    const count=mature?87:45;
    for(let i=0;i<count;i++){
      const a=i*2.39996,d=sqrt(i/count),s=.015*d;
      const h=.014-.006*d*d+.003*r();
      const j=base(a,s*.74,.002,0x674986);
      const t=(1.56/count)**.5;
      base(a-t,s,h,mature?0xa693d8:0x755c9c);
      base(a,s+.002,h+.002,mature?0xe2caf3:0xbaa1ce);
      base(a+t,s,h,mature?0x977cbb:0x8469a6);
      base(a,s-.003,h-.002,0x7b689d);
      m.tri(j,j+1,j+2);m.tri(j,j+2,j+3);m.tri(j,j+3,j+4);m.tri(j+4,j+1,j);
      if(i%3===0){
        const k=base(a,s,h-.002,0xd6ae82);
        base(a,s+.0009,h-.002,0xc78668);
        base(a,s+.001,h+.004,0xffe9a1,1.45);
        base(a,s-.0003,h+.004,0xffe9ae,1.62);
        m.quad(k,k+1,k+2,k+3);
      }
    }
  }
  flower(headX,headY,headZ,1,true);
  flower(-.048,.662,.053,.73,false);
  m.stalk([[.096,.694,-.046,.0015,bud],[.096,.698,-.046,.0074,green],
    [.096,.705,-.046,.0096,0x818236],[.096,.709,-.046,.0065,bud],
    [.095,.711,-.047,.0042,0x9783ae],[.095,.712,-.047,.0002,0xa695b7]],green,11);
  // Tightly overlapping bracts of the unopened head.
  for(let i=0;i<19;i++){
    const a=i*2.39996,h=.696+.007*i/19;
    const bract=(offset,y,d,tone)=>m.dot(.096+d*cos(a+offset),h+y,-.046+d*sin(a+offset),tone);
    const j=bract(0,0,.006,0x564a29);
    bract(-.27,.005,.0091,0x817535);bract(.01,.006,.0101,0xab9d51);
    bract(.27,.005,.0097,green);bract(-.07,.008+.004*r(),.009,bud);
    m.tri(j,j+1,j+2);m.tri(j,j+2,j+3);m.tri(j+1,j+4,j+2);m.tri(j+2,j+4,j+3);
  }
  // A few beads retained at the lip of the disc after a shower. The
  // extra attribute stores their anchors so the volume can drain away.
  for(let i=0;i<9;i++){
    const a=i*2.4,d=i<5?.016:.009;
    const x=headX+d*cos(a),z=headZ+d*sin(a);
    const y=.751+.002*r()-.21*d*sin(a)+.11*d*cos(a);
    const size=.00072+.00125*r();
    const top=m.dot(x,y+size,z,0xceefff,1,x,y,z);
    const base=m.dot(x,y-.77*size,z,0x718491,1,x,y,z);
    for(let k=0;k<7;k++){
      const u=k*TAU/7;
      const j=m.dot(x+size*cos(u),y,z+size*sin(u),0x9dbbb9,1,x,y,z);
      const next=k===6?top+2:j+1;
      m.tri(top,j,next);m.tri(base,next,j);
    }
  }
  return m.geometry();
}

export function createFlower(scene,sky=daylight()){
  const sway=new T.Vector3(),tip=new T.Vector3(),sideTip=new T.Vector3(),budTip=new T.Vector3();
  const reply={value:0},visitor={value:0};
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,
    uniforms:{...sky,reply,visitor,sway:{value:sway},occupied:{value:0},parting:{value:0},roost:{value:0}},
    vertexShader:/* glsl */`
      attribute vec3 part;
      varying vec3 tint,vp;
      varying float drop;
      uniform vec3 sway;
      uniform vec4 dew;
      uniform float occupied,parting,roost,reply,visitor;
      void main(){
        drop=step(.5,part.y);
        vec3 p=mix(position,part,drop*(1.-smoothstep(.09,.93,dew.x)));
        float bend=clamp(p.y/.752,0.,1.);
        p+=sway*mix(bend*bend,bend,parting);
        tint=color*(.15+.80*smoothstep(.35,.761,p.y));
        // Project the resting thorax along the key light onto the disc.
        vec3 seat=mix(vec3(.056,.76,.018),vec3(-.056,.683,.056),roost);
        vec2 d=position.xz-seat.xz-vec2(.87,-.54)*max(.0,seat.y-position.y);
        d*=vec2(57.,102.);
        tint*=1.-.41*occupied*exp(-dot(d,d));
        vec3 q=(position-vec3(.096,.714,-.046))*58.;
        tint+=vec3(.206,.218,.037)*reply*exp(-dot(q,q));
        vec3 glow=(position-vec3(.049,.756,.026))*71.;
        tint+=vec3(.226,.254,.048)*visitor*exp(-dot(glow,glow));
        vp=p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:/* glsl */`
      varying vec3 tint,vp;
      varying float drop;
      ${skyShader}
      void main(){
        vec3 n=normalize(cross(dFdx(vp),dFdy(vp)));
        vec3 sun=wildSun();
        float l=dot(n,sun);
        vec3 c=tint*(vec3(.47,.49,.55)+vec3(1.,.88,.59)*(max(0.,l)+.41*max(0.,-l)));
        float spec=max(0.,dot(n,normalize(sun+vec3(0.,0.,1.))));
        c*=1.-.19*dew.x;
        c+=vec3(.44,.51,.57)*dew.x*pow(spec,47.)*light.x;
        if(drop>.5)c=tint*.49+vec3(3.2,3.1,2.67)*light.x*pow(spec,9.);
        gl_FragColor=vec4(wildTone(c),1.);
        #include <colorspace_fragment>
      }`
  });
  const stem=new T.Mesh(scabious(),mat);
  stem.name='Field scabious';
  scene.add(stem);
  let pressure=0,last=-1,lastAspect=0;
  function anchor(out,x,y,z){
    const u=y/top,b=u*u+(u-u*u)*mat.uniforms.parting.value;
    out.set(x,y,z).add(stem.position).addScaledVector(sway,b);
  }
  function update(t,wind,aspect,dogX,dogZ,rise,weight,carry=0,run=0,dt=0,roost=false){
    const z=-3.675,width=-z*aspect*fovSpan,x=clamp(.319*width-.071,.256,2.18);
    // The same travelling pressure wave as the surrounding sedge. The stem
    // is stiffer and takes a small extra bend under the butterfly's weight.
    const q=t-.245,w=1.67*x-.87*z-2.49*q;
    const crest=ramp(-.47,1.17,sin(w)+.54*sin(.505*w+z-.49*q)+.22*sin(.8*x+1.1*z-1.41*q));
    const curl=sin(4.1*x+3.3*z-3.1*q);
    const water=sky.dew.value;
    const drop=(t+.417)%1.631,hit=water.y*sin(32*drop)*Math.exp(-6.94*drop);
    const flex=.71*top*wind*(.026+.212*crest+.044*curl+.008*cos(t*9.1))+.0096*hit;
    const dogLine=dogX*z/dogZ;
    const brush=ramp(.47,.12,Math.abs(x+headX-dogLine))*ramp(.03,.84,rise);
    // When the dog runs back, even the short left fork must part before
    // his eyes clear the grass. A hard shove bends the lower stalk too.
    const gap=x-.056-dogLine;
    const rush=Math.max(.66*run,carry*(.77+.23*ramp(-5.82,-5.13,dogZ)));
    const target=rush*ramp(-1.13,-.73,gap)*clamp(.34-gap,0,.62);
    if(last>t||t-last>.16||lastAspect!==aspect)pressure=target;
    else if(t>last)pressure=damp(pressure,target,target>pressure?19:7,dt);
    last=t;lastAspect=aspect;
    const dx=Math.min(.395*width-x-headX,flex+.097*brush+.006*weight)+pressure;
    const dz=.39*flex+.041*brush+.0021*sin(t*4.82)+.19*pressure;
    mat.uniforms.occupied.value=clamp(weight);
    mat.uniforms.roost.value=roost?1:0;
    mat.uniforms.parting.value=clamp(1.74*pressure);
    sway.set(dx,-.65*(dx*dx+dz*dz)-.047*brush-.006*weight-.13*pressure-.008*water.x-.016*hit,dz);
    stem.position.set(x,0,z);
    tip.set(x+headX,top,z+headZ).add(sway);
    anchor(sideTip,-.048,.674,.053);
    anchor(budTip,.095,.712,-.047);
    return roost?sideTip:tip;
  }
  return {update,tip,budTip,reply,visitor,
    get available(){return mat.uniforms.roost.value?1:1-mat.uniforms.occupied.value}
  };
}
