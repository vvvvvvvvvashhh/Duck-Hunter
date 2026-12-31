import * as THREE from 'three';
import {bladeMotion} from './groveLight.js';

// A small selection of exposed blades gets a bead at its lower edge. Use
// the leaf attributes directly so the contact stays put through a gust.
const vertex=bladeMotion+/* glsl */ `
  attribute vec4 dropRoot,dropAxis,dropSide,dropTone,dropCycle;
  uniform float uPixels,uSampleAge;
  uniform vec4 uHistory[33],uBeam;
  uniform vec3 uRay,uReflection;
  uniform vec4 uShed[3];
  uniform vec3 uShedPower;
  varying vec4 vLight;
  varying vec3 vSize;
  varying vec2 vAxis;

  BranchState released(float elapsed) {
    if(elapsed<=0.)return present();
    float clock=uClock-elapsed;
    if(elapsed<uSampleAge) {
      float a=elapsed/uSampleAge;
      return BranchState(mix(uBend,uHistory[0],a),mix(uFlow,uHistory[1],a),
                         mix(uWater,uHistory[2],a),clock);
    }
    float slot=min(9.999,10.*(elapsed-uSampleAge));
    int i=3*int(slot);
    float a=fract(slot);
    return BranchState(mix(uHistory[i],uHistory[i+3],a),
                       mix(uHistory[i+1],uHistory[i+4],a),
                       mix(uHistory[i+2],uHistory[i+5],a),clock);
  }

  void main() {
    float age=mod(uClock+dropCycle.y,dropCycle.x)-dropCycle.x+.946;
    float shed=0.,regrow=1.;
    vec3 toss=vec3(0.);
    if(dot(uShedPower,uShedPower)>0.) {
      // A startled bird or an impact can shake a bead loose before its
      // normal release time. Re-use the same particle through the splash.
      vec3 world=(modelMatrix*vec4(dropRoot.xyz,1.)).xyz;
      for(int i=0;i<3;++i) {
        float elapsed=uClock-uShed[i].w-.039*dropCycle.w;
        if(elapsed<0.||elapsed>=1.21)continue;
        vec3 delta=world-uShed[i].xyz;
        float strength=(1.-dot(delta,delta)*4.93827)*uShedPower[i];
        if(strength<.066+.185*dropCycle.z || strength<shed)continue;
        if(elapsed>.85){
          regrow=smoothstep(.85,1.21,elapsed);
          continue;
        }
        shed=strength;
        age=elapsed;
        toss=vec3(delta.x*3.76+.57*(dropCycle.w-.5),
                  delta.y*2.6+.384+.72*dropCycle.w,
                  delta.z*2.47-.34)*sqrt(strength);
      }
    }
    float flight=max(0.,age);
    float growth=smoothstep(-1.38,-.014,age);
    BranchState state=released(flight);
    float chance=smoothstep(dropCycle.z-.076,dropCycle.z+.076,state.water.w);
    float amount=state.water.x*max(chance,shed)*growth*regrow;
    if(amount<.013) {
      gl_PointSize=1.;
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vec3 rest,air,D,B,N;
    vec3 p=bladePose(state,dropRoot,dropAxis,dropSide,dropTone,vec2(0.),rest,air,D,B,N);
    // Minimize height on the swept leaf's elliptical rim. Water on a
    // blade tilted up runs back toward the stem instead of climbing it.
    float lengthD=length(dropAxis.xyz),lengthB=length(dropSide.xyz);
    float fold=(.16+.32*dropTone.y)*uDetail;
    float rise=.5*lengthD*D.y;
    float slope=lengthB*max(.0,abs(B.y)+fold*N.y);
    float low=clamp(.5-.50*rise*inversesqrt(rise*rise+slope*slope+.000002),.074,.965);
    float arch=4.*low*(1.-low);
    float shape=.56+.22*uBush+.24*(dropTone.y-.5);
    float rim=arch*(shape+2.*(.95-shape)*low)*(1.-(.22-.19*uBush)*(1.-arch));
    float side=-B.y*inversesqrt(B.y*B.y+.017);
    float x=growth*(.869*side*sqrt(rim)-(dropTone.y-.5)*.21*arch);
    float y=mix(.49,low,growth);
    float bow=bowHeight(y,lengthD,dropSide.w,dropTone,state.water.x);
    p+=D*(lengthD*y)+B*(lengthB*x)+N*(bow+(1.-growth)*.0019-abs(x)*fold*lengthB);
    p.y-=.0042*growth*growth;

    // A drop leaves at the historical position of its own tip. Drag
    // accelerates it downwind. Gravity and the shutter set streak length.
    float push=state.sway.y*(.39+.31*dropCycle.w);
    float vx=.08*state.sway.y+.176*air.y+.172*(low-.5)*D.x+.071*x*B.x+toss.x;
    float vz=(.11+.19*dropCycle.w)*air.x+toss.z;
    p+=flight*vec3(vx+push*flight,toss.y-.062-4.905*flight,vz);
    float end=shed>0.?.85:.943;
    float fade=smoothstep(.03,.27,p.y)*(1.-smoothstep(end-.239,end,flight));
    vec4 view=modelViewMatrix*vec4(p,1.);
    float ppm=uPixels/max(.03,-view.z);
    float width=clamp(.61+ppm*(.0061+.0071*dropCycle.w)*(.64+.36*growth),.95,7.5);
    float speed=9.81*flight-toss.y;
    float trail=min(13.,ppm*abs(speed)/144.);
    float extent=width+trail+1.28;
    vSize=vec3(extent,width,width+trail);
    vAxis=normalize(vec2(vx+2.*push*flight,.123+speed));
    vec3 V=normalize(cameraPosition-(modelMatrix*vec4(p,1.)).xyz);
    vec3 worldNormal=normalize((normalMatrix*N)*mat3(viewMatrix));
    float spark=max(0.,dot(normalize(uRay+V),worldNormal));
    float shine=.49+.51*dropTone.w;
    vec3 tint=.65*uReflection+uBeam.rgb*(.63+1.26*pow(spark,9.));
    vLight=vec4(tint*shine,amount*fade*shine);
    gl_Position=projectionMatrix*view;
    gl_PointSize=extent;
  }
`;

