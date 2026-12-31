import * as T from 'three';

// A shared coordinate on the y=0 plane perpendicular to the vertical.
// Project along sunlight, never along the viewing ray. Both the ground
// and a parcel of air above it receive the same column of transmitted sun.
export function cloudUniforms(){
  return {uCloudPrint:{value:null},uBeamSlope:{value:new T.Vector2(-.986486,-.418919)},uCloudReady:{value:0}};
}
export const cloudFieldGLSL=/*glsl*/`
uniform sampler2D uCloudPrint;
uniform vec2 uBeamSlope;
uniform float uCloudReady;
vec2 cloudFoot(vec3 p){
  return (p.xz-uBeamSlope*p.y)*vec2(1./420.,-1./272.)+vec2(.5,.0588235294);
}
// Fraction of a small bright opening surrounded by darker cloud. The
// same expression is used for the aerial path and the receiving terrain.
float lightGap(vec2 uv,float transmission){
  vec3 wide=textureLod(uCloudPrint,uv,4.97).rgb;
  float hole=smoothstep(.146,.816,transmission);
  float exposed=max(0.,transmission-.932*wide.r);
  float fringe=1.-smoothstep(.571,.986,wide.b);
  float full=1.-smoothstep(.719,.994,wide.r);
  // A roof value of 1 means that no real cloud was encountered.
  // A mottled patch of overhead shade alone cannot make a shaft.
  float rim=smoothstep(.001,.117,1.-wide.g);
  return hole*smoothstep(.096,.526,exposed)*(.217*full+.916*fringe)*rim;
}
float cloudDirect(vec3 p){
  vec2 stamp=cloudFoot(p);
  return mix(.61,textureLod(uCloudPrint,clamp(stamp,.002,.998),0.).r,uCloudReady);
}
`;

import {stormVolume} from './skyStorm.js';
import {atmosphere} from './skyWeather.js';
import {cloudPosition,cloudParcel} from './skyConvection.js';

// Abscissa is in the same compressed perspective domain as the thermal
// volume used by the sky. This is a small-scale valley: the cloud bank
// occupies the 86..150 m layer beyond the observer. Positive Z in the
// thermal grid points *away* from the camera. Air and soil share the
// resulting directional optical depth, independent of camera motion.
const trace=/*glsl*/`
varying vec2 v;
uniform highp sampler3D massMap,volume;
uniform sampler2D bankNoise;
uniform vec2 slope;
uniform float seconds,clockWind,storm,opening,late;
uniform int taps;
vec2 turbulence(vec2 p){
  vec2 f=fract(p);
  return textureLod(bankNoise,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.).rg-.5;
}
${cloudPosition}
${cloudParcel}
${atmosphere}
${stormVolume}
// Trace the approaching shelf in the same 46–115 metre slab used by
// the weather pass. At the scale of a shadow on the ground we keep the
// broad curl and the first distortion octave. The finer spray scatters
// light but would alias in the footprint.
float shelfDensity(vec2 xz,float h){
  float z=(-xz.y-77.)/96.;
  if(z<-.324||z>.397)return 0.;
  vec2 ang=vec2(xz.x,h-1.12)/(-xz.y);
  vec2 p=ang-vec2(.0116*clockWind,0.);
  vec2 a=turbulence(p*vec2(6.1,10.31)+clockWind*vec2(.014,.022));
  vec2 e=turbulence(p*vec2(21.,33.)+clockWind*vec2(-.056,.064)+.51*a);
  vec2 warp=a+.41*e;
  float cover=weatherFront(ang,.142*warp.g+.071*e.r);
  float front=cover+(.53-wxTrailing)*z+
     .084*sin(27.*z+9.2*p.x+.194*clockWind);
  float wet=condensation(h-1.12,a,e);
  if(front<.14||wet<=0.)return 0.;
  float closing=clamp(1.-storm-.23*wxAir.y,0.,1.);
  vec4 gradient=shelfGradient(ang,p,a,e,clockWind);
  vec3 q=shelfPoint(p,warp,gradient,closing,z,clockWind);
  return shadow(q)*wet*smoothstep(.14,.737,front)*smoothstep(.091,.251,cover);
}
float cloudDensity(vec3 p){
  return thermalWater(massMap,p,clockWind);
}
vec2 coord(vec2 foot,float h){
  vec2 pos=foot+slope*h;
  return vec2(pos.x,h-1.12)/max(44.,-pos.y);
}
void main(){
  vec2 foot=vec2((v.x-.5)*420.,16.-272.*v.y);
  float begin=3.2,end=41.;
  // Clip the solar segment against the actual limits of the cloud slab.
  if(abs(slope.y)>.00001){
    float h1=(-150.7-foot.y)/slope.y;
    float h2=(-85.3-foot.y)/slope.y;
    begin=max(begin,min(h1,h2));
    end=min(end,max(h1,h2));
  }else if(abs(foot.y+118.)>32.7)end=0.;
  float tau=0.,bottom=45.;
  if(end>begin){
    int count=clamp(int(ceil((end-begin)*float(taps)/36.)),6,taps);
    float stepSize=(end-begin)/float(count);
    float extinction=.51*stepSize*sqrt(1.+dot(slope,slope));
    vec2 aim=coord(foot,mix(begin,end,.325));
    vec2 warp=bankCoords(aim,seconds)-aim/vec2(1.84,1.64);
    vec2 aim2=coord(foot,mix(begin,end,.753));
    vec2 warp2=bankCoords(aim2,seconds)-aim2/vec2(1.84,1.64);
    for(int i=0;i<40;i++){
      if(i>=count||tau>5.9)break;
      float u=(float(i)+.47)/float(count);
      float h=mix(begin,end,u);
      float depth=-(foot.y+slope.y*h);
      float z=(depth-118.)/232.;
      vec2 local=coord(foot,h)/vec2(1.84,1.64)+mix(warp,warp2,smoothstep(.24,.862,u));
      local.x=mod(local.x+1.157,2.314)-1.157;
      local.y*=1.+z;
      float rho=cloudDensity(parcelCoords(vec3(local,z),seconds,clockWind,storm));
      if(rho>.014){
        bottom=min(bottom,h);
      }
      tau+=rho*extinction;
    }
  }
  float activity=smoothstep(.11,.36,storm);
  if(activity>.001 && tau<5.9){
    float exitZ=foot.y+slope.y*35.;
    if(min(foot.y,exitZ)<-45.8&&max(foot.y,exitZ)>-115.2){
      int count=taps>26?11:7;
      float ds=29./float(count);
      // The rear of a passing front thins as its water rains out.
      // Retract the attenuation with the last illuminated curtain.
      float k=ds*activity*mix(.136,.057,smoothstep(.21,.91,opening))*sqrt(1.+dot(slope,slope));
      for(int i=0;i<11;i++){
        if(i>=count||tau>5.9)break;
        float h=6.+(float(i)+.5)*ds;
        float f=shelfDensity(foot+slope*h,h)*k;
        bottom=mix(bottom,min(h,bottom),smoothstep(.009,.218,f));
        tau+=f;
      }
    }
  }
  float direct=exp(-tau);
  // Overhead cloud sits above the player's field of view. March the
  // thin turbulent layer in sunlight coordinates as well. There are
  // no openings anchored to the windmill or to the optical axis.
  float loft=29.4-4.8*storm;
  float along=sqrt(1.+dot(slope,slope));
  vec2 flow=vec2(1.681,.28)*clockWind;
  vec2 lift=foot+slope*loft-flow;
  // Large correlated lobes with finer wind shear. The red channel
  // contains cellular distance; the other three vary at a metre scale
  // and must not be interpreted as extinction at the same frequency.
  vec2 shear=turbulence(lift*vec2(.029,.033)+vec2(.007,-.008)*seconds);
  vec2 cir=turbulence(lift*vec2(.115,.088)+shear*.79-.009*seconds);
  float canopy=0.;
  float moisture=.139*storm+.021*opening;
  vec3 field=vec3(lift.x*.00331,.323+.00157*seconds,lift.y*.00405);
  field.xz+=.057*shear+.016*cir;
  float tail=textureLod(volume,field*2.67+vec3(.013,.001,-.012)*seconds,0.).r;
  for(int i=0;i<4;i++){
    float h=(float(i)-1.5)*1.67;
    vec3 path=field+vec3((slope.x-.236)*.00331,.00813,slope.y*.00405)*h;
    vec4 a=textureLod(volume,path,0.);
    float fraction=a.r*.76+.24*tail+.031*(a.a-.5)+.203*shear.x+.119*cir.y;
    canopy+=smoothstep(.733,.955,fraction+moisture);
  }
  // The upper deck softens the light reaching every surface, including
  // the first metre. The moving bank below still controls the dark lobes.
  float altitude=1.-.89*smoothstep(1.98,5.83,along);
  float moving=exp(-canopy*altitude*(.492+.61*storm+.354*opening));
  float beam=direct*moving;
  float footMist=smoothstep(.04,.61,1.-direct)*smoothstep(3.,20.,bottom);
  gl_FragColor=vec4(beam,clamp(bottom/45.,0.,1.),direct,footMist);
}
`;

