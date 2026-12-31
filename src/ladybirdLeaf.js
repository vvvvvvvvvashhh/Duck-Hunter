import * as T from "three";
import {clamp,random,TAU} from "./math.js";

// The shoot and the animal share millimetre coordinates. Along the blade,
// s=0 is the resting point, +s is towards the sunlit tip.
const V=T.Vector3;
export const tip=34;
const taper=s=>Math.sin(1.5707963*clamp((tip-s)/51));
const flex=s=>Math.pow(clamp((s+345)/379),2.12);
const rows=68;
const across=[-1,-.955,-.83,-.62,-.39,-.18,-.072,0,.072,.18,.39,.62,.83,.955,1];
const dew=[
  [25.5,-.33,.86],[19.03,.42,.62],[15.7,-.74,.44],[7.61,-.936,.58],
  [-10,-.81,.61],[-14.2,.784,1.11],[-14.8,.538,.24],[-18.7,.71,.41],
  [-25.11,-.81,.69],[-48.27,.821,1.07],[-77.61,-.815,.98]
];
export function breadth(s) {
  return (.11+9.91*taper(s)**.93+1.07*Math.exp(-(((s+157)/88)**2))-
    3.88*Math.exp(-(((s+345)/66)**2)))*(1-.251*clamp((-s+3)/89))*(1+.01*Math.sin(.39*s)+.014*Math.sin(.14*s));
}

export function bladeFrame(s,bend,p,x,y,z) {
  const q=s*s;
  p.set(-.914*s-.00205*q-.0000017*q*s,
         .396*s-.00220*q-.0000023*q*s,
         .143*s-.00037*q+.00000004*q*s).addScaledVector(bend,flex(s));
  x.set(-.914-.00410*s-.0000051*q,.396-.00440*s-.0000069*q,
         .143-.00074*s+.00000012*q);
  x.addScaledVector(bend,2.12/379*Math.pow(clamp((s+345)/379),1.12)).normalize();
  const roll=clamp((-s-8)/143);
  const twist=.075*Math.sin(.046*s)+.43*clamp(-s/271);
  z.set(.32+twist,.562,.757-twist*.38);
  // A kink below the dew line folds the two faces through the light.
  z.applyAxisAngle(x,roll*(.82+.64*Math.sin(.031*s+1.31)));
  y.crossVectors(z,x).normalize();
  z.crossVectors(x,y).normalize();
}

export function rib(s,u) {
  const m=Math.abs(u);
  return (.18*Math.exp(-u*u*138)+(.67+1.83*clamp((-s-16)/84))*m**1.51+.32*m**5+
    (.13*Math.sin(.39*s+u*2)+.08*Math.sin(.87*s))*m*m)*taper(s);
}

// Locate the rendered triangle, including the longitudinal wind displacement.
// This keeps all six feet on the tessellated surface even at the rolled edge.
export function placeFoot(leaf,s,y,out) {
  const {blade,position}=leaf.geometry.attributes;
  const w=across.length;
  const row=clamp(Math.floor(rows*(1-((tip-s)/379)**(1/1.53))),0,rows-1);
  const a=row*w,b=a+w;
  const sa=blade.getX(a),sb=blade.getX(b);
  const t=clamp((s-sa)/(sb-sa));
  const wa=blade.getZ(a),wb=blade.getZ(b);
  const half=wa*(1-t)+wb*t;
  const v=clamp(y/half,-1,1);
  let i=0;
  while(i<w-2 && v>across[i+1])i++;
  const l=a+i,r=b+i+1;
  const u0=across[i],u1=across[i+1];
  const along=(v-u0)*half/(u1-u0);
  const lower=along<wb*t;
  const third=lower?r-1:l+1;
  const weight=lower?t-along/wb:(along-wb*t)/wa;
  const alpha=lower?1-t:1-t-weight;
  const beta=1-alpha-weight;
  out.set(
    position.getX(l)*alpha+position.getX(r)*beta+position.getX(third)*weight,
    position.getY(l)*alpha+position.getY(r)*beta+position.getY(third)*weight,
    position.getZ(l)*alpha+position.getZ(r)*beta+position.getZ(third)*weight
  );
  return out.addScaledVector(leaf.material.uniforms.bend.value,(1-t)*flex(sa)+t*flex(sb));
}

