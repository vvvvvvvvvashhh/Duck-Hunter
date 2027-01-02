import {gustBand} from './gust-band.js';
import * as T from 'three';
import {visibleField} from './fieldView.js';
import {atmosphere} from './skyWeather.js';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {millShadow} from './fieldSkyMill.js';

// Values shared by the ground plane, canopy clumps and individual ears.
// This evolves over the whole meadow even while the lens zooms to a bird.
export const fieldLight=/*glsl*/`
${atmosphere}
uniform vec3 fieldSun;
// The strike illuminates the rain column much more strongly than the
// ground beneath it. A wider lobe is reflected from the cloud base.
float strikeLight(float angle){
  if(wxThunder.x<.0001)return 0.;
  float x=angle-wxFront.z;
  float halo=.58/(1.+17.*x*x);
  float core=.42/(1.+217.*x*x);
  return wxThunder.x*(.13+halo+core);
}
vec3 weatherPatch(vec2 p,float shadow){
  if(wxAir.x+wxAir.y+wxFront.x+wxThunder.x<.0001)return vec3(0.);
  float distanceToEye=max(1.,-p.y);
  float angle=p.x/distanceToEye;
  float front=weatherFront(vec2(angle,.018),.53*(.935-shadow));
  float opening=wxLight.x*exp(-7.*(angle+.22)*(angle+.22));
  float dim=.76*front*(1.-.59*opening)+(.326-.136*opening)*(1.-wxLight.w);
  float wash=0.;
  if(distanceToEye>14.&&wxAir.y+wxFront.x>.001){
    // The first curtain can still be beyond the farm while the nearest
    // meadow is dry. Keep the foreground clear of this distant veil.
    float path=distanceToEye*(.92+.38*min(1.,angle*angle));
    float local=wxAir.y*smoothstep(13.,194.,path)*(.16+.12*front);
    // The moving lower edge reaches the windmill before the reed bed.
    // During clearing it withdraws eastward, following the sky profile.
    float frontDistance=178.-84.*wxFront.x-59.*wxAir.y;
    float wetSide=smoothstep(frontDistance-23.,frontDistance+42.,path);
    float bank=rainFoot(angle)*wetSide*smoothstep(63.,249.,path);
    wash=(local+.63*bank)*(1.-.47*opening);
  }
  return vec3(clamp(dim,0.,1.),wash,strikeLight(angle));
}
vec3 surface(vec3 rgb,vec3 weather,float gloss){
  if(wxAir.x+wxAir.z+wxLight.z+wxThunder.x+wxFront.x<.0001)return rgb;
  float dim=weather.x,wet=wxAir.z,gold=wxLight.z;
  vec3 sky=vec3(.609,.727,.796)*rgb+vec3(.008,.022,.054);
  vec3 col=mix(rgb,sky,dim);
  col*=1.-wet*vec3(.122,.079,.041);
  float bead=gloss*gloss*wet;
  col+=mix(vec3(.248,.245,.201),vec3(.107,.133,.178),dim)*bead;
  col+=vec3(.053,.051,.024)*wet*wxLight.x*(1.-dim);
  vec3 amber=col*vec3(1.109,.814,.571)+vec3(.021,.012,.032);
  amber+=vec3(.194,.121,.042)*gloss;
  col=mix(col,amber,gold);
  vec3 fog=mix(vec3(.432,.526,.591),vec3(.737,.746,.674),wxLight.x);
  col=mix(col,fog,.76*weather.y);
  col+=vec3(.147,.183,.265)*weather.z*(.279+.65*gloss+.84*weather.y);
  return col;
}
vec3 wetCrop(vec3 col,vec2 spray,float gloss){
  vec3 vapor=mix(vec3(.526,.631,.688),vec3(1.,.922,.696),wxLight.x);
  vapor=mix(vapor,vec3(1.,.68,.361),wxLight.z);
  vapor+=vec3(.22,.261,.317)*wxThunder.x;
  vec3 reflected=vec3(.387,.477,.61)*spray.y*(.174+.84*gloss);
  return mix(col,vapor,spray.x)+reflected;
}
`;

