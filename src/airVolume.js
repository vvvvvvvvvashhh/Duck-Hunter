import {cinema} from './edition.js';
import * as T from 'three';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {castGlsl} from './flightShade.js';

// Single scattering on two nested scales. A segment is composited
// front-to-back with Beer attenuation. Its direct term sees the very same
// shadow integral as the wheat and the same branch/wing casts as motes.
const medium=/*glsl*/`
varying vec2 v;
uniform vec4 frame,skyLight,gustLight,source;
uniform vec3 lightEvent,uWorldSun;
uniform mat4 eyeToWorld;
uniform float aspect,time,fidelity,wind,atmosClock;
uniform sampler2D zMap,cloudDepth;
uniform highp sampler3D aerosol;
uniform ivec2 strata;
${cloudFieldGLSL}
${canopyGLSL}
${castGlsl}
vec3 flow(vec3 p){return textureLod(aerosol,p/64.,0.).gba;}
float phase(float mu,float g){
  float d=1.+g*g-2.*g*mu;
  return (1.-g*g)/(d*sqrt(max(.001,d)));
}
void scatter(inout vec3 L,float tau,float visibility,float sun){
  float removed=(1.-L.b)*(1.-exp(-tau));
  L.r+=removed*visibility*sun;
  L.g+=removed*(.22+.78*visibility);
  L.b+=removed;
}
float eyeRange(float z){return 1./(.003125+(1.-z)*19.996875);}
float encoded(float d){return inversesqrt(max(.87,d))*.917;}
void main(){
  vec2 c=frame.xy+(v-.5)*frame.zw;
  vec3 axis=mat3(eyeToWorld)*vec3((c-.5)*vec2(aspect,1.)*.72794047,-1.);
  float path=length(axis);
  vec3 eye=eyeToWorld[3].xyz;
  float depth=eyeRange(textureLod(zMap,v,0.).r);
  vec3 w=uWorldSun;
  float mu=dot(axis,w)/path;
  float hg=.26*phase(mu,.64)+.45*phase(mu,.29)+.29*phase(mu,-.24);
  // A camera-stable sequence avoids crawling in stationary shots.
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float over=skyLight.x, rain=skyLight.y, gold=skyLight.z, sunbreak=skyLight.w;
  float wet=lightEvent.z;
  float vx=.36*atmosClock;
  float squall=.25+.62*rain+.31*wet;
  float wi=clamp(1.-.996*over,0.,1.);
  float irradiance=wi*(.514+.486*wi)*(1.+sunbreak*.237+gold*.246);
  bool castsWing=birds[0].w+birds[1].w+birds[2].w>.001;
  vec3 result=vec3(0.);
  // Dew, seed dust and spray in the first few metres. The visible volume
  // ends at scene geometry, even when panning through the viewfinder.
  float reach=min(17.5,depth);
  float stepSize=(reach-.36)/float(strata.x);
  float age=gustLight.x;
  float head=(.039+.924*clamp((age+.036)*.638,0.,1.)-.5)*source.z*3.29;
  vec3 drift=vec3(vx+.19*gustLight.z,.031*time,.048*atmosClock);
  float nearPower=irradiance*(.28+.72*hg);
  for(int i=0;i<32;i++){
    if(i>=strata.x)break;
    float t=.36+(float(i)+.07+.86*jitter)*stepSize;
    vec3 p=eye+axis*t;
    if(p.y<.124)break;
    vec3 q=p-drift;
    vec3 n=flow(q*vec3(.96,1.61,1.32));
    float high=smoothstep(.48,2.63,p.y);
    float mist=1.-smoothstep(.55,1.58+.62*rain,p.y);
    float advection=0.;
    if(gustLight.y>.001){
      vec3 s=(p-vec3(head,.831,-4.96))*vec3(1.15,1.91,.759);
      advection=gustLight.y*exp(-dot(s,s));
    }
    float bank=smoothstep(6.2,11.7,t)*(1.-smoothstep(13.2,17.5,t));
    vec3 crown=(treeMatrix*vec4(p,1.)).xyz;
    float pollen=bank*(1.-smoothstep(.39,1.,length(crown.xy)));
    pollen*=smoothstep(.5,1.94,p.y)*(1.-smoothstep(3.94,5.63,p.y));
    float f=.52*n.y+.48*n.z;
    if(fidelity>1.5)f=.74*f+.26*flow(q*3.94+n*1.35).r;
    float density=.35+.959*smoothstep(.23,.77,f);
    float local=.00035+.0017*rain+(.00058+.00242*squall)*mist;
    local+=bank*(.00039+.00083*high+.00184*wet);
    local+=advection*.012+pollen*(.00095+.017*gustLight.z)*(1.-rain);
    ${cinema?`
    float lift=(.4+.6*high)*(.67+.45*wet);
    float lowDust=(1.-smoothstep(1.22,3.51,p.y))*(.51+.49*smoothstep(.29,.67,f));
    float suspended=(.00016+.0014*pollen+.00072*bank)*lift;
    local+=(suspended+.0024*lowDust*pollen+.0014*bank*lowDust)*wi;
    `:''}
    float lit=1.;
    if(wi>.09){
      float d=cloudDirect(p);
      float shade=t>5.7?canopyShade(p,1.32+fidelity*.26):0.;
      float wing=castsWing?flyover(p):0.;
      lit=(.07+.93*d)*(1.-shade)*(1.-.937*wing);
    }
    float power=(.95+pollen*.47)*nearPower;
    ${cinema?`
    float rim=1.-smoothstep(.17,.49,abs(lit-.63));
    power*=.74+.99*pollen+.24*rim;
    local+=.0042*rain*bank*(.21+.79*f)*mist;
    `:''}
    scatter(result,local*density*stepSize*path,lit,power);
  }
  // Atmospheric perspective over the rolling field. All distances here
  // are world distances, not a screen-space radial blur. Warm shafts
  // pass through moving haze below the cloud, and the same light can
  // reach the crown of the hill before the ground behind it.
  // The nearest optical interface, in metres along this ray, arrives
  // from the same volume rendered above the terrain. Moist air behind
  // that interface cannot veil the cloud in front of it.
  vec2 cloud=texture2D(cloudDepth,v).zw;
  float ceiling=mix(205.,820.*cloud.x*cloud.x/path,smoothstep(.199,.804,cloud.y));
  float maxT=min(min(depth,184.),ceiling);
  float hLimit=axis.y>.0001?(48.-eye.y)/axis.y:axis.y<-.0001?(.1-eye.y)/axis.y:330.;
  maxT=min(maxT,hLimit);
  float first=17.5;
  if(maxT>first){
    float nFar=float(strata.y);
    float ds=(maxT-first)/nFar;
    float rayPower=irradiance*(.39+.61*hg);
    float broken=smoothstep(.018,.39,over)*(1.-smoothstep(.621,.972,over));
    float showers=smoothstep(.055,.57,sunbreak)*(1.-smoothstep(.42,.98,gold));
    float split=max(broken,showers);
    float clearing=smoothstep(.09,.74,sunbreak)*(.33+.67*wet);
    vec3 airV=vec3(atmosClock*.698,time*.093,.17*atmosClock);
    // Adjacent pixels visit complementary intervals. The resolve
    // averages radiance in the same depth layer before interpolation.
    vec2 pixel=floor(gl_FragCoord.xy);
    vec2 parity=mod(pixel,2.);
    float offset=(parity.x+parity.y*2.+fract(jitter*3.132+.317))*.25;
    float footprint=clamp(log2(max(1.,ds*.624)),.29,2.26);
    footprint=max(footprint,uPenumbra);
    float vapourHeight=mix(14.6,23.4,smoothstep(.036,.646,over));
    float weather=.21+1.44*rain+.48*wet;
    float humidity=smoothstep(.041,.72,.61*wet+.82*rain);
    float visible=(.61*sqrt(irradiance)+.39*irradiance)*(1.-.46*clearing);
    float rainLight=humidity*smoothstep(.32,.96,sunbreak)*(1.-gold);
    // Direct light through actual breaks is attenuated by the local
    // optical depth. Don't attenuate it again by the global cloud cover.
    float sunDisk=(.811+.189*visible)*(1.-.946*smoothstep(.78,1.,over));
    // The leading drizzle carries fewer droplets than the warm mist
    // breaking up behind it. The ray can reach the crop in both cases.
    float gapPower=sunDisk*(.553+.887*humidity+1.036*rainLight)*(.49+.51*hg);
    float clearPower=rayPower*(.486-.179*split+.084*clearing);
    for(int i=0;i<56;i++){
      if(i>=strata.y)break;
      float t=first+(float(i)+.08+.84*offset)*ds;
      vec3 p=eye+t*axis;
      // Above this level both the ground and the suspended layer have
      // zero density. Keep the original step spacing below the boundary.
      if(p.y>=vapourHeight*1.48)break;
      float range=-p.z;
      float fade=smoothstep(17.5,41.,range)*(1.-smoothstep(135.,185.,range));
      if(fade<=0.)continue;
      vec2 uv=cloudFoot(p);
      vec4 column=textureLod(uCloudPrint,uv,footprint);
      float roof=column.g*45.;
      float gap=column.r;
      float layer=1.-smoothstep(vapourHeight*.60,vapourHeight*1.48,p.y);
      // An optically thick bank terminates the direct solar path. Do
      // not project a patch of light through the mass of a solid cloud.
      float soft=1.-smoothstep(roof-2.,roof+1.8,p.y);
      float slope=1.-smoothstep(3.81,10.,p.y);
      vec3 advected=(p-airV)*vec3(.086,.222,.059);
      vec3 air=flow(advected);
      float wetAir=.515*air.x+.485*air.y;
      if(fidelity>1.5)wetAir=.71*wetAir+.29*flow(3.54*advected+air*2.32).z;
      float fog=.39+1.26*smoothstep(.21,.832,wetAir);
      // Naturally lit haze is strongest over damp ground and inside
      // the rain front. A clear midday sky has little visible aerosol.
      float ground=slope*(.000181+.00051*weather);
      float shelf=exp(-.00166*(range-87.)*(range-87.));
      float drizzle=(.00029+.00082*weather)*(.29+.942*shelf);
      float moist=drizzle*layer*(.28+.72*soft)*(1.+column.a*.51);
      float under=exp(-.00091*(range-73.)*(range-73.));
      float haze=under*(.189+.84*humidity)*layer;
      // Extinction in suspended rain also darkens the veiled landscape
      // between the illuminated paths. It never brightens the whole sky.
      float sigma=fade*fog*(ground+moist+.00343*haze);
      ${cinema?`
      // Suspended field dust settles in the hollows. At a grazing
      // angle more lit air lies between us and the hill across the valley.
      sigma+=fade*(.00011+.00057*slope)*(.41+.59*fog)*layer*wi;
      `:''}
      ${cinema?`
      // Wind shears falling water through a column of varying depth.
      // Sample its tilted volume, not a run of vertical screen streaks.
      if(humidity>.043){
        vec3 bandP=(p-vec3(atmosClock*.821,.183*atmosClock,.3*atmosClock));
        bandP.x+=.426*p.y+.54*air.x;
        vec3 driftRain=flow(bandP*vec3(.137,.043,.095));
        float sheet=smoothstep(.38,.73,.56*driftRain.g+.44*wetAir+.22*(column.a-.13));
        float trough=1.-smoothstep(1.43,5.67,p.y+2.*(air.y-.37));
        float veil=sheet*(.58+1.04*trough)*(.41+.59*humidity);
        sigma+=humidity*fade*(.00032+.0029*veil)*layer;
      }
      `:''}
      // A cool cloud shadow can be fringed by very bright, moist air.
      // Measure incident light against the surrounding ~25 m of cloud.
      // Prefer a patch of sun under a torn edge over an open blue sky.
      float brokenSun=0.;
      if(split>.001&&column.r>.146&&soft>0.){
        float windowLight=lightGap(uv,column.r);
        brokenSun=split*windowLight*mix(.76+.32*windowLight,.68+.41*wetAir,clearing);
      }
      // Tall, patchy veils of condensate hang beneath the passing
      // front. A grazing source reveals them before the first rain.
      // Light reaches the vapour from the very same opening as the
      // crop. Only the moisture field can change optical thickness.
      float gapFace=(1.-smoothstep(.552,1.21,p.y/vapourHeight+.251*(wetAir-.5)));
      float sun=soft*(clearPower+brokenSun*gapPower*gapFace*(1.+.296*wetAir));
      ${cinema?`
      sun+=soft*visible*hg*(.114+.36*smoothstep(.41,.87,gap))*(1.-.41*humidity);
      `:''}
      scatter(result,sigma*path*ds,gap,sun);
    }
  }
  // Give the brightest paths a soft shoulder. This retains the fine
  // variations in a slit, even with wet air directly under the sun.
  result.r=result.r/(1.+(.42+.649*sunbreak)*result.r);
  gl_FragColor=vec4(sqrt(max(result,vec3(0.))),encoded(depth));
}`;

