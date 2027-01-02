import {gustBand} from './gust-band.js';
import * as T from 'three';
import {random,TAU,fovSpan} from './math.js';
import {apertures,sunFrame} from './sunlight.js';

// Sparse grass panicles. A stem, its alternating branchlets, hanging
// spikelets and terminal awns share a root and move with the reed bank.
// Everything in the stand is opaque geometry in a single indexed draw.
function stand(){
  const r=random(45071),P=[],tint=[],bend=[],directions=[],tri=[];
  const a=new T.Vector3(),b=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),n=new T.Vector3();
  let foot,seed,tall;
  const brown=new T.Color(0xa27d36),lemon=new T.Color(0xf1cd78);
  const pale=new T.Color(0xe3d883),olive=new T.Color(0x77863a),c=new T.Color();
  function vertex(p,x,y,pigment,light,thin){
    const i=P.length/3;
    P.push(p.x+x*u.x+y*v.x,p.y+x*u.y+y*v.y,p.z+x*u.z+y*v.z);
    tint.push(pigment.r*light,pigment.g*light,pigment.b*light);
    directions.push(x*u.x+y*v.x,x*u.y+y*v.y,x*u.z+y*v.z);
    bend.push(foot,seed,p.y/tall,thin);
    return i;
  }
  function rod(p,q,w,tip,color,light,thin,sides=3){
    n.subVectors(q,p).normalize();
    u.set(n.y,-n.x,0).normalize();v.crossVectors(n,u);
    const j=P.length/3;
    for(let i=0;i<sides;i++){
      const angle=i*TAU/sides;
      const x=Math.cos(angle),y=Math.sin(angle);
      vertex(p,x*w,y*w,color,light,thin);
      vertex(q,x*tip,y*tip,color,light*(1+.14*thin),thin);
      const k=j+2*i,m=j+2*((i+1)%sides);
      tri.push(k,m,m+1,k,m+1,k+1);
    }
  }
  // One patch opens toward camera, a second stands behind the dog.
  // Depth stays in world space when following a bird or changing focus.
  const clumps=[
    [.042,3.52,.891,6],[.119,4.24,.967,4],[.275,3.67,.758,5],
    [.335,4.49,.888,4],[.386,5.18,.872,3],[.634,4.39,.903,5],
    [.686,3.23,.724,3],[.796,4.94,.913,6],[.873,4.54,.875,4],
    [.947,3.35,.835,7],[.997,4.14,.961,5]
  ];
  for(const [lane,d,h,stems] of clumps)for(let k=0;k<stems;k++){
    const z=-d+(r()-.5)*.49;
    foot=(lane-.5)*fovSpan*-z;
    seed=TAU*r();
    tall=h*(k===0?1:.674+.31*r());
    const x=.15*(r()-.5),angle=r()*TAU;
    const lean=Math.cos(angle)*(.086+.146*r());
    const bow=(r()-.5)*.251,depth=Math.sin(angle)*.128;
    const stem=t=>new T.Vector3(x+t*lean+t*t*bow,.024+t*tall-.054*t**6,z+t*t*depth);
    for(let j=0;j<13;j++){
      const t=j/13;
      c.copy(olive).lerp(pale,.54*t);
      rod(stem(t),stem(t+1/13),.0024-.0014*t,.0023-.0014*t,c,.63+.28*t,.14);
    }
    // A slender flag leaf, curved under its own weight.
    const point=stem(.528),side=r()>.5?1:-1;
    function flag(t){return new T.Vector3(point.x+side*(.067*t+.086*t*t),point.y+.271*t-.213*t*t,point.z+.042*t)}
    for(let j=0;j<9;j++){
      const t=j/9;
      a.copy(flag(t));b.copy(flag(t+1/9));
      rod(a,b,.0046*(1-t*t),.0046*(1-(t+.107)**2),olive,.79+.13*t,.22);
    }
    const count=8+Math.floor(r()*6);
    for(let j=0;j<count;j++){
      const f=j/count;
      const t=.778+.216*f,base=stem(t);
      const az=seed+2.4*j+.45*r(),dx=Math.cos(az),dz=Math.sin(az);
      const reach=(.032+.064*r())*(1-.74*f);
      const tip=base.clone().add(new T.Vector3(dx*reach,.049+.049*r(),dz*reach));
      const mid=base.clone().lerp(tip,.6);mid.y+=reach*.29;
      rod(base,mid,.00104,.00079,pale,.73,.81);
      rod(mid,tip,.00079,.00059,lemon,.84,.91);
      for(let q=0;q<1+(j%4===0);q++){
        const dir=q===0?1:-.35;
        const len=.021+.015*r();
        const w=.0031+.002*r();
        const end=tip.clone().add(new T.Vector3((.38*dir*dx+.13)*len,-len,(.43*dir*dz-.21)*len));
        const belly=tip.clone().lerp(end,.56);
        belly.x+=.003*dx;
        c.copy(brown).lerp(lemon,.27+.71*r());
        rod(tip,belly,.0013,w,c,.92,.84,5);
        rod(belly,end,w,.0008,c,1,.71,5);
        a.copy(end).sub(tip).multiplyScalar(1.19).add(end);a.y-=.013;
        rod(end,a,.00068,.00014,pale,1.07,.99);
      }
    }
  }
  const g=new T.BufferGeometry();
  for(const [id,array,count] of [['position',P,3],['pigment',tint,3],['root',bend,4],['radial',directions,3]]){
    g.setAttribute(id,new T.Float32BufferAttribute(array,count));
  }
  g.setIndex(tri);
  return g;
}

