import * as T from 'three';
import {random,TAU} from './math.js';
import {upland} from './fieldSlope.js';
import {trackAt} from './reedsSoil.js';
import {coatOcclusion} from './hound-shadow.js';
import {sunFrame} from './sunlight.js';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {gustBand} from './gust-band.js';

// The hedge foot, field edge and trampled run are separate communities.
// A folded leaf and both sides of its midrib share the stem's wind phase.
function bank(){
  const rand=random(0x762ce4),p=[],indices=[],habitat=[],blade=[],base=[];
  const {cos,sin,pow,PI}=Math;
  let x,y,z,anchor,tint,phase,fatigue;
  function site(x0,d,group,hue){
    anchor=group;x=x0;y=upland(x,d)-.03;z=-d;
    tint=hue;phase=rand();fatigue=.72+.53*rand();
  }
  function vert(cx,cy,cz,u,v,kind,shade,hue){
    p.push(cx,cy,cz);
    blade.push(u,v,kind,hue);
    habitat.push(anchor,phase,fatigue,shade);
    base.push(x,y,z);
  }
  function quad(i,w){
    indices.push(i,i+w,i+1,i+1,i+w,i+w+1);
  }
  // Arched transverse sections. Serrations become less pronounced toward
  // the terminal point, where one edge rolls over the other in sunlight.
  function leaf(ax,ay,az,a,len,r,lift,curl,kind,shade){
    const n=z< -7?5:8;
    const dx=cos(a),dz=sin(a),roll=(rand()-.5)*1.68,wave=rand()*TAU;
    const tip=rand()*.42-.21,hue=tint+rand()*.17;
    for(let i=0;i<=n;i++){
      const t=i/n,side=sin(PI*t)*tip*len;
      const w=r*pow(sin(PI*t),kind===1?.51:.82)*(.75+.51*t);
      const q=a+tip*t,winding=roll*t+.19*sin(wave+8*t);
      const xx=ax+dx*len*t-dz*side;
      const yy=ay+len*t*(lift-t*t*curl)+.057*len*sin(PI*t);
      const zz=az+dz*len*t+dx*side;
      for(let j=-1;j<=1;j++){
        const edge=j*w;
        const wy=sin(winding)*edge+Math.abs(edge)*(.19+.14*sin(wave+13.8*t+j*.6));
        const k=cos(winding)*edge;
        if(i<n&&j<1)quad(p.length/3,3);
        vert(xx-sin(q)*k,yy+wy,zz+cos(q)*k,j,t,kind,shade,hue);
      }
    }
  }
  function stem(h,dx,dz,r,seed){
    const n=6;
    const sway=(rand()-.5)*h*.121;
    const reach=t=>[x+dx*t*t+sway*t,y+h*t,z+dz*t*t];
    for(let i=0;i<=n;i++){
      const t=i/n,[cx,cy,cz]=reach(t);
      if(i<n)quad(p.length/3,2);
      for(const j of [-1,1])vert(cx+j*r*(1-.76*t),cy,cz,j,t,3,.691,tint);
    }
    const nLeaves=seed?5:7;
    let turn=rand()*TAU;
    for(let i=0;i<nLeaves;i++){
      const f=i/nLeaves,t=.11+f*(seed?.54:.85),len=Math.min(.179,.32*h)*(.71+.51*rand())*(1.-.47*f);
      leaf(...reach(t),turn,len,len*(.142+.086*rand()),.42+f*.29,.26+rand()*.56,1,.54+.42*t);
      turn+=2.4+.57*rand();
    }
    if(seed){
      // Late dock. The scattered three-winged fruit darkens to rust.
      for(let i=0;i<15;i++){
        const t=.62+.37*rand(),r=(1.17-t)*.082;
        const [cx,cy,cz]=reach(t);
        const tx=cos(turn)*r,tz=sin(turn)*r;
        turn+=2.4;
        for(let k=0;k<4;k++){
          const f=k*.23;
          const px=cx+f*tx,py=cy+f*(r+.026),pz=cz+f*tz;
          const radius=.0045+rand()*.0067;
          const j=p.length/3;
          vert(px-radius,py,pz,-1.,0,4,.85,tint);
          vert(px+radius,py-radius*.17,pz,1.,0,4,.85,tint);
          vert(px+radius*.71,py+radius*2.66,pz+radius,0,1,4,.84,tint);
          indices.push(j,j+1,j+2);
        }
      }
    }
  }
  function rosette(h,habit){
    const q=rand()*TAU;
    for(let i=0;i<7;i++){
      const s=i/7;
      const len=(.46+.45*rand())*h*(.96-.41*s);
      leaf(x,y,z,q+2.4*i,len,len*(.058+.071*rand()),habit+.46+s*1.27,
        .24+.47*rand(),0,.51+.41*s);
    }
  }
  // Low, old growth underneath the live grass. All of this stays in
  // the wake solver even when the dog runs back by a different path.
  for(let i=0;i<216;i++){
    const d=3.56+2.39*rand(),x=(rand()-.5)*3.54;
    site(x,d,0,.113+.39*rand());
    rosette((.203+.273*rand())*(1-.706*trackAt(x,d)),d<4.07?-.164:.156);
  }
  // Tall ragged patches interleave with the field, leaving lanes between.
  const stands=[
    [-6.1,10.89,.72,.53,.81,-1],[-5.48,10.53,.68,.34,.47,-1],
    [-6.92,11.12,.64,.59,.57,-1],[-5.07,11.91,.52,.41,.55,-1],
    [4.97,9.62,.58,.49,.51,1],[3.87,10.12,.62,.38,.571,1],
    [5.83,10.12,.75,.38,.78,1],[3.54,11.02,.71,.51,.67,1],
    [-2.77,6.96,.55,.59,.59,0],[-2.12,7.38,.46,.59,.36,0],
    [1.81,7.19,.48,.46,.54,0],[1.35,6.23,.37,.46,.46,0],
    [-.79,5.51,.21,.27,.452,0],[.518,5.11,.26,.48,.431,0],
    [-1.414,4.43,.19,.21,.51,0],[1.944,4.17,.21,.42,.53,0]
  ];
  for(const [ox,d,rad,dz,h,group] of stands){
    const hue=rand()*.731;
    for(let i=0;i<(group?31:17);i++){
      const q=rand()*TAU,l=Math.sqrt(rand()),a=ox+rad*l*cos(q),b=d+dz*l*sin(q);
      const size=h*(.51+.73*rand())*(1.-.296*l);
      site(a,b,group,hue+rand()*.19);
      if(i%3===0)rosette(size,.19);
      else stem(size,(rand()-.381)*.577*size,(rand()-.5)*.421*size,.004+rand()*.003,(group||Math.abs(a)>1.16)&&i%7===1);
    }
  }
  // The hound's run. Low clover, broken oat stalks and crushed blades
  // follow the contours of the bank rather than the camera or the dog.
  function clipping(q,len,w,h,kind,pitch,bow){
    const s=sin(q),c=cos(q);
    const hue=rand()*.36+tint;
    const cuts=kind===6?4:3;
    const start=p.length/3;
    const top=(kind===6?.77:.59)+.49*rand();
    for(let n=0;n<=cuts;n++){
      const u=n/cuts;
      const l=len*u;
      const ex=x+c*l,ez=z+s*l;
      const ey=y+pitch*u+h*sin(u*2.51+u*u*bow)-.059*l;
      const width=kind===6?(.104+Math.pow(Math.max(0,sin(Math.PI*(.065+.914*u))),.61))*w:
        kind===8?w*(1-.139*u):w*(1.-.86*u*u);
      const shadow=.36+top*.78*u;
      const slope=.46*sin(q+u*1.16)+.18*cos(bow);
      for(const sign of [-1,1]){
        vert(ex-sign*width*s,ey+sign*width*slope,ez+sign*width*c,sign,u,kind,shadow,hue);
      }
      if(n<cuts)quad(start+2*n,2);
    }
  }
  // A strip of new grass on either side of the muddy tread. Reserve
  // small unbroken clumps rather than applying density per blade.
  for(let i=0;i<3570;i++){
    const d=2.76+rand()*2.638,ax=(rand()-.5)*2.061-.139;
    const wear=trackAt(ax,d);
    if(wear<.064||rand()>wear+.021)continue;
    const level=.38*sin(ax*18.11+d*3.6)+.31*sin(ax*6.3-d*13.6)+.26*cos(41*ax+3*d);
    const groove=Math.abs(ax+.12+.113*sin(d*4.697)+.191*(d-3.95));
    const tuft=1.-Math.exp(-groove*groove*13.7)*.779;
    const shift=.21+.61*tuft-.314*level;
    const survivor=rand()+.27*level;
    if(survivor<.11+.14*(1.-tuft))continue;
    const weathered=rand()<.374-.14*tuft;
    site(ax,d,0,.078+.212*shift+.17*rand());
    const dir=1.37+1.188*level+.626*ax;
    const angle=dir+(.42-rand())*1.95;
    const v=rand();
    y+=.028+rand()*.008;
    if(weathered){
      clipping(angle+(v<.47?3.141:0),.061+.172*rand(),.002+.006*rand(),
        .007+.016*rand(),8,.001+.018*rand(),.433);
    }else if(v<.186){
      const n=3+Math.floor(2.14*rand());
      for(let j=0;j<n;j++){
        const size=.027+.062*rand();
        clipping(angle+j*2.32,size,size*(.159+.11*rand()),.023+.041*shift*rand(),6,.004+.025*rand(),.33);
      }
    }else{
      const n=3+Math.floor(rand()*4);
      const height=.018+(.095+.069*rand())*shift*shift;
      for(let j=0;j<n;j++){
        const q=angle+rand()*(v>.761?5.27:1.76);
        const l=.029+(.054+.091*tuft)*rand();
        const m=height*(.52+.637*rand());
        clipping(q,l,.003+rand()*.006,m*.734,5,m*.46,.321*rand());
      }
    }
  }
  const g=new T.BufferGeometry();
  for(const [name,array,size] of [['position',p,3],['bed',habitat,4],['origin',base,3],['blade',blade,4]])g.setAttribute(name,new T.Float32BufferAttribute(array,size));
  g.setIndex(indices);g.computeVertexNormals();return g;
}
const vertex=/*glsl*/`
attribute vec4 blade,bed;
attribute vec3 origin;
uniform vec2 marginPosition;
uniform vec4 air,uWakeUV,uDog;
uniform sampler2D uWake;
uniform float uMoving;
// Subpixel leaves often cover a single MSAA sample. Sample their
// attributes inside the covered triangle, not beyond a thin edge.
centroid varying vec3 point,n;
centroid varying vec4 surface;
centroid varying vec3 colour;
centroid varying float baseLight;
${gustBand}
void main(){
  float xShift=bed.x<-.5?marginPosition.x+6.419:bed.x>.5?marginPosition.y-4.541:0.;
  vec3 p=position;
  p.x+=xShift;
  vec3 root=origin+vec3(xShift,0.,0.);
  float h=max(p.y-root.y,0.),a=bed.y*6.283;
  float time=air.x+.136*bed.y-.104*h;
  float wind=gustBand(root.xz,time-.14);
  float gust=(air.y*.94+.514*air.z)*bed.z;
  float bow=(.075+.039*sin(root.x*2.+time*3.09+a)+.22*wind)*gust;
  float flutter=sin(a+14.*time+2.*h)*.034*gust*blade.y;
  float shortStem=step(4.5,blade.z);
  float bend=h*(bow+flutter);
  p.x+=bend*h;
  p.y-=(bend*bend*.42+.021*h*air.w);
  p.z+=h*(flutter+.07*wind+.019*cos(2.41*time+a));
  float track=0.;
  if(root.z> -6.14){
    vec2 offset=root.xz-uDog.xy;
    float crush=(1.-smoothstep(.055,.166,length(offset)))*uDog.z*.17;
    vec3 trail=vec3(0.);
    if(uMoving>.5)trail=texture2D(uWake,(root.xz+uWakeUV.xy)*uWakeUV.zw).xyz;
    track=clamp(crush+(.75+.417*shortStem)*trail.z,0.,1.);
    p.xz+=h*(.521*trail.xy+crush*vec2(1.31,1.23)*offset);
    p.y-=track*h*(.41+.26*bed.y+.237*shortStem);
  }
  float salt=blade.w;
  vec3 leaf=mix(vec3(.074,.133,.026),vec3(.186,.208,.069),salt);
  if(blade.z==1.)leaf*=vec3(.84,1.05,1.07);
  if(blade.z>2.5)leaf=mix(vec3(.12,.15,.028),vec3(.32,.155,.037),salt);
  if(blade.z>3.5)leaf=mix(vec3(.222,.039,.012),vec3(.391,.171,.074),bed.y);
  if(blade.z>4.5)leaf=mix(vec3(.076,.098,.021),vec3(.215,.319,.084),salt);
  if(blade.z>7.5)leaf=mix(vec3(.207,.116,.047),vec3(.539,.341,.116),salt);
  colour=leaf;
  surface=vec4(blade.xyz,bed.y);
  baseLight=(.217+.786*smoothstep(.008,mix(.619,.157,shortStem),h))*(1.-.48*track)*bed.w;
  n=normalize(normal+vec3(.0,-.67*bend*normal.x,.013));
  point=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const fragment=/*glsl*/`
