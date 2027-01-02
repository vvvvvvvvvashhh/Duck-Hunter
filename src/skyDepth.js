import {cinema} from './edition.js';
import * as T from 'three';
import {cloudPosition,cloudParcel} from './skyConvection.js';
import {stormVolume} from './skyStorm.js';
import {atmosphere} from './skyWeather.js';

// March in angular coordinates so the optical pass can crop the field
// without dragging a cloud across it. Each sample is a world-space point,
// using the actual camera position and a different distance along the ray.
const common=/*glsl*/`
varying vec2 uvSky;
uniform highp sampler3D volume;
uniform sampler2D noiseMap;
uniform vec3 observer,solar;
uniform float time;
uniform int taps;
uniform bool distant;
${atmosphere}
vec2 turbulence(vec2 p){
  vec2 f=fract(p);
  return textureLod(noiseMap,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.).rg-.5;
}
float phaseOffset(){
  vec2 hash=textureLod(noiseMap,gl_FragCoord.xy/256.,0.).rg;
  return .5+.173*(hash.x-hash.y);
}
`;

const fairDepth=/*glsl*/`
${common}
uniform highp sampler3D shape;
uniform sampler2D columns;
${cloudPosition}
${cloudParcel}

float density(vec3 p,out vec3 q){
  vec3 wind=vapourDrift(wxFront.y);
  q=parcelWarp(p,wind)+.0032*(textureLod(volume,(p+wind)*5.97,0.).gba-.5);
  float d=parcelEnvelope(shape,p,q,wind);
  if(d<.132)return 0.;
  vec3 skin=p+wind;
  d+=.294*(textureLod(volume,skin*12.39,0.).r-.737);
  d+=.181*(textureLod(volume,skin*29.7,0.).r-.734);
  d+=.092*(textureLod(volume,skin*64.21,0.).r-.742);
  return liquidWater(d,p.y);
}
float occlude(vec3 p){
  vec3 q=parcelWarp(p,vapourDrift(wxFront.y));
  float d=parcelMass(shape,q);
  d+=.655*(textureLod(volume,(q+vapourDrift(wxFront.y))*2.08,0.).r-.758);
  return smoothstep(.28,.49,d);
}
float diffuse(vec3 p){return smoothstep(.209,.526,parcelMass(shape,p));}
vec4 integrate(vec2 slope){
  if(!distant&&(slope.y<.002||slope.y>.383))return vec4(0.);
  vec2 lateral=observer.xy+slope*observer.z;
  vec2 local=distant?vec2(.63*tan((slope.x-.5)*2.18),slope.y*.205):bankCoords(slope+lateral/118.,time);
  local.x=mod(local.x+1.157,2.314)-1.157;
  vec2 limits=textureLod(columns,vec2(local.x/2.48+.5,local.y/.264),0.).rg;
  if(limits.y<=limits.x)return vec4(0.);
  // Skip only whole intervals of one global lattice. Crossing a cone
  // boundary never changes the phase of the samples inside a cloud.
  int first=int(floor(limits.x*float(taps)));
  int count=int(ceil(limits.y*float(taps)))-first;
  float stepLength=.304/float(taps);
  float offset=phaseOffset();
  vec2 parallax=lateral/vec2(1.84,1.64);
  vec3 light=distant?vec3(-.799,.133,.589):normalize(vec3(.8913*solar.x,solar.y,-.834*solar.z));
  vec3 upper=distant?vec3(-.639,.727,.254):normalize(mix(light,vec3(-.612,.692,.243),wxLight.z));
  vec4 integral=vec4(0.);
  float through=1.;
  for(int i=0;i<114;i++){
    if(i>=count)break;
    float z=-.152+(float(first+i)+offset)*stepLength;
    float depth=118.+232.*z;
    vec2 pos=local+parallax*(1./depth-1./118.);
    pos.y*=1.+z;
    vec3 p=parcelCoords(vec3(pos,z),time,wxFront.y,wxAir.x);
    vec3 q;
    float rho=density(p,q);
    if(rho<.003)continue;
    // Nearby folds cast hard shadows. The long solar path traverses
    // the more gradually varying core of neighbouring lobes.
    float sh=.58*occlude(p+upper*.003)+.99*occlude(p+upper*.011)
            +1.43*occlude(p+upper*.024)+2.01*diffuse(q+upper*.051)
            +2.84*diffuse(q+upper*.089);
    float vertical=occlude(p+vec3(-.003,.011,.007))+.91*diffuse(q+vec3(-.009,.031,.014));
    sh+=.39*vertical+.31*diffuse(q+vec3(-.035,.059,.013));
    float altitude=smoothstep(.033,.104,p.y);
    float daylight=(.51*exp(-.97*sh)+.49*exp(-.216*sh))*(.46+.54*altitude);
    float fill=.433*exp(-.89*vertical)+.215*exp(-.156*sh)+.248*altitude+.096*clamp(.5+4.*z,0.,1.);
    ${cinema?`
    // Integrate an extra short path between the deeply shadowed and
    // sunlit faces. Optical depth governs the colour of the returning light.
    float pocket=.64*occlude(p+upper*.005)+.48*occlude(p+upper*.016);
    float softOcclusion=exp(-.57*vertical-.146*sh);
    daylight=(.64*exp(-.832*sh-.29*pocket)+.39*exp(-.218*sh))*(.51+.49*altitude);
    fill=.391*softOcclusion+.216*exp(-.138*sh)+.226*altitude+.08*clamp(.5+4.*z,0.,1.);
    `:''}
    float rim=sh;
    if(wxLight.z>.004||distant){
      rim=.77*occlude(p+light*.007)+1.51*occlude(p+light*.02)
         +2.32*diffuse(q+light*.047)+2.76*diffuse(q+light*.086);
    }
    float lowSun=.66*exp(-1.13*rim)+.34*exp(-.308*rim);
    float weight=through*(1.-exp(-rho*stepLength*174.));
    // Moist air along the viewing ray fills gaps with skylight. Keep
    // cloud transmittance separate so a far surface cannot shine through
    // a solid near face just because that face is seen through mist.
    float aerial=distant?1.:(.98-.732*smoothstep(-.018,.132,z))*(.173+.827*smoothstep(.039,.093,p.y));
    integral+=weight*aerial*vec4(daylight,1.,fill,lowSun);
    through-=weight;
    if(through<.007)break;
  }
  return integral;
}
void main(){gl_FragColor=integrate(uvSky);}
`;