const fragment=/* glsl */ `
  varying vec4 vLight;
  varying vec3 vSize;
  varying vec2 vAxis;
  void main() {
    vec2 p=(gl_PointCoord-.5)*vSize.x;
    vec2 q=vec2(dot(p,vec2(vAxis.y,-vAxis.x)),dot(p,vAxis))*2./vSize.yz;
    float r=dot(q,q);
    if(r>1.44)discard;
    float film=1.-smoothstep(.42,1.44,r);
    vec2 h=q+vec2(.21,.24);
    float glint=max(0.,1.-1.81*dot(h,h));
    float caustic=smoothstep(.29,.79,q.y)*film;
    vec3 rgb=vLight.rgb*(.146+glint*1.51+.51*caustic);
    gl_FragColor=vec4(rgb,film*vLight.a*(.53+.32*glint));
    #include <colorspace_fragment>
  }
`;

function placeDrops(source,available,bush) {
  const count=Math.min(available,bush?246:414);
  const data=new Float32Array(20*count);
  let k=0,seed=bush?174861:86427;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  // Stratify across the depth bins, favouring low tips and the windward
  // sprays. Fix the sample set at startup so it never flickers in motion.
  for(let j=0;j<count;++j) {
    let best=0,index=0;
    for(let i=0;i<5;++i){
      const f=(j+(i+rnd())*.2)/count;
      const sample=f*(.51+.49*f)*available;
      const start=Math.floor(sample)*16;
      const score=1.5+source[start+15]-.94*source[start+5]/.09
        +.32*source[start+2]+.19*source[start+7]+.53*rnd();
      if(score>best){index=start;best=score}
    }
    for(let i=0;i<16;++i)data[k++]=source[index+i];
    const period=2.73+4.74*rnd();
    data[k++]=period;
    data[k++]=period*rnd();
    data[k++]=rnd();
    data[k++]=rnd();
  }
  const buffer=new THREE.InterleavedBuffer(data,20);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(buffer,3,0));
  ['dropRoot','dropAxis','dropSide','dropTone','dropCycle'].forEach((key,i)=>{
    geometry.setAttribute(key,new THREE.InterleavedBufferAttribute(buffer,4,i*4));
  });
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius+=2.5;
  return geometry;
}

export function leafDrips(source,available,bush,common){
  const uniforms={...common,uPixels:{value:1}};
  const geometry=placeDrops(source,available,bush);
  const material=new THREE.ShaderMaterial({
    name:'Grove • water on the leaf tips',
    uniforms,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false
  });
  const points=new THREE.Points(geometry,material);
  points.name='Leaf runoff';
  points.visible=false;
  points.renderOrder=2;
  points.onBeforeRender=(renderer,scene,camera)=>{
    const height=renderer.getRenderTarget()?.height||renderer.domElement.height;
    uniforms.uPixels.value=height*camera.projectionMatrix.elements[5]*.5;
  };
  return points;
}