centroid varying vec3 point,n,colour;
centroid varying vec4 surface;
centroid varying float baseLight;
uniform vec4 weather;
uniform vec3 uWorldSun;
${cloudFieldGLSL}
${canopyGLSL}
${coatOcclusion}
void main(){
  vec3 view=normalize(cameraPosition-point);
  vec3 normalSafe=n*inversesqrt(max(dot(n,n),.00001));
  vec3 N=faceforward(normalSafe,-view,normalSafe);
  float nl=dot(N,uWorldSun);
  float direct=shadeByDog(point)*cloudDirect(point)*(1.-canopyShade(point,1.61))*weather.x;
  float u=min(1.,abs(surface.x)),v=clamp(surface.y,0.,1.);
  float dry=smoothstep(.71,.97,surface.w);
  vec2 footprint=fwidth(vec2(u,v*12.-u*(2.6-v)+.291*sin(8.26*v+u)));
  float thickness=.53+.34*u;
  vec3 albedo=colour;
  if(surface.z<2.||(surface.z>4.5&&surface.z<7.5)){
    float stem=(1.-smoothstep(.021,.093+footprint.x,u));
    float ribs=v*12.-u*(2.6-v)+.291*sin(8.26*v+u);
    float vein=(1.-smoothstep(.0,.14,abs(fract(ribs)-.5)))*(1.-smoothstep(.11,.561,footprint.y));
    albedo+=vec3(.052,.047,.013)*(stem+vein*.59);
    thickness-=.219*stem;
    albedo*=1.-.22*stem+.17*u;
    albedo=mix(albedo,vec3(.407,.242,.044),dry*smoothstep(.41,1.,v));
  }
  if(surface.z>7.5)albedo*=mix(.841,1.146,u);
  float trans=thickness*(.21+max(-nl,0.))*(.771+.79*pow(max(dot(-view,uWorldSun),0.),3.));
  float reflection=pow(max(0.,dot(N,normalize(uWorldSun+view))),27.);
  vec3 key=mix(vec3(1.42,1.07,.679),vec3(1.67,.531,.192),weather.y);
  vec3 sky=mix(vec3(.174,.178,.145),vec3(.277,.359,.445),.51+.49*N.y);
  float tucked=1.-smoothstep(.18,.95,baseLight+.16*v);
  sky*=1.-.61*tucked*weather.x;
  vec3 c=albedo*(sky+weather.w*vec3(.319,.472,.641))*(1.-.22*weather.z);
  c+=key*direct*(albedo*(trans+1.07*max(nl,0.))+.132*reflection*(.74+weather.z));
  c*=clamp(baseLight,0.,1.13)*pawShelter(point);
  if(surface.z>4.5)c*=vec3(1.18,1.23,1.104);
  gl_FragColor=vec4(clamp(c,vec3(0.),vec3(4.)),1.);
  #include <colorspace_fragment>
}`;

export function plantMargins(scene,camera,reeds,hedge){
  const {uDog,uWake,uWakeUV,uMoving}=reeds.rainAnchors.uniforms;
  const weather=new T.Vector4(),air=new T.Vector4(),margin=new T.Vector2();
  const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,
    uniforms:{...reeds.rainAnchors.coat,...sunFrame(camera),uDog,uWake,uWakeUV,uMoving,marginPosition:{value:margin},
      air:{value:air},weather:{value:weather}}});
  const mesh=new T.Mesh(bank(),material);
  mesh.name='Dock and low bank';
  mesh.renderOrder=11;
  mesh.frustumCulled=false;
  scene.add(mesh);
  return (time,{wind,weather:w})=>{
    air.set(time,wind,w.gust,w.wet);
    weather.set(w.sun,w.gold,w.wet,w.flash);
    margin.set(hedge.x,hedge.z);
  };
}