const vertex=/*glsl*/`
attribute vec4 root;
attribute vec3 radial,pigment;
${gustBand}
uniform vec4 air,contact;
uniform float aspect;
varying vec3 tint,normalOut,world;
varying vec2 fraction;
void main(){
  vec3 p=position;
  float h=root.z;
  float t=air.x-.213*h;
  float x=root.x*max(.8,aspect);
  float phase=t*2.13-2.63*x+1.3*p.z;
  float packet=sin(phase)+.51*sin(phase*1.86+.34*root.y);
  float flicker=sin(root.y+8.3*t)*.14+.27*sin(5.1*t+1.4*x+root.y);
  float dip=air.y*(.27+.31*packet+.73*flicker)+1.61*gustBand(vec2(x,p.z),t-.12);
  float press=exp(-4.7*pow(abs(x-contact.x),2.)-3.1*pow(abs(p.z-contact.y),2.));
  float brush=contact.w*exp(-13.*pow(abs(p.x+x-contact.z),2.));
  float side=p.x+x-contact.x;
  float nearDog=1.-smoothstep(.098,.452,abs(side));
  nearDog*=smoothstep(contact.y-1.09,contact.y+.24,p.z);
  float shove=press*clamp(6.*(x-contact.x),-1.,1.)*.127+brush*.113;
  shove+=.09*nearDog*clamp(7.*side,-1.,1.);
  float travel=.081*dip+.146*air.z+shove;
  p.x+=x+h*h*travel;
  p.z+=h*h*(.039*dip+.032*air.z);
  p.y-=h*h*(abs(travel)*.27+air.w*.083+.041*press+.307*nearDog);
  world=p;
  normalOut=normalize(radial);
  tint=pigment;
  fraction=vec2(root.w,h);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const fragment=/*glsl*/`
varying vec3 tint,normalOut,world;
varying vec2 fraction;
uniform vec3 uWorldSun;
uniform vec4 weather;
${apertures}
void main(){
  vec3 n=normalize(normalOut),v=normalize(cameraPosition-world);
  float thin=fraction.x;
  float gap=inShaft(world);
  float canopy=smoothstep(.36,.93,fraction.y);
  float open=gap*(.11+.88*canopy);
  float nl=dot(n,uWorldSun);
  float forward=pow(max(0.,dot(-v,uWorldSun)),3.);
  float glint=pow(max(0.,dot(n,normalize(uWorldSun+v))),19.);
  vec3 sun=mix(vec3(1.16,.895,.629),vec3(1.48,.653,.26),weather.x);
  vec3 sky=mix(vec3(.182,.221,.237),vec3(.274,.335,.423),weather.y);
  float back=(.71+.81*forward)*thin*(.38+.91*max(0.,-nl));
  vec3 c=tint*(sky*(.27+.73*canopy)+sun*open*(back+.23+max(0.,nl)));
  c+=sun*open*(.082+.44*weather.z)*glint;
  c+=sun*open*thin*thin*(.085+.34*forward);
  c+=weather.w*tint*vec3(.4,.52,.68);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
export function meadowOats(scene,camera){
  const air=new T.Vector4(),contact=new T.Vector4(),weather=new T.Vector4();
  const uniforms={...sunFrame(camera),air:{value:air},contact:{value:contact},weather:{value:weather},aspect:{value:1}};
  const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms,side:T.DoubleSide});
  const grass=new T.Mesh(stand(),mat);
  grass.name='Wild oats';
  grass.frustumCulled=false;
  scene.add(grass);
  return (t,state,hand)=>{
    const w=state.weather;
    uniforms.aspect.value=state.aspect;
    const age=Math.max(0,t-hand.last);
    contact.set(state.dogX,state.dogZ,hand.x,(hand.force||0)*Math.exp(-4.1*age)*Math.cos(age*11.2));
    air.set(t,state.wind,w.gust,w.wet);
    weather.set(w.gold,w.overcast,w.wet,w.flash);
  };
}