// Joint bilateral upsampling. The closest depth match wins across a
// silhouette. Smooth patches take the cheaper hardware interpolation.
export const recoverAir=/*glsl*/`
uniform sampler2D airSheet;
uniform vec2 airExtent;
uniform float volumeGain;
vec3 airAt(vec2 uv,float inverseDepth){
  float code=sqrt(min(inverseDepth,1.1494))*.917;
  vec4 p=textureLod(airSheet,uv,0.);
  if(abs(p.w-code)>.009){
    vec2 z=uv*airExtent-.5,cell=floor(z),f=z-cell;
    vec3 sum=vec3(0.);
    float weight=0.;
    for(int i=0;i<4;i++){
      vec2 corner=vec2(i%2,i/2);
      vec4 s=textureLod(airSheet,(cell+corner+.5)/airExtent,0.);
      vec2 spatial=mix(1.-f,f,corner);
      float delta=abs(s.w-code);
      float coeff=(.003+spatial.x*spatial.y)/(1.+10427.*delta*delta);
      weight+=coeff;sum+=coeff*s.rgb;
    }
    vec3 k=sum/max(.00001,weight);
    float fallback=clamp(.038/max(.038,abs(p.a-code)),.04,1.);
    p.rgb=k*mix(fallback,1.,smoothstep(.027,.132,weight));
  }
  return p.rgb*p.rgb*volumeGain;
}
`;