function bladeGeometry() {
  const P=[],N=[],D=[],I=[];
  const center=new V(),F=new V(),W=new V(),U=new V(),zero=new V();
  const base=new V(),n=new V(),p=new V();
  function vertex(point,normal,s,d,w,type) {
    P.push(point.x,point.y,point.z);
    N.push(normal.x,normal.y,normal.z);
    D.push(s,d,w,type);
    return P.length/3-1;
  }
  function surface(s,u) {
    bladeFrame(s,zero,center,F,W,U);
    const width=breadth(s);
    base.copy(center).addScaledVector(W,u*width).addScaledVector(U,rib(s,u));
    const k=(rib(s,u+.008)-rib(s,u-.008)) / Math.max(.001,width*.016);
    n.copy(U).addScaledVector(W,-k).normalize();
    return width;
  }
  for(let j=0;j<=rows;j++) {
    const t=j/rows;
    const s=tip-379*(1-t)**1.53;
    for(let i=0;i<across.length;i++) {
      const u=across[i],w=surface(s,u);
      const b=vertex(base,n,s,u*w,w,0);
      const a=b-across.length;
      if(i*j>0) I.push(a-1,b-1,b,a-1,b,a);
    }
  }
  const rng=random(61497);
  // A fringe of short stiff trichomes, and a much finer scattering on the rib.
  for(let j=0;j<386;j++) {
    const s=tip-1-rng()**1.39*252;
    const side=rng()<.5?-1:1;
    const u=side*(j<294?.981+rng()*.027:rng()*.96);
    const w=surface(s,u);
    const b=vertex(base,n,s,u*w,w,1);
    p.copy(base).addScaledVector(F,.038+.096*rng());
    vertex(p,n,s,u*w,w,1);
    p.copy(base).addScaledVector(F,.15+rng()*.53).addScaledVector(n,.12+rng()*.36)
      .addScaledVector(W,side*(j<294?.13+.34*rng():.07*rng()));
    vertex(p,n,s,u*w,w,1);
    I.push(b,b+1,b+2);
  }
  // Each dew bead is a truncated sphere seated on the actual sloping surface.
  function bead(s,u,r) {
    const width=surface(s,u);
    const slices=r>.74?12:8;
    const rings=r>.74?7:5;
    const sideways=new V().crossVectors(n,F).normalize();
    const v=new V();
    base.addScaledVector(n,r*.22);
    for(let row=0;row<=rings;row++) {
      const lat=(row/rings)*1.828;
      for(let i=0;i<=slices;i++) {
        const a=i/slices*TAU;
        v.copy(F).multiplyScalar(Math.cos(a)*Math.sin(lat))
          .addScaledVector(sideways,Math.sin(a)*Math.sin(lat))
          .addScaledVector(n,Math.cos(lat));
        p.copy(base).addScaledVector(v,r);
        const b=vertex(p,v,s,u*width,width,2);
        const l=b-slices-1;
        if(i*row)I.push(l-1,b-1,b,l-1,b,l);
      }
    }
  }
  for(const spec of dew)bead(...spec);
  for(let i=0;i<32;i++) {
    const s=29-rng()*212;
    if(Math.abs(s)>13)bead(s,(rng()-.5)*1.65,.13+.37*rng()**2);
  }
  const geo=new T.BufferGeometry();
  for(const [name,a,k] of [["position",P,3],["normal",N,3],["blade",D,4]]) {
    geo.setAttribute(name,new T.Float32BufferAttribute(a,k));
  }
  geo.setIndex(I);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius+=28;
  return geo;
}

