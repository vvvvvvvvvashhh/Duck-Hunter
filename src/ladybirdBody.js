import * as T from "three";
import {clamp,ramp} from "./math.js";

const V=T.Vector3;

// Dorsal outline measured along the insect, in millimetres. Pairs of elytra
// are built from the same sections, with a narrow sutural gap at the midline.
const sections=[
  [-8.97,.21,1.93,2.08],[-8.79,1.64,1.84,3.13],
  [-8.03,3.41,1.74,4.81],[-6.82,4.93,1.61,6.33],
  [-5.06,5.87,1.58,7.43],[-3.04,6.35,1.59,8.01],
  [-.63,6.46,1.64,8.19],[1.42,6.18,1.68,7.94],
  [3.17,5.77,1.75,7.49],[4.67,5.08,1.79,6.94],[5.48,4.04,1.95,6.19]
];

function shape(i,u,j) {
  const a=sections[Math.max(0,i-1)][j],b=sections[i][j];
  const c=sections[i+1][j],d=sections[Math.min(sections.length-1,i+2)][j];
  return b+.5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(-a+3*b-3*c+d)));
}

function elytron(side) {
  const P=[],I=[],A=[];
  const rows=40,cols=22;
  for(let j=0;j<=rows;j++) {
    const along=j/rows,s=along*(sections.length-1);
    const k=Math.min(sections.length-2,Math.floor(s));
    const x=shape(k,s-k,0),y=shape(k,s-k,1);
    const base=shape(k,s-k,2),z=shape(k,s-k,3);
    for(let i=0;i<=cols;i++) {
      const a=1.633*i/cols;
      const r=Math.sin(a);
      const crown=Math.cos(a);
      const notch=1.56*ramp(.67,1,along)*(1.-r**1.46);
      const lip=ramp(1.39,1.63,a)*.175;
      const seam=.023+.021*ramp(.82,1,along);
      P.push(x-notch,side*(seam+y*r+lip),base+(z-base)*crown-.075*Math.exp(-a*46));
      A.push(0,a*5.78);
      if(i*j>0) {
        const b=P.length/3-1,a0=b-cols-1;
        if(side===1) I.push(a0-1,b-1,b,a0-1,b,a0);
        else I.push(a0-1,b,b-1,a0-1,a0,b);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(P,3));
  geo.setAttribute("badge",new T.Float32BufferAttribute(A,2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return geo;
}

// Collapse all static chitin plates on the same joint into one draw.
function form(rows) {
  const P=[],N=[],I=[],A=[];
  for(const [kind,x,y,z,sx,sy,sz,res=14] of rows) {
    const shape=new T.SphereGeometry(1,res,Math.max(6,Math.round(res*.63)));
    shape.scale(sx,sy,sz);
    shape.translate(x,y,z);
    const offset=P.length/3;
    for(const k of shape.index.array)I.push(k+offset);
    for(let j=0;j<shape.attributes.position.count;j++) A.push(kind,0);
    P.push(...shape.attributes.position.array);
    N.push(...shape.attributes.normal.array);
    shape.dispose();
  }
  const g=new T.BufferGeometry();
  for(const [key,a,n] of [["position",P,3],["normal",N,3],["badge",A,2]]) {
    g.setAttribute(key,new T.Float32BufferAttribute(a,n));
  }
  g.setIndex(I);
  return g;
}

const skinVS=/*glsl*/`
#ifndef USE_INSTANCING
  attribute vec2 badge;
#endif
varying vec2 mark;
varying vec3 point,wp,wn;
void main(){
  vec4 p=vec4(position,1.);
  vec3 n=normal;
  #ifdef USE_INSTANCING
    p=instanceMatrix*p;
    mat3 basis=mat3(instanceMatrix);
    n=basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])));
    mark=vec2(5.,0.);
  #else
    mark=badge;
  #endif
  point=p.xyz;
  vec4 v=modelMatrix*p;
  wp=v.xyz;
  wn=normalize(mat3(modelMatrix)*n);
  gl_Position=projectionMatrix*viewMatrix*v;
}`;

const skinFS=/*glsl*/`
uniform vec3 lightDir;
uniform vec4 climate;
varying vec2 mark;
varying vec3 point,wp,wn;
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){
  vec3 x=fract(p.xyx*vec3(.1031,.11369,.13787));
  x+=dot(x,x.yzx+19.19);
  return fract((x.x+x.y)*x.z);
}
float noise(vec2 p){
  vec2 u=fract(p),i=floor(p);
  u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),
    hash(i+vec2(1,1)),u.x),u.y);
}
float oval(vec2 p,float x,float y,float a,float b){
  return length((p-vec2(x,y))/vec2(a,b));
}
// Reflected sky, irregular canopy and the grazing line of the reeds below
// the insect. The reflection and the hard solar lobe move with the shell.
vec3 marsh(vec3 r) {
  vec2 c=r.xz*5.63+r.y;
  float foliage=noise(c)+.41*noise(c*3.);
  float canopy=smoothstep(.66,.94,foliage+.14*r.x)*smoothstep(.18,.81,r.x);
  float field=smoothstep(-.04,.209,r.y+foliage*.25-.173);
  vec3 sky=mix(vec3(.857,.937,.982),vec3(.167,.421,.746),sat(r.y));
  sky*=1.-canopy*.88;
  vec3 lower=mix(vec3(.029,.037,.008),vec3(.217,.183,.064),sat(foliage*.64));
  return mix(lower,sky,field);
}
void main(){
  vec3 view=normalize(cameraPosition-wp);
  vec3 n=normalize(wn);
  if(dot(view,n)<0.)n=-n;
  vec3 p=point;
  float kind=mark.x;
  float sun=climate.x;
  vec3 key=mix(vec3(1.,.94,.84),vec3(1.,.7,.44),climate.z);
  vec2 d=vec2(p.x,abs(p.y));
  float fine=1.-smoothstep(.06,.45,length(fwidth(d)));
  vec2 tooth=p.xy*7.1+p.z*.71;
  float pit=noise(tooth*1.61);
  float mottling=noise(p.xy*1.41+p.z*.35);
  n=normalize(n+vec3(pit-.5,noise(tooth*.92)-.5,mottling-.5)*(.012+.027*fine));
  float nl=dot(n,lightDir);
  float nv=sat(dot(n,view));
  float diffuse=sun*max(nl,0.);
  float fill=.14+.14*sat(n.y*.5+.5)+.065*nv;
  float ao=.54+.46*smoothstep(1.45,4.15,p.z);
  vec3 ivory=vec3(.938,.842,.592);
  vec3 carbon=vec3(.0033,.0041,.0046);
  vec3 albedo=carbon;
  vec3 transmission=vec3(0.);
  float gloss=1.;
  float seam=1.;
  if(kind<.5){
    // Three pairs and the one common sutural spot, measured along the arc
    // instead of projected onto a flat plane.
    vec2 q=vec2(p.x,mark.y);
    q+=vec2(.092,.07)*(mottling-.5);
    q.x+=sign(p.y)*.043;
    float dist=oval(q,2.49,.0,1.16,1.24);
    dist=min(dist,oval(q,1.61,4.91,1.19,1.26));
    dist=min(dist,oval(q,-1.48,2.55,1.36,1.41));
    dist=min(dist,oval(q,-5.36,4.31,1.26,1.28));
    float w=min(.38,.017+fwidth(dist)*.59);
    float ink=1.-smoothstep(1.-w,1.+w,dist+.056*(pit-.5));
    float scale=smoothstep(0.,9.4,mark.y);
    float orange=sat(.36+.23*mottling+.17*scale+.13*sin(.62*p.x)+.064*fine*pit);
    vec3 lacquer=mix(vec3(.49,.0022,.0015),vec3(.974,.034,.002),orange);
    float border=smoothstep(8.42,9.43,mark.y);
    lacquer=mix(lacquer,vec3(.466,.074,.004),border);
    float pale=1.-smoothstep(.66,1.,oval(q,4.36,1.44,.74,.76));
    albedo=mix(mix(lacquer,carbon,ink),ivory,pale);
    float thin=.22+.78*pow(1.-nv,2.);
    vec3 scatter=vec3(.303,.028,.001)*(.35+thin+border*1.34);
    transmission=scatter*(.30+.70*sat(-nl))*(1.-ink)*(1.-pale);
    seam=.42+.58*smoothstep(.0,.114,d.y);
    if(!gl_FrontFacing){
      albedo*=vec3(.51,.34,.23);
      transmission*=vec3(1.29,1.46,1.);
      gloss=.36;
    }
  }else if(kind<1.5){
    float cheek=oval(d,5.93,3.87,1.53,1.73);
    float notch=oval(d,4.89,2.83,.74,.39);
    float hue=smoothstep(.92,1.15,notch)*(1.-smoothstep(.89,1.06,cheek));
    albedo=mix(carbon,ivory,hue*smoothstep(1.83,3.18,p.z));
    gloss=.75;
  }else if(kind<2.5){
    float face=oval(d,7.82,1.21,.56,.42);
    albedo=mix(carbon,ivory,(1.-smoothstep(.82,1.12,face))*smoothstep(3.58,4.27,p.z));
    gloss=.67;
  }else if(kind<3.5){
    albedo=vec3(.005,.007,.008);
    gloss=1.31;
    n=normalize(n+vec3(.083,.076,.094)*(pit-.5)*fine);
  }else if(kind<4.5){
    float bands=fract((p.x+.034*p.y*p.y)*.69);
    float ridge=smoothstep(.69,.91,bands)*(1.-smoothstep(.91,.99,bands));
    albedo=mix(carbon,vec3(.051,.025,.008),ridge*.66);
    gloss=.44+.17*ridge;
  }else{
    albedo=mix(carbon,vec3(.056,.018,.005),.29+.32*(1.-nv));
    gloss=.72;
  }
  vec3 light=albedo*(fill+key*diffuse*1.08)+transmission;
  vec3 halfAngle=normalize(view+lightDir);
  float nh=sat(dot(n,halfAngle));
  float pixel=dot(fwidth(n),fwidth(n));
  float cone=.0023+min(.048,pixel)*.37;
  float hot=exp(-2.*(1.-nh)/cone)*(.0023/cone);
  float fresnel=pow(1.-nv,4.);
  vec3 ray=reflect(-view,n);
  vec3 reflected=marsh(ray);
  float reflection=.084+.32*fresnel;
  vec3 spec=reflected*reflection;
  vec3 skylight=normalize(view+normalize(vec3(.838,.526,.156)));
  float window=pow(sat(dot(n,skylight)),138.);
  spec+=vec3(.81,.897,1.)*window*(.12+.46*reflected.g);
  spec+=key*sun*(hot*3.34+pow(nh,43.)*.126);
  spec+=vec3(.145,.098,.023)*pow(sat(dot(n,vec3(.63,-.73,.19))),16.);
  vec3 color=ao*seam*(light+spec*gloss)*(1.+.059*fine*(pit-.5));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}`;

function appendages(root,material) {
  const joints=new T.InstancedMesh(new T.SphereGeometry(1,8,5),material,128);
  joints.instanceMatrix.setUsage(T.DynamicDrawUsage);
  joints.frustumCulled=false;
  joints.name="Tripod gait • tarsi and clubbed antennae";
  root.add(joints);
  const M=new T.Matrix4(),q=new T.Quaternion(),up=new V(0,1,0);
  const span=new V(),middle=new V(),scale=new V();
  let count=0;
  function link(a,b,r,k=1) {
    span.subVectors(b,a);
    const l=span.length();
    if(l<.00001)return;
    q.setFromUnitVectors(up,span.multiplyScalar(1/l));
    middle.addVectors(a,b).multiplyScalar(.5);
    scale.set(r,.5*l+.54*r,r*k);
    joints.setMatrixAt(count++,M.compose(middle,q,scale));
  }
  const coxa=new V(),hip=new V(),knee=new V(),ankle=new V(),toe=new V(),claw=new V();
  const a=new V(),b=new V(),c=new V();
  const X=[4.67,.24,-3.47],Y=[5.46,7.22,6.41];
  return function articulate(t,feet,air,head) {
    count=0;
    for(let i=0;i<6;i++) {
      const row=i%3,side=i<3?1:-1,stance=feet[i];
      const dir=1-row;
      coxa.set(X[row],side*1.74,1.79);
      hip.set(X[row]-.17*dir,side*3.18,.87);
      knee.set(X[row]-.25*dir+.18*(stance.x-X[row]),
        side*(Y[row]+.36*air),1.24+.24*stance.z+.62*air);
      ankle.copy(stance);
      ankle.x-=dir*.76+.12;
      ankle.y-=side*.26;
      ankle.z+=.36;
      toe.copy(stance);
      toe.z+=.11;
      link(coxa,hip,.39);link(hip,knee,.32,1.14);link(knee,ankle,.241);
      link(ankle,toe,.167);
      for(const j of [-1,1]){
        claw.copy(stance);
        claw.x+=dir*.248+j*.137;
        claw.y+=side*(.211+j*.084);
        link(toe,claw,.073);
      }
      const hairs=row===1?4:3;
      for(let j=0;j<hairs;j++) {
        a.lerpVectors(knee,ankle,.29+.17*j);
        b.copy(a);b.x-=.27;b.y+=side*.3;b.z+=.13;
        link(a,b,.036);
      }
    }
    for(const s of [-1,1]) {
      const lift=Math.sin(t*13.1+s*1.4)*.37+.22*Math.sin(7.37*t);
      const tilt=.24+.34*Math.cos(7.81*t+s*.87)+.12*Math.sin(22.6*t);
      const shift=head.rotation.z*2;
      a.set(8.11,s*1.76+shift,2.68);
      const length=1-.28*air;
      for(let j=1;j<=11;j++) {
        const u=j/11;
        b.set(8.11+(3.61*u-.47*u*u)*length,
          s*(1.76+(.84+tilt)*u+1.05*u*u)*length+shift,
          2.68+.61*Math.sin(u*2.6)+u*lift-.22*u);
        link(a,b,j<8?.092:j<11?.159:.202);
        a.copy(b);
      }
      a.set(8.22,s*.73,2.22);
      b.set(8.94,s*.99,1.77);
      c.set(9.38,s*(.88+.23*Math.sin(26*t+s)),1.57+.1*Math.sin(t*18+s));
      link(a,b,.18);link(b,c,.133);
    }
    joints.count=count;
    joints.instanceMatrix.needsUpdate=true;
  };
}

export function makeBeetle(uniforms) {
  const material=new T.ShaderMaterial({
    vertexShader:skinVS,fragmentShader:skinFS,uniforms,side:T.DoubleSide
  });
  const body=new T.Group();
  body.name="Coccinella • seven spots";
  const chest=new T.Mesh(form([
    [4,-1.77,0,2.76,6.89,5.68,2.11,24],
    [4,3.63,0,2.33,3.68,4.06,1.62],
    [1,4.63,0,3.59,2.91,4.72,3.14,30],
    [4,3.76,0,6.33,.71,.81,.47]
  ]),material);
  const head=new T.Group();
  head.position.set(6.14,0,3.1);
  const face=new T.Mesh(form([
    [2,7.26,0,3.07,1.86,2.72,1.94,24],
    [3,7.91,2.03,3.48,.82,.73,.82],
    [3,7.91,-2.03,3.48,.82,.73,.82]
  ]),material);
  face.position.copy(head.position).negate();
  head.add(face);
  body.add(chest,head);
  const covers=[1,-1].map(s=>{
    const pivot=new T.Group();
    pivot.position.set(3.91,s*2.22,5.86);
    const wing=new T.Mesh(elytron(s),material);
    wing.position.copy(pivot.position).negate();
    pivot.add(wing);
    body.add(pivot);
    return pivot;
  });
  const move=appendages(body,material);
  function pose(t,feet,opening,air) {
    head.rotation.z=(.102*Math.sin(7.42*t)+.038*Math.sin(t*11.02))*(1-air*.74);
    head.rotation.y=.038+.068*Math.sin(5.2*t+.4)-.085*opening;
    move(t,feet,air,head);
    for(let i=0;i<2;i++) {
      const sign=i===0?1:-1;
      const o=clamp(opening+(i===0?.019:-.019)*Math.sin(Math.PI*opening));
      covers[i].rotation.set(sign*.748*o,.845*o,-sign*.764*o,"ZYX");
    }
  }
  return {body,pose,covers};
}