// Combine neighbouring estimates in the native integration buffer.
// The kernel is much smaller than an optical highlight and rejects a
// nearby object even when viewed against a strongly illuminated sky.
const denoise=/*glsl*/`
varying vec2 v;
uniform sampler2D rawMist;
uniform vec2 airExtent;
void main(){
  vec4 center=textureLod(rawMist,v,0.);
  if(center.a>.245){gl_FragColor=center;return;}
  vec3 sum=vec3(0.);
  float norm=0.;
  for(int i=0;i<4;i++){
    vec2 signUV=vec2(i%2,i/2)*2.-1.;
    vec4 s=textureLod(rawMist,v+signUV*.5/airExtent,0.);
    float d=s.w-center.w;
    float k=1./(1.+3593.*d*d);
    sum+=s.rgb*k;
    norm+=k;
  }
  gl_FragColor=vec4(mix(center.rgb,sum/norm,smoothstep(.036,.68,norm)),center.a);
}`;

export function createAirVolume(renderer,quad,uniforms,vertexShader){
  const cam=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const extent=new T.Vector2();
  const strata=new T.Vector2(16,28);
  const strength={value:1};
  const target=new T.WebGLRenderTarget(12,12,{depthBuffer:false});
  const scratch=target.clone();
  scratch.texture.name='Stratified aerial samples';
  const denoiser=new T.Mesh(quad,new T.ShaderMaterial({uniforms:{rawMist:{value:scratch.texture},airExtent:{value:extent}},
    depthWrite:false,depthTest:false,toneMapped:false,vertexShader,fragmentShader:denoise}));
  denoiser.frustumCulled=false;
  target.texture.name='In-scattering and transmittance';
  Object.assign(uniforms,{airSheet:{value:target.texture},airExtent:{value:extent},
    volumeGain:strength,cloudDepth:{value:null},atmosClock:{value:0},strata:{value:strata},aerosol:{value:null}});
  const sheet=new T.Mesh(quad,new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
    toneMapped:false,vertexShader,fragmentShader:medium}));
  sheet.frustumCulled=false;
  function resize(w,h,low,ultra,high){
    const scale=ultra?Math.max(3.4,h/444,w/901):high?Math.max(3.32,h/402,w/840):
      low?Math.max(3.97,h/184,w/424):Math.max(3.26,h/297,w/680);
    extent.set(Math.max(8,Math.ceil(w/scale)),Math.max(8,Math.ceil(h/scale)));
    target.setSize(extent.x,extent.y);scratch.setSize(extent.x,extent.y);
    strata.set(ultra?26:high?20:low?8:15,ultra?48:high?37:low?13:27);
  }
  function draw(w){
    uniforms.atmosClock.value=w.cloudTime??uniforms.time.value;
    // Both fullscreen passes write RGBA unconditionally, including
    // clear air. Neither target has depth or a dependence on its past.
    const auto=renderer.autoClear;
    renderer.autoClear=false;
    renderer.setRenderTarget(scratch);
    renderer.render(sheet,cam);
    renderer.setRenderTarget(target);
    renderer.render(denoiser,cam);
    renderer.autoClear=auto;
  }
  return {resize,draw,compile:()=>{renderer.compile(sheet,cam);renderer.compile(denoiser,cam)},target,strata,
    bind:(volume,ceiling)=>{uniforms.aerosol.value=volume;uniforms.cloudDepth.value=ceiling},
    get strength(){return strength.value},set strength(v){strength.value=v}};
}