// World-space pulses follow the same travelling wave as the reed bank.
// Broad reflections move with the pulse, with a smaller ripple at its leading edge.
export const passingClouds=/* glsl */`
${cloudFieldGLSL}
uniform float t,wind,windPhase;
uniform sampler2D grain;
// Each root, each hill and the air between them sample the same rays.
// Weak, diffuse light under full cover casts a much softer shadow.
float cloudShadeAt(vec3 world) {
  float direct=cloudDirect(world);
  float depth=smoothstep(8.,52.,-world.z);
  float amount=(.56+.44*depth)*(.105+.895*wxLight.w);
  amount*=1.+.18*wxLight.x+.096*wxLight.z;
  // The crop palette is in display space. Lift partial transmission,
  // leaving full sun and the deepest umbra at the ends of the curve.
  float light=direct+.512*direct*(1.-direct);
  float opening=0.;
  float breakLight=4.*wxAir.x*(1.-wxAir.x);
  float clear=max(breakLight,wxLight.x)*(1.-.74*wxLight.z);
  if(clear>.015&&depth>.001&&direct>.104){
    float focus=lightGap(cloudFoot(world),direct);
    opening=focus*depth*clear*(.691+.321*wxLight.w);
  }
  return 1.+amount*(.383*light-.293)+opening;
}
float cloudShade(vec2 p) {
  return cloudShadeAt(vec3(p.x,.51,p.y));
}
`;