export function createCloudPrint(renderer,sky,shared){
  const lens=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const {volume,shape}=sky.masses;
  const map=new T.WebGLRenderTarget(512,336,{depthBuffer:false,
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true});
  map.texture.name='Direct sunlight through the cloud bank';
  const {wxAir,wxFront,wxLight,wxThunder,wxTrailing}=sky.mesh.material.uniforms;
  const u={wxAir,wxFront,wxLight,wxThunder,wxTrailing,massMap:{value:shape},volume:{value:volume},bankNoise:sky.mesh.material.uniforms.noiseMap,
    seconds:{value:0},clockWind:{value:0},storm:{value:0},opening:{value:0},late:{value:0},
    slope:shared.uBeamSlope,taps:{value:20}};
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:trace
  }));
  mesh.frustumCulled=false;
  renderer.compile(mesh,lens);
  shared.uCloudPrint.value=map.texture;
  let last=-10,key=-1,axisX=0,axisZ=0,cover=-1;
  function project(t,w,quality){
    const low=quality===1,ultra=quality===3;
    const x=w.sunX/w.sunY,z=w.sunZ/w.sunY;
    // Clouds are much slower than the optic. Reuse a map only while the
    // displacement is less than a fraction of a texel. A moving sun or a
    // change of weather always invalidates the map.
    if(key===quality&&t>=last&&t-last<(low?.106:ultra?.046:.063)&&
       Math.abs(x-axisX)+Math.abs(z-axisZ)<.001&&Math.abs(w.overcast-cover)<.011)return;
    axisX=x;axisZ=z;cover=w.overcast;last=t;key=quality;
    const width=low?288:ultra?768:quality===2?608:512;
    if(map.width!==width)map.setSize(width,Math.round(width*272/420));
    u.slope.value.set(x,z);
    u.taps.value=low?12:ultra?36:quality===2?27:20;
    u.seconds.value=t;
    u.clockWind.value=w.cloudTime??t;
    u.opening.value=w.sunbreak;
    u.storm.value=w.overcast;
    u.late.value=w.gold;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(map);
    renderer.render(mesh,lens);
    renderer.setRenderTarget(previous);
    shared.uCloudReady.value=1;
  }
  return {project,map,shared};
}