const stormDepth=/*glsl*/`
${common}
${cloudParcel}
${stormVolume}
uniform vec2 emitter;
vec4 integrateStorm(vec2 slope){
  if(slope.y<.024)return vec4(0.);
  float clock=wxFront.y;
  vec2 lateral=observer.xy+slope*observer.z;
  vec2 central=slope+lateral/77.;
  vec2 pos=central-vec2(.0116*clock,0.);
  vec2 air=turbulence(pos*vec2(6.1,10.31)+clock*vec2(.014,.022));
  vec2 eddy=turbulence(pos*vec2(21.,33.)+clock*vec2(-.056,.064)+.51*air);
  vec2 fray=turbulence(pos*vec2(82.,93.)+clock*vec2(-.138,.114)+.64*eddy);
  vec2 warp=air+.41*eddy+.119*fray;
  float cover=distant?1.:weatherFront(central,.142*warp.g+.071*eddy.r+.047*fray.x);
  float shade=wxLight.y*smoothstep(-.038,.563,central.x);
  cover=max(cover,.49*shade);
  if(cover<.091)return vec4(0.);
  float mantle=smoothstep(.091,.251,cover);
  float boundary=1.-smoothstep(.253,.754,cover);
  float offset=phaseOffset();
  vec3 sun=normalize(vec3(solar.x/2.24,solar.y,-solar.z*(77./96.)));
  vec4 energy=vec4(0.);
  float closing=clamp(1.-wxAir.x-.23*wxAir.y,0.,1.);
  vec4 gradient=shelfGradient(central,pos,air,eddy,clock);
  // Empty air below the local saturation height contributes nothing
  // along this portion of the ray. Cull before any 3-D field fetches.
  if(!distant&&condensation(slope.y*115.12+lateral.y,air,eddy)<=0.)return energy;
  for(int i=0;i<64;i++){
    if(i>=taps)break;
    float u=(float(i)+offset)/float(taps);
    float z=-.324+.721*u*(.55+.45*u);
    float depth=77.+96.*z;
    float dampness=distant?1.:condensation(slope.y*depth+lateral.y,air,eddy);
    if(dampness<=0.)continue;
    vec2 p=pos+lateral*(1./depth-1./77.);
    vec3 q=distant?vec3(uvSky.x+.041*z,slope.y*(1.+.59*z),z):shelfPoint(p,warp,gradient,closing,z,clock);
    vec2 fog=bank(q);
    if(fog.x<.005)continue;
    // New condensations emerge at depth, then fill the space in front
    // of the old bank. On clearing, the western edge evaporates first.
    float front=cover+(.53-wxTrailing)*z+.084*sin(27.*z+9.2*pos.x+.194*clock);
    if(boundary>.004){
      // Erode the advancing surface in three dimensions; a uniform mask
      // through every depth would leave a soft, flat cut across the shelf.
      float edge=textureLod(volume,q*vec3(4.7,2.31,1.27)+.43,0.).r;
      float fold=textureLod(volume,q*vec3(13.7,6.17,3.31)+.27,0.).r;
      front+=boundary*(.231*(edge-.766)+.127*(fold-.773));
    }
    float rho=fog.x*mantle*smoothstep(.171,.706,front);
    rho*=dampness;
    if(rho<.005)continue;
    float sh=.84*shadow(q+sun*.019)+1.55*shadow(q+sun*.067)+2.09*shadow(q+sun*.142);
    float direct=.57*exp(-1.04*sh)+.41*exp(-.323*sh);
    vec3 sky=vec3(-.091,-.23,.927);
    float rear=exp(-1.12*shadow(q+sky*.034)-1.78*shadow(q+sky*.086));
    if(wxThunder.x>.02){
      // Scatter from the discharge *inside* the shelf. Clouds between
      // the ionised channel and this sample absorb part of its light.
      vec3 delta=vec3(.937*emitter-slope*(depth/77.)-lateral/77.,-.061-z);
      vec3 offsetRay=delta*vec3(.47,1.,1.);
      float blocked=.73*shadow(q+.19*offsetRay)+.49*shadow(q+.53*offsetRay);
      float charge=2.24*exp(-blocked)/(1.+46.*dot(delta,delta));
      rear=mix(rear,min(1.,charge),smoothstep(.02,.61,wxThunder.x));
    }
    float upper=smoothstep(-.047,.055,q.y-fog.y);
    float distanceFill=smoothstep(-.271,.263,z);
    float extinction=1.-exp(-34.68/float(taps)*(.55+.9*u)*rho);
    ${cinema?`
    // Indirect illumination from the open lower sky under the shelf.
    // A detached roll of scud gets a cool rim; dense interiors absorb it.
    vec3 updraft=vec3(.23,-.941,.182);
    float occlusion=shadow(q+.031*updraft)+1.21*shadow(q+.089*updraft);
    float falloff=exp(-.86*occlusion);
    float spill=exp(-.19*sh-.37*occlusion);
    direct=mix(direct*.754,direct*1.17,falloff)+.123*spill;
    rear+=falloff*.22*(1.-upper);
    `:''}
    vec4 stepLight=vec4(direct*(.36+.64*upper),1.,distanceFill,rear);
    energy+=(1.-energy.g)*extinction*stepLight;
    if(energy.g>.994)break;
  }
  return energy;
}
void main(){gl_FragColor=integrateStorm(distant?vec2(uvSky.x,uvSky.y*.514):uvSky);}
`;