export const airFlow=/* glsl */`
${fieldLight}
${passingClouds}
uniform vec4 hedge;
uniform vec3 hamlet;
${canopyGLSL}
${millShadow}
float cropShade(vec3 world,vec3 ground,float cover) {
  float slope=dot(fieldSun,normalize(ground))-fieldSun.y;
  float incidence=1.+(.594+1.41*wxLight.z)*clamp(slope,-.186,.137)*wxLight.w;
  return cover*incidence*farmShade(world,cover);
}
// Fine spray moves over the tops of the wheat, driven faster than the
// stems. The leeward edge glows as the sun reappears behind the shower.
// These terms only affect the ground and the stalks rooted in it.
vec2 cropSpray(vec2 p,float shade,float mist){
  if(-p.y<18.||wxAir.y+wxAir.z+mist<.019)return vec2(0.);
  vec2 air=p-vec2(3.26,.91)*windPhase;
  vec2 swell=textureLod(grain,air*vec2(.000261,.000529),0.).ba;
  vec2 foam=textureLod(grain,air*vec2(.000719,.00117)+.0031*swell,0.).rg;
  float eddy=smoothstep(.467,.93,.572*swell.x+.311*foam.r+.117*foam.g);
  float shower=max(wxAir.y,min(1.,2.41*mist));
  float pressure=shower*wind*(.263+.737*wxAir.w);
  float lift=wxAir.z*wxLight.x*smoothstep(.71,1.19,shade);
  float density=eddy*smoothstep(18.,78.,-p.y)*(.25*pressure+.196*lift);
  float dx=p.x/max(1.,-p.y)-wxFront.z;
  float flash=wxThunder.x/(1.+414.*dx*dx);
  float scatter=flash*wxAir.z*smoothstep(18.,68.,-p.y)*(.29+.71*foam.g);
  return vec2(density,scatter);
}
// Parallel sheaves bow together. A broad pulse crosses the field, breaking
// into smaller rolling fronts as it moves past the irregular field edge.
${gustBand}
float swath(vec2 p) {
  float q=dot(p,vec2(.489,.168))-.936*windPhase;
  float bend=.87*sin(.235*p.y+.084*p.x-.161*windPhase)+.59*sin(.394*p.y+.037*p.x);
  float carrier=sin(q+bend)+.54*sin(1.87*q+.113*p.y+.68*bend);
  float group=.5+.5*sin(.307*q-.133*p.y+.69*bend);
  // Pressure builds on open ground. A steeper leading ripple reveals
  // pale awns, then the dark reverse passes and the crop rights itself.
  float open=smoothstep(13.,45.,-p.y);
  float crest=smoothstep(-.43,1.41,carrier);
  float wake=smoothstep(.23,1.16,carrier-.77*cos(q+bend));
  float stroke=crest+.392*open*(crest-wake);
  float gust=gustBand(p,t);
  float roll=(stroke*(.41+.97*group)-.38)*min(1.27,.32+.77*wind);
  return (.59+.18*open)*roll+(.831+.28*open)*gust;
}
vec3 fieldWind(vec2 p,float seed){
  float tau=windPhase-.24;
  float phase=dot(p,vec2(1.63,-.92))-2.38*tau;
  float pressure=sin(phase)+.58*sin(.54*phase+p.y-.41*tau);
  float roll=sin(dot(p,vec2(.409,-.29))-1.16*tau+.89*sin(.724*p.y+.18*p.x));
  float crest=smoothstep(-.56,1.29,pressure+.57*roll);
  float flutter=sin(7.7*t+seed*37.+p.y*3.3);
  float curl=sin(p.x*4.1+p.y*3.3-3.1*tau);
  float ridge=swath(p);
  float sweep=smoothstep(.84,1.62,wind);
  float lean=wind*(.043+.171*crest+.038*curl+.036*flutter+.047*roll)+.319*ridge;
  lean+=sweep*(.128+.041*roll)+.049*wxAir.z;
  lean*=inversesqrt(1.+.89*max(0.,lean*lean-.396));
  float shimmer=wind*(.76*crest+.28*roll+.112*flutter)+.96*ridge;
  return vec3(lean,.417*lean+.071*wind*sin(phase+.7),shimmer);
}
uniform sampler2D coppice;
// Contact is local to the trunk and the hedge. Farther out the moving
// crown and its gaps are projected by the same sun as the reed leaves.
float canopyShadowAt(vec3 world){
  float cover=cloudShadeAt(world);
  if(world.z> -24.){
    vec2 a=world.xz-hedge.xy-vec2(.18,0.);
    vec2 b=world.xz-hedge.zw;
    float foot=.58*exp(-dot(a,a)*1.66)+.48*exp(-dot(b,b)*1.52);
    // Root contact stays attached. Only an actual light-space blocker
    // extends a shadow into the field, including when the sun reverses.
    foot+=.21*exp(-dot(a,a)*6.1);
    float projected=canopyShade(world,1.37);
    float direct=wxLight.w*smoothstep(.82,1.092,cover);
    cover*=(1.-min(.695,foot))*(1.-.634*projected*direct);
  }else if(world.z> -210.){
    vec2 uv=(world.xz*vec2(1.,-1.)+vec2(160.,0.))/vec2(320.,210.);
    float soil=textureLod(coppice,uv,0.).r;
    vec2 ray=1.91*fieldSun.xz/max(.18,fieldSun.y);
    float shade=textureLod(coppice,uv+ray/vec2(320.,-210.),.67).g;
    cover*=(1.-.52*soil)*(1.-.354*shade*wxLight.w);
  }
  return cover;
}
float canopyShadow(vec2 p){
  return canopyShadowAt(vec3(p.x,.51,p.y));
}
// The low saddle, seed bank and furrow share this survey. The first
// component is distance across the path, the second exposed soil, the
// third the broken verge, the last how far the crop has ripened.
vec4 seedBed(vec2 p,float offset,inout float ground){
  float d=-p.y;
  float dx=3.,soil=0.,verge=0.;
  if(d<53.){
    vec2 a=p-hedge.xy-vec2(.183,0.);
    vec2 b=p-hedge.zw;
    float da=length(a),db=length(b);
    // Settle the ground under the roots even on a different aspect.
    float footing=min(min(da,db),length(a-vec2(.726,.82))+.208);
    ground=mix(ground,.218,1.-smoothstep(.88,1.83,footing));
    float drift=clamp(-2.72-hedge.x,-.77,4.32)*.314*smoothstep(6.7,11.3,d)*(1.-smoothstep(11.4,20.4,d));
    float width=.296+.046*sin(.93*d+.71)+.022*cos(2.96*d)+.086*smoothstep(11.4,15.1,d);
    dx=(offset+drift)/width;
    vec2 rough=textureLod(grain,p*.0119,0.).bg-.5;
    dx+=.45*rough.x+.15*sin(1.752*p.x+3.41*p.y);
    float crossSlope=abs(dx);
    float fade=1.-smoothstep(24.,48.,d+rough.y*2.1);
    float wear=fade*(1.-smoothstep(.351,1.29,crossSlope+rough.y*.961));
    float wheel=fade*(1.-smoothstep(.46,1.816,crossSlope));
    float roots=max(1.-smoothstep(.263,.792,da-.43*rough.y),1.-smoothstep(.53,1.,db));
    float depth=.053+.019*sin(.844*d-.31)+rough.x*.03;
    ground+=smoothstep(.73,1.11,footing)*(.037*fade*(1.-smoothstep(.04,.731,abs(crossSlope-1.61)))-depth*wheel);
    soil=max(wear,roots);
    // Where the tread turns uphill the long grass falls towards the
    // blind on its inner bank. Carry the same flattened growth through
    // the gap beside the trunk without exposing a strip of bare earth.
    float lodged=smoothstep(8.1,10.7,d)*(1.-smoothstep(14.8,18.7,d));
    float cheek=abs(dx-1.23*lodged);
    float pressed=1.-smoothstep(.63+.23*lodged,2.24+1.13*lodged,cheek);
    verge=max(max(fade*pressed,wear),roots);
  }
  float crop=0.;
  if(d>26.&&d<182.){
    float fold=d+.973*p.x+.83*sin(.98*p.x+.791*d)+5.61*sin(.193*p.x+.063*d+.54);
    float seam=d-.334*p.x+6.994*cos(.098*p.x);
    crop=smoothstep(38.6,45.6,fold)*(1.-smoothstep(154.,176.,d))*smoothstep(26.,34.,d);
    crop*=.83+.17*smoothstep(82.,96.,seam);
    crop*=.43+.57*smoothstep(.23,2.74,abs(seam-92.4));
  }
  if(d>125.&&d<152.){
    // The cottages occupy a single level farmyard cut into the hill.
    // The low bank outside it runs back into the natural contours.
    vec2 yard=millLocal(p-hamlet.xz)-vec2(1.54,-.34);
    vec2 beyond=max(abs(yard)-vec2(6.01,3.29),vec2(0.));
    float apron=1.-smoothstep(.34,4.86,length(beyond));
    ground=mix(ground,hamlet.y-.219,apron);
    crop*=1.-.473*apron;
  }
  return vec4(dx,soil,verge,crop);
}
// Perspective is derived from the actual root, including exposed fronts
// of the high ridge. Keep a faint warm bounce in the floor of the valley.
vec3 fieldDistance(vec3 c,vec3 world){
  float d=-world.z;
  float way=d*(1.+.232*pow(min(1.,abs(world.x)/max(.5,d)),2.));
  float haze=.041*smoothstep(8.,47.,way)+.136*smoothstep(38.,95.,way)
    +.253*smoothstep(71.,175.,way)+.369*smoothstep(153.,301.,way);
  vec3 mist=mix(vec3(.561,.671,.739),vec3(.719,.804,.821),smoothstep(116.,310.,way));
  mist=mix(mist,vec3(.841,.758,.633),wxLight.z);
  return mix(c,mist,haze);
}
float dryness(vec2 p) {
  vec3 sward=texture2D(grain,p*vec2(.00172,.00435)+.264).rgb;
  float speck=texture2D(grain,p*.0107).g;
  return smoothstep(.16,.84,.64*sward.r+.16*sward.g+.20*speck);
}
`;