const leafVS=/*glsl*/`
uniform vec3 bend;
attribute vec4 blade;
varying vec4 data;
varying vec3 wp,wn;
void main() {
  float force=pow(clamp((blade.x+345.)/379.,0.,1.),2.12);
  vec4 p=modelMatrix*vec4(position+bend*force,1.);
  wp=p.xyz;
  wn=normalize(mat3(modelMatrix)*normal);
  data=blade;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;

const leafFS=/*glsl*/`
uniform vec3 lightDir;
uniform vec4 climate;
uniform vec4 visitor;
uniform vec3 contact[6];
uniform vec3 dew[11];
uniform vec4 coverShadows[2];
uniform float opening;
varying vec3 wp,wn;
varying vec4 data;
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1011,.1139,.1073));
  q+=dot(q,q.yzx+33.31);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 x){
  vec2 p=floor(x),u=fract(x);
  u=u*u*(3.-2.*u);
  return mix(mix(hash(p),hash(p+vec2(1,0)),u.x),mix(hash(p+vec2(0,1)),
    hash(p+vec2(1,1)),u.x),u.y);
}
void main(){
  vec3 view=normalize(cameraPosition-wp),n=normalize(wn);
  if(dot(view,n)<0.) n=-n;
  vec3 h=normalize(lightDir+view);
  float u=data.y/max(.01,data.z),m=abs(u);
  float s=data.x;
  float wet=climate.y,sky=climate.x;
  vec3 warm=mix(vec3(1.,.966,.79),vec3(1.,.65,.289),climate.z);
  vec3 tint=mix(vec3(.85,1.,1.13),vec3(.81,.942,1.23),1.-sky);
  vec3 color;
  if(data.w>1.5) {
    vec3 R=reflect(-view,n);
    float facing=sat(dot(n,view));
    float edge=pow(1.-facing,1.21);
    float l=sat(dot(n,h));
    float aa=clamp(length(fwidth(n)),.0,.85);
    float flash=pow(l,mix(327.,28.,sqrt(aa)));
    float lower=pow(sat(dot(n,normalize(view-lightDir*.748))),24.);
    float reflection=smoothstep(.018,.38,R.y+.061*sin(12.*R.x))*(.27+.59*edge);
    float canopy=.41+.59*smoothstep(.27,.81,noise(R.xy*5.7));
    vec3 refracted=refract(-view,n,.752);
    float lines=noise(vec2(3.6*refracted.x,54.*u+13.*refracted.y));
    vec3 magnified=mix(vec3(.058,.124,.022),vec3(.224,.303,.043),lines);
    color=magnified*(.21+.64*facing)*(.5+.5*sky);
    color+=mix(vec3(.502,.643,.849),vec3(.183,.35,.57),sat(R.y))*reflection*canopy;
    color+=vec3(.65,.79,.19)*lower*(.37+.62*sky);
    color+=warm*flash*(.83+3.18*sky)+tint*edge*.114;
  }else if(data.w>.5) {
    color=mix(vec3(.124,.155,.038),vec3(.811,.879,.401),sky)*(.64+.36*n.y);
  }else {
    float a=max(fwidth(u),.0001);
    float precisionMask=1.-smoothstep(.07,.33,a);
    float weave=noise(vec2(s*.18,u*63.));
    float cells=noise(vec2(s*1.8,u*86.));
    float chaff=noise(vec2(s*.013,12.*u));
    float longLines=sin(172.*u+.34*sin(.6*s+u*4.));
    float pale=1.-smoothstep(.029,.07+a,abs(u));
    float vein=1.-smoothstep(.024,.069+a,abs(m-.45));
    float edge=smoothstep(.899-a*.42,.995,m);
    float filaments=(weave-.5)*.424+(cells-.5)*.39+longLines*.054;
    float fade=smoothstep(16.,34.,s+chaff*5.)+.48*smoothstep(.68,.95,m)*smoothstep(.57,.72,chaff);
    float scar=smoothstep(.74,.93,chaff*.72+.28*weave)*smoothstep(.64,1.,m);
    vec3 albedo=mix(vec3(.074,.126,.029),vec3(.182,.257,.076),.52*chaff+.28*m);
    albedo=mix(albedo,vec3(.423,.289,.05),sat(.75*fade+.81*scar));
    albedo*=.85+filaments*precisionMask+.17*chaff+.38*pale+.21*vein+.62*edge;
    float ndl=dot(n,lightDir);
    float lambert=pow(max(.0,ndl),1.16);
    float transmitted=pow(max(.0,-ndl),.93);
    float wax=pow(sat(dot(n,h)),29.)*(.052+.097*wet);
    float gloss=pow(sat(dot(n,h)),108.)*(.17+.62*wet);
    color=albedo*(.174*tint+sky*warm*(1.24*lambert+.79*transmitted+.061))*(1.-wet*.22);
    color+=warm*sky*(wax+gloss+.068*edge+.026*pale)*(.84+filaments*precisionMask);
    float mottled=noise(vec2(s*.79,u*19.3));
    color*=1.-.37*precisionMask*smoothstep(.75,.913,mottled)*smoothstep(.21,.92,m);
    if(s>-85.){
      for(int i=0;i<11;i++){
        vec2 delta=(data.xy-dew[i].xy)/dew[i].z;
        vec2 offset=delta+vec2(.79,-.12);
        vec2 lens=delta+vec2(1.22,-.17);
        float shade=1.-smoothstep(.39,1.78,dot(offset,offset));
        color*=1.-.58*shade;
        color+=vec3(.453,.46,.136)*sky*exp(-7.31*dot(lens,lens));
      }
    }
  }
  if(visitor.w>.002) {
    vec2 p=data.xy-visitor.xy;
    vec2 ao=p/vec2(7.17,4.86);
    vec2 projected=(p+vec2(5.64,-.38)*visitor.z)/vec2(10.34,6.47);
    float umbra=1.-smoothstep(.62,1.45,dot(projected,projected));
    float red=.0;
    if(opening>.001) {
      umbra*=1.-.47*opening;
      for(int i=0;i<2;i++){
        vec2 d=data.xy-coverShadows[i].xy;
        vec2 axis=coverShadows[i].zw-coverShadows[i].xy;
        vec2 foot=d-axis*sat(dot(axis,d)/max(.01,dot(axis,axis)));
        float penumbra=25.86+13.5*(visitor.z-1.);
        float shadow=1.-smoothstep(2.31,penumbra,dot(foot,foot));
        umbra=max(umbra,shadow*opening*.81);
        red+=shadow*(1.-.78*shadow)*opening;
      }
    }
    float shadow=(1.-.67*exp(-dot(ao,ao)))*(1.-.724*sky*umbra);
    for(int i=0;i<6;i++){
      vec2 d=(data.xy-contact[i].xy)*vec2(.94,1.26);
      shadow*=1.-contact[i].z*.63*exp(-dot(d,d));
    }
    color*=mix(vec3(1.),vec3(shadow,shadow,shadow*.8+.2),visitor.w);
    color+=vec3(.041,.005,.001)*red*visitor.w*sky;
  }
  color*=1.+.28*climate.w;
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`;

export function makeLeaf(uniforms) {
  const sites=dew.map(([s,y,r])=>new V(s,y*breadth(s),r));
  const mesh=new T.Mesh(bladeGeometry(),new T.ShaderMaterial({
    uniforms:{...uniforms,dew:{value:sites}},vertexShader:leafVS,fragmentShader:leafFS,side:T.DoubleSide
  }));
  mesh.name="Bent oat • dew and trichomes";
  return mesh;
}
