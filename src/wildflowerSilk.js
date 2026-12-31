import * as T from 'three';
import {random,TAU} from './math.js';

// Tufts are built in units of beak length. The seed is at the origin, the
// pappus opens about +Y. The same geometry sits on the clock and flies away.
function parachutes(count,tufts){
  const r=random(782401),points=[],normals=[],color=[],rig=[],indices=[];
  const V=(x,y,z)=>new T.Vector3(x,y,z),tone=new T.Color();
  const quad=(a,b,c,d)=>indices.push(a,b,d,b,c,d);
  let slot=0;
  function point(p,n,c,k,width=0,t=0,kind=0){
    points.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);
    tone.setHex(c);
    color.push(tone.r*k,tone.g*k,tone.b*k);
    rig.push(slot,width,t,kind);
    return points.length/3-1;
  }
  function fibre(spine,kind){
    const tangent=V();
    for(let j=0;j<spine.length;j++){
      const [p,w,c,k]=spine[j];
      tangent.subVectors(spine[Math.min(j+1,spine.length-1)][0],spine[Math.max(0,j-1)][0]).normalize();
      const t=j/(spine.length-1);
      const v=point(p,tangent,c,k,-w,t,kind);
      point(p,tangent,c,k,w,t,kind);
      if(j)quad(v-2,v-1,v+1,v);
    }
  }
  // The back and sides of the clock share one rigid transform. A second
  // level of detail keeps the silhouette airy even in a close-up.
  const fuzz=random(541032);
  slot=count;
  for(const {axis,h} of tufts.sort((a,b)=>a.axis.z-b.axis.z)){
    const a=V().crossVectors(axis,Math.abs(axis.y)>.88?V(0,0,1):V(0,1,0)).normalize();
    const b=V().crossVectors(axis,a);
    const C=t=>axis.clone().multiplyScalar(t);
    const base=C(h);
    fibre([[C(.36),.011,0xb5966a,.81],[C(.7),.0087,0xd1b37e,1.03],[base,.0071,0xffe8c6,1.21]],3);
    const n=10+Math.floor(fuzz()*6),spin=TAU*fuzz();
    for(let j=0;j<n;j++){
      const angle=spin+TAU*(j+.347*fuzz())/n;
      const side=a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b,Math.sin(angle));
      const length=.176+.136*fuzz(),lift=.073+.113*fuzz();
      const mid=C(h+.704*lift).addScaledVector(side,length*.39);
      const end=C(h+lift).addScaledVector(side,length).addScaledVector(b,(fuzz()-.5)*.049);
      const w=.0054+.0036*fuzz(),k=.72+.58*fuzz();
      fibre([[base,w,0xecd6b4,k],[mid,w*.72,0xffefd9,1.17*k],[end,w*.142,0xfffbf2,k]],3);
    }
  }
  for(slot=0;slot<count;slot++){
    // A grooved, brown achene and the long, pale beak above it.
    let offset=points.length/3;
    for(const [y,width,c,k] of [[0,.003,0x53371d,.84],[.074,.033,0x88562b,1],
      [.192,.038,0xc7914b,1.1],[.252,.008,0x93602c,1.02]]){
      for(let j=0;j<7;j++){
        const a=j*TAU/7;
        const n=V(Math.cos(a),.15,Math.sin(a));
        point(V(n.x*width,y,n.z*width),n,c,k*(j%2?.69:1));
        if(y>0){
          const i=offset+j,b=offset+(j+1)%7;
          quad(i-7,b-7,b,i);
        }
      }
      offset+=7;
    }
    fibre([[V(0,.2,0),.011,0x926439,.91],[V(.009,.48,.002),.009,0xdebc84,1.19],
      [V(.005,.787,.001),.0081,0xe0c496,1.34],[V(0,1,0),.01,0xfff0d1,1.59]],1);
    const n=25+Math.floor(5*r()),phi=TAU*r();
    for(let j=0;j<n;j++){
      const a=phi+(j+.26*r())*TAU/n;
      const dx=Math.cos(a),dz=Math.sin(a);
      const length=.299+.166*r(),height=.059+.153*r(),curl=.104*(r()-.5);
      const P=u=>{
        const d=length*u;
        const lateral=curl*u*u;
        return V(dx*d-dz*lateral,1+height*u+.046*Math.sin(3.67*u),dz*d+dx*lateral);
      };
      const k=.73+.67*r(),w=.0047+.0043*r();
      fibre([[P(0),w,0xe8d4ad,.98*k],[P(.28),w*.87,0xffefd1,1.12*k],
        [P(.68),w*.68,0xfff8e6,1.27*k],[P(1),w*.18,0xfffdfa,k]],2);
      if(j%4===0){
        const b=P(.76);b.x-=dz*.047;b.z+=dx*.047;b.y+=.056;
        fibre([[P(.59),w*.54,0xfff7ec,k],[b,w*.08,0xffffff,k]],2);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [name,a,n] of [['position',points,3],['normal',normals,3],['color',color,3],['silk',rig,4]])
    geometry.setAttribute(name,new T.Float32BufferAttribute(a,n));
  geometry.setIndex(indices);
  return geometry;
}

const vertexShader=/* glsl */`
  uniform vec4 centres[SEEDS],turns[SEEDS],canopies[SEEDS];
  uniform vec4 climate,skyLight;
  uniform vec3 keyDirection;
  uniform float pixels;
  attribute vec4 silk;
  centroid varying vec4 dye;
  centroid varying float edge;
  vec3 turn(vec4 q,vec3 v){
    return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
  }
  void main(){
    int i=int(silk.x);
    vec4 q=turns[i],centre=centres[i],wing=canopies[i];
    vec3 p=position;
    if(silk.w>2.5){
      float wet=climate.z*(.46+.54*climate.w)*smoothstep(.39,1.,length(p));
      p-=wet*(.124*p+vec3(0.,.103,0.));
    }else if(silk.w>1.5){
      p.y+=(1.-wing.x)*.52*length(position.xz)+wing.y*position.x*silk.z;
      p.xz*=wing.x;
    }
    vec3 wp=centre.xyz+turn(q,p)*centre.w;
    vec4 cp=viewMatrix*vec4(wp,1.);
    float d=max(.12,-cp.z);
    vec3 axis=turn(q,normal);
    float gold=skyLight.x;
    vec3 key=keyDirection;
    vec3 sun=mix(vec3(1.12,.977,.793),vec3(1.63,.938,.394),gold);
    float l=abs(dot(axis,key));
    vec3 rgb=color*(vec3(.31,.344,.382)+sun*climate.x*(.41+.54*l));
    float alpha=wing.z*smoothstep(.32,.64,d);
    edge=0.;
    if(silk.w>.5){
      // Screen-facing fibre cross sections with conserved coverage. Very
      // thin tips should glint instead of popping between adjacent pixels.
      vec3 dir=mat3(viewMatrix)*axis;
      vec2 slope=dir.xy+dir.z*cp.xy/d;
      vec2 side=vec2(-slope.y,slope.x)*inversesqrt(max(1.e-8,dot(slope,slope)));
      float meter=2.*d/(pixels*projectionMatrix[1][1]);
      float radius=abs(silk.y)*centre.w/meter;
      float haze=min(1.67,.153*max(0.,1./d-.37)*projectionMatrix[1][1]);
      float support=sqrt(.498+radius*radius+haze*haze);
      edge=sign(silk.y);
      cp.xy+=side*edge*meter*support;
      alpha*=min(1.,radius*1.57/support);
      float glint=1.-smoothstep(.02,.361,abs(dot(axis,normalize(key+normalize(cameraPosition-wp)))));
      rgb+=sun*(.21+glint*.59+.22*skyLight.y)*climate.x*wing.w;
    }
    dye=vec4(rgb*(1.-.16*climate.z)+vec3(.14,.165,.21)*skyLight.z,alpha);
    gl_Position=projectionMatrix*cp;
  }`;
const fragmentShader=/* glsl */`
  centroid varying vec4 dye;
  centroid varying float edge;
  void main(){
    float alpha=dye.a*(1.-smoothstep(.33,1.,abs(edge)));
    if(alpha<.033)discard;
    gl_FragColor=vec4(dye.rgb,alpha);
    #include <colorspace_fragment>
  }`;

export function createSilk(scene,count,tufts,{climate,skyLight,keyDirection}){
  const centres=new Float32Array((count+1)*4),turns=new Float32Array(centres.length);
  const canopies=new Float32Array(centres.length),pixels={value:1080};
  // Write depth only where a fibre has coverage so the optical pass sees
  // individual hairs in focus instead of borrowing the grass behind them.
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,side:T.DoubleSide,vertexColors:true,
    transparent:true,depthWrite:true,forceSinglePass:true,
    defines:{SEEDS:count+1},
    uniforms:{climate,skyLight,keyDirection,pixels,centres:{value:centres},turns:{value:turns},canopies:{value:canopies}}
  });
  const mesh=new T.Mesh(parachutes(count,tufts),material);
  mesh.name='Dandelion parachutes';
  mesh.frustumCulled=false;
  mesh.renderOrder=24;
  mesh.onBeforeRender=renderer=>{
    pixels.value=renderer.getRenderTarget()?.height||renderer.domElement.height;
  };
  scene.add(mesh);
  return {centres,turns,canopies};
}