// Narrow screens should never have to shade the full panoramic meadow.
// Group clumps by the narrowest view they can reach, allowing for the whole
// arc of a stem at peak wind, then draw one prefix of each instance buffer.
export function fieldInstances(mesh,roots,traits,isTuft=false){
  const g=mesh.geometry,n=160;
  const bins=Array.from({length:n},()=>[]);
  let front=100;
  for(let i=0;i<roots.length;i+=4){
    const length=roots[i+(isTuft?3:2)],width=roots[i+(isTuft?2:3)];
    const reach=isTuft ? width*.5+length*.93 : length*2.03+width*.91+.048;
    const x=Math.abs(roots[i]),d=Math.abs(roots[i+1]);
    front=Math.min(front,d-reach);
    const center=Math.atan2(x,d),span=Math.asin(Math.min(1,reach/Math.hypot(x,d)));
    const slope=traits[i]<0?0:Math.tan(Math.max(0,center-span));
    bins[Math.min(n-1,Math.floor(n*slope))].push(i);
  }
  const base=new Float32Array(roots.length),detail=new Float32Array(traits.length);
  const counts=new Uint32Array(n);
  let k=0;
  for(let i=0;i<n;i++){
    for(const start of bins[i])for(let j=0;j<4;j++){
      base[k]=roots[start+j];detail[k++]=traits[start+j];
    }
    counts[i]=k/4;
  }
  g.setAttribute(isTuft?'tuft':'base',new T.InstancedBufferAttribute(base,4));
  g.setAttribute(isTuft?'variant':'sway',new T.InstancedBufferAttribute(detail,4));
  // Bound both ends of every plant. At the tightest focal length
  // an overhead bird can put the whole bank outside the photograph.
  // Use the same reference height as the angular frustum in fieldView.
  let low=0,high=0,bounded=false;
  function limitStand(){
    const soil=g.attributes.hill;
    if(!soil){low=-Infinity;high=Infinity;bounded=true;return}
    for(let i=0;i<soil.count;i++){
      const z=base[4*i+1],len=base[4*i+2],w=base[4*i+3];
      const slope=Math.hypot(soil.getZ(i),soil.getW(i));
      // Length * maximum blade ratio * rich soil * ripe grain.
      const h=len*1.37*1.23*(z>25?1.22:1.);
      const reach=w*.9+h*1.76+.04;
      front=Math.min(front,z-reach);
      const y=detail[i*4]<0?.218:soil.getX(i);
      const hi=Math.max(.218,y+.045)+.186+h+reach*slope;
      const lo=Math.min(.218,y-.09)-.065-reach*slope;
      high=Math.max(high,(hi-1.12)/(z-reach));
      low=Math.min(low,(lo-1.12)/(z-reach));
    }
    bounded=true;
  }
  g.instanceCount=counts[n-1];
  mesh.frustumCulled=false;
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    if(!bounded)limitStand();
    const range=visibleField(camera,front);
    if(range[2]>high||range[3]<low){g.instanceCount=0;return}
    const limit=Math.max(Math.abs(range[0]),Math.abs(range[1]));
    g.instanceCount=counts[Math.min(n-1,Math.floor(limit*n))];
  };
  return mesh;
}