export function createCloudDepth(renderer,pass,uniforms){
  const screen=new T.OrthographicCamera(-1,1,1,-1,0,1),plane=new T.PlaneGeometry(2,2);
  const shared={
    noiseMap:uniforms.noiseMap,time:uniforms.time,emitter:uniforms.emitter,
    wxAir:uniforms.wxAir,wxLight:uniforms.wxLight,wxFront:uniforms.wxFront,wxThunder:uniforms.wxThunder,
    wxTrailing:uniforms.wxTrailing,
    volume:{value:pass.volume},shape:{value:pass.shape},columns:{value:pass.columns},
    observer:{value:new T.Vector3()},solar:{value:new T.Vector3(-.73,.74,-.31).normalize()},
    domain:{value:new T.Vector2(1,.48)},taps:{value:42},distant:{value:false}
  };
  const ready=new T.Vector2(),lag=new T.Vector2(),history=new T.Vector4(0,0,1,1);
  const vertexShader=`uniform vec2 domain;uniform bool distant;varying vec2 uvSky;
    void main(){uvSky=distant?uv:(uv-vec2(.5,0.))*domain;gl_Position=vec4(position.xy,0.,1.);}`;
  function layer(name,fragmentShader){
    const map=new T.WebGLRenderTarget(4,4,{depthBuffer:false,generateMipmaps:true,
      minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
    map.texture.name=name;
    const mesh=new T.Mesh(plane,new T.ShaderMaterial({uniforms:shared,vertexShader,fragmentShader,
      depthWrite:false,depthTest:false,toneMapped:false}));
    mesh.frustumCulled=false;
    renderer.compile(mesh,screen);
    return {mesh,map,older:map.clone(),last:-1,clock:0,past:-1,oldClock:0};
  }
  const fair=layer('Sunlit cloud volume',fairDepth),storm=layer('Squall volume',stormDepth);
  // Reuse the live programs for the static, very distant part of the
  // valley. No second shader compilation for each full ray marcher.
  const before=renderer.getRenderTarget();
  try{
    shared.distant.value=true;
    shared.taps.value=114;
    renderer.setRenderTarget(pass.distant.fair);
    renderer.render(fair.mesh,screen);
    shared.taps.value=60;
    renderer.setRenderTarget(pass.distant.storm);
    renderer.render(storm.mesh,screen);
  }finally{
    shared.distant.value=false;
    renderer.setRenderTarget(before);
  }
  Object.assign(uniforms,{thermalMap:{value:fair.map.texture},shelfMap:{value:storm.map.texture},
    thermalPast:{value:fair.map.texture},shelfPast:{value:storm.map.texture},
    skyDomain:shared.domain,volumeReady:{value:ready},cloudLag:{value:lag},cloudHistory:{value:history}});
  const lastEye=new T.Vector3();
  let aspect=-1,quality=-1,previousTime=-1,previousCover=-1,previousGold=-1;
  function project(t,weather,camera,dims){
    const q=dims.quality,wide=camera.aspect,low=q===1,ultra=q===3;
    const pixelWidth=dims.outW??dims.width;
    const span=.804*wide+.04;
    const widthLimit=low?624:ultra?1504:q===2?1232:1024;
    const step=low?30:ultra?62:q===2?51:44;
    const width=Math.min(widthLimit,Math.ceil(pixelWidth*(low?.73:ultra?1.06:.86)));
    const height=Math.ceil(width*.469/span);
    const travel=lastEye.distanceToSquared(camera.position);
    const moved=travel>.0225;
    const evolving=travel>.00019||weather.flash>.014||Math.abs(previousCover-weather.overcast)>.003||
      Math.abs(previousGold-weather.gold)>.003;
    const changed=aspect!==wide||q!==quality||width!==fair.map.width||t<previousTime||t-previousTime>.139||
      moved||Math.abs(previousCover-weather.overcast)>.101||Math.abs(previousGold-weather.gold)>.1;
    previousTime=t;previousCover=weather.overcast;previousGold=weather.gold;
    lastEye.copy(camera.position);
    aspect=wide;quality=q;
    shared.domain.value.set(span,.469);
    shared.solar.value.set(weather.sunX??-.73,weather.sunY??.74,weather.sunZ??-.31).normalize();
    shared.observer.value.copy(camera.position);
    shared.observer.value.y-=1.12;
    const previous=renderer.getRenderTarget();
    function draw(layer,count,w,h){
      const buffer=layer.older;
      layer.older=layer.map;
      layer.map=buffer;
      // The first call is the off-screen loading pass. Allocate its
      // partner here as well so the first shower can reuse both surfaces.
      if(layer.older.width===4&&layer.older.height===4){
        layer.older.setSize(w,h);
        renderer.initRenderTarget(layer.older);
      }
      if(w!==layer.map.width||h!==layer.map.height)layer.map.setSize(w,h);
      shared.taps.value=count;
      renderer.setRenderTarget(layer.map);
      renderer.render(layer.mesh,screen);
      layer.past=changed?-1:layer.last;
      layer.oldClock=layer.clock;
      layer.last=t;
      layer.clock=weather.cloudTime??t;
    }
    function bind(layer,current,past){
      current.value=layer.map.texture;
      const span=layer.last-layer.past;
      const valid=layer.past>=0&&span>.001&&span<.127;
      past.value=valid?layer.older.texture:current.value;
      return valid?Math.min(1,(t-layer.last)/span):1;
    }
    try{
      const strength=Math.max(weather.overcast,.54*weather.rain+.24*weather.rainbow);
      const cloudy=strength>.106;
      // Only one volume is normally marched on a given frame. The small
      // residual advection between marches is resolved at full frame rate.
      // During a steady forecast advection covers the small sub-texel
      // drift between integrations. Keep native map sizes, ray counts,
      // per-frame interpolation and faster sampling during transitions.
      const settle=q===0&&!evolving;
      const fairInterval=low?.079:weather.overcast>.76?(settle?.111:.089):(settle?.048:.033);
      const rainInterval=low?.063:settle?.048:.033;
      let doFair=changed||t-fair.last>=fairInterval;
      let doStorm=cloudy&&(changed||storm.last<0||t-storm.last>=rainInterval);
      if(doFair&&doStorm&&!changed&&storm.last>=0){
        if(storm.last<=fair.last||weather.flash>.12)doFair=false;
        else doStorm=false;
      }
      if(doFair)draw(fair,step,width,height);
      ready.x=1;
      if(cloudy){
        if(doStorm)draw(storm,low?24:ultra?46:q===2?39:32,Math.round(width*.818),Math.round(height*.818));
        ready.y=1;
      }else{ready.y=0;storm.last=storm.past=-1}
      lag.set(.00266*(t-fair.last),.0116*((weather.cloudTime??t)-storm.clock));
      const a=bind(fair,uniforms.thermalMap,uniforms.thermalPast);
      const b=bind(storm,uniforms.shelfMap,uniforms.shelfPast);
      // Move each integral to the present air position before interpolation.
      // Lightning is a short event and must never inherit an earlier flash.
      history.set(a<1?.00266*(fair.last-fair.past)/span:0,b<1?.0116*(storm.clock-storm.oldClock)/span:0,
        a,weather.flash>.034?1:b);
    }finally{renderer.setRenderTarget(previous)}
  }
  return {project,shared,fair,storm};
}
