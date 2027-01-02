import {cinema} from './edition.js';
// Reused by the far-field light pass. Keep projection, shear and advection
// together so every opening in the bank tracks its footprint on the meadow.
// The caller supplies vec2 turbulence(vec2); wrap q.x before atlas lookup.
export const cloudPosition=/*glsl*/`
vec2 thermalCoords(vec2 p,float t,out vec2 air,out vec2 plume,out vec2 fold,out vec2 fray){
  float drift=.00266*t-.00067*sin(.49*t)+.013;
  vec2 q=vec2((p.x-drift)/1.84,p.y/1.64);
  float level=smoothstep(.024,.17,q.y);
  air=turbulence(q*vec2(6.8,5.6)+vec2(-.009,-.036)*t+9.73);
  plume=turbulence(q*vec2(18.4,15.5)+vec2(-.007,-.04)*t+.43*air);
  fold=turbulence(q*vec2(49.,56.)+vec2(.016,-.08)*t+.69*plume);
  fray=turbulence(q*vec2(145.,139.)+vec2(.042,-.135)*t+.57*fold);
  q.x-=level*(.005+.003*sin(t*.146+10.4*q.x));
  q+=air*vec2(.013,.017)*(.22+.78*level);
  return q+plume*vec2(.0054,.0067)+fold*.0024+fray*.00089;
}
vec2 bankCoords(vec2 p,float t){
  vec2 air,plume,fold,fray;
  return thermalCoords(p,t,air,plume,fold,fray);
}
`;

// Lagrangian displacement inside the volume. The near and far sides
// shear past each other. Warm cores rise while neighbouring columns sink.
// The sunlight pass applies this same transform to points along solar rays.
// Both passes supply the 3-D noise sampler named volume.
export const cloudParcel=/*glsl*/`
vec3 vapourDrift(float clockWind){
  return vec3(-.00081,-.00109,.000566)*clockWind;
}
vec3 parcelCoords(vec3 p,float seconds,float clockWind,float storm){
  // Input y is already scaled by 1+z in both callers. Expand both axes
  // through the 118 + 232*z metre layer. Ease only near the tile seam.
  float distanceRatio=1.+(232./118.)*p.z;
  p.x*=mix(distanceRatio,1.,smoothstep(.59,1.12,abs(p.x)));
  p.y*=distanceRatio/(1.+p.z);
  float high=smoothstep(.047,.142,p.y);
  float cell=24.31*p.x+17.42*p.z;
  float tide=sin(.173*clockWind);
  float roll=sin(.213*seconds+cell)-sin(cell);
  float growth=sin(.259*seconds+1.173*cell)-sin(1.173*cell);
  // The near side runs ahead in a gust. The crown is fed by a warmer
  // column rising behind its windward shoulder, above a flatter base.
  float shoulder=p.x+.127+.24*p.z+.017*tide;
  float lift=(1.-smoothstep(.013,.073,abs(shoulder)))*(.5-.5*cos(.224*clockWind));
  p.x+=p.z*(.044*sin(.059*seconds)+.022*tide+.032*storm);
  p.x-=high*(.0041*roll+.009*storm+.003*lift);
  p.y-=high*(.0056*growth+.008*storm+.018*lift);
  p.z+=high*(.005*roll+.0037*tide);
  return p;
}

// Both marches see the same condensate. The terrain samples the broad
// envelope; the eye also resolves fine erosion before the water test.
vec3 parcelWarp(vec3 p,vec3 wind){
  vec3 q=p+.019*(textureLod(volume,(p+wind)*.47,0.).gba-.5);
  return q+.0088*(textureLod(volume,(p+wind)*1.92,0.).gba-.5);
}
float parcelMass(highp sampler3D field,vec3 q){
  return textureLod(field,vec3(q.x/2.48+.5,q.y/.216,q.z/.28+.5),0.).r;
}
float parcelEnvelope(highp sampler3D field,vec3 p,vec3 q,vec3 wind){
  float mass=parcelMass(field,q);
  if(mass<.028)return 0.;
  float fold=textureLod(volume,(q+wind)*2.08,0.).r;
  float curl=textureLod(volume,(q+wind)*5.37+p.zxy*.81,0.).r;
  return mass+.655*(fold-.758)+.348*(curl-.742);
}
float liquidWater(float d,float h){
  return smoothstep(.265,.463,d)*smoothstep(.012,.036,h);
}
float thermalWater(highp sampler3D field,vec3 p,float clockWind){
  vec3 wind=vapourDrift(clockWind);
  vec3 q=parcelWarp(p,wind);
  return liquidWater(parcelEnvelope(field,p,q,wind),p.y);
}

// Shear, lift and roll of the incoming shelf. The coefficients can be
// evaluated at the ray midpoint before following the line of sight.
vec4 shelfGradient(vec2 ang,vec2 p,vec2 air,vec2 eddy,float clockWind){
  float skew=(.282+.069*sin(.211*clockWind))*ang.x+.061+.08*air.x-.094*sin(.147*clockWind);
  float face=.056*sin(7.4*p.x-.177*clockWind)+.066*eddy.x;
  float lift=.038*sin(4.7*p.x-.178*clockWind+2.7*p.y);
  float roll=.014*sin(.257*clockWind+16.*p.x+3.8*p.y);
  float swirl=.012*cos(.28*clockWind+13.*p.y+4.*p.x);
  return vec4(skew+face,lift,roll,swirl);
}
vec3 shelfPoint(vec2 p,vec2 warp,vec4 gradient,float closing,float z,float clockWind){
  vec3 q=vec3(.5+(p.x+.226)/2.24+z*gradient.x,p.y*(1.+.59*z),z+gradient.w);
  q.xy+=warp*vec2(.012,.037);
  // As drier air arrives, the nearest lip is raised and frays before
  // the distant bank clears. Both light and eye marches use this lift.
  float bottom=1.-smoothstep(.157,.411,p.y);
  q.y+=gradient.y*(.46+1.97*z)-closing*(.043+bottom*(.009-.049*z+.021*warp.x));
  q.y+=gradient.z*(.49-z)+.009*sin(21.*z+8.7*p.x+.239*clockWind);
  q.x+=.005*sin(.283*clockWind+13.71*z);
  return q;
}
`;

// The four volume integrals are premultiplied by optical extinction.
// A rising thermal moves the lower and upper portions at different speeds.
export const convection=/*glsl*/`
uniform sampler2D veils,thermalMap,shelfMap,thermalPast,shelfPast;
uniform vec2 skyDomain,volumeReady,cloudLag;
uniform vec4 cloudHistory;
${cloudPosition}

float bankX(float x){return mod(x+1.157,2.314)-1.157;}
vec2 valleySlope(vec2 p){
  return p+(cameraPosition.xy-vec2(0.,1.12)+p*cameraPosition.z)/193.;
}

vec4 billow(vec2 q,float moisture){
  q.x=bankX(q.x);
  vec4 m=texture2D(clouds,atlas(q));
  float cover=1.-smoothstep(1.096,1.148,abs(q.x));
  // Changing the optical path primarily affects the translucent shell.
  // Solid centres remain opaque even when the surrounding mist evaporates.
  float density=clamp(moisture,-.89,1.72);
  float change=1.+density*(1.-m.g)/(1.+density*m.g);
  return m*(cover*change);
}

vec4 stratify(vec2 p,float dusk,out float haze,out float aureole){
  haze=0.;
  aureole=0.;
  if(p.y<.09){
    vec2 veil=vec2(.5+atan((p.x-.21*sin(.003*time))/.63)/2.18,p.y/.09);
    haze=texture2D(veils,clamp(veil,.001,.999)).r;
  }
  if(p.y>.383||p.y<.001)return vec4(0.);
  // Behind the open air below the rising cells, a much more distant
  // field of low cumuli nearly dissolves into the moist horizon.
  vec4 distanceBank=vec4(0.);
  if(p.y<.091){
    vec2 farRay=valleySlope(p);
    vec2 sheet=vec2(.809+.923*farRay.x-.00112*time,farRay.y*2.17);
    sheet+=turbulence(sheet*vec2(12.,19.)-.011*time)*vec2(.018,.012);
    distanceBank=billow(sheet,.07)*.135*smoothstep(.006,.021,p.y)*(1.-smoothstep(.039,.076,p.y));
    distanceBank.ra+=vec2(.163,.095)*distanceBank.g;
  }
  vec2 air,plume,fold,fray;
  vec2 q=thermalCoords(p,time,air,plume,fold,fray);
  vec2 live=(p-vec2(cloudLag.x,0.)+.00052*fray+.00024*fold)/skyDomain+vec2(.5,0.);
  float moisture=.59*air.y+.58*plume.x+.31*fold.y+.23*fray.x;
  vec4 head=volumeReady.x>.5?textureLod(thermalMap,live,.219):billow(q,moisture);
  vec2 old=live-vec2(cloudHistory.x,0.);
  if(volumeReady.x>.5){
    if(cloudHistory.z<.999)head=mix(textureLod(thermalPast,old,.219),head,cloudHistory.z);
    float density=clamp(moisture,-.57,.73);
    head*=1.+density*(1.-head.g)/(1.+density*head.g);
  }
  q.x=bankX(q.x);
  // A photon scattered into the viewing ray may have entered the cloud
  // through a neighbouring lobe. Blur the illumination more than the
  // extinction, preserving the ragged edge without drawing a white rim.
  vec4 broad=volumeReady.x>.5?textureLod(thermalMap,live,2.27):textureLod(clouds,atlas(q),3.14);
  if(cloudHistory.z<.999)broad=mix(textureLod(thermalPast,old,2.27),broad,cloudHistory.z);
  vec4 scatter=volumeReady.x>.5?textureLod(thermalMap,live,4.11):textureLod(clouds,atlas(q),5.46);
  if(cloudHistory.z<.999)scatter=mix(textureLod(thermalPast,old,4.11),scatter,cloudHistory.z);
  aureole=mix(.83*scatter.r+.17*scatter.g,.79*scatter.a+.21*broad.a,dusk)*(1.-head.g*.86);
  ${cinema?`
  // Distinguish a bright, thin rim from a shaded, dense cloud wall.
  // Use the local integral and neighbouring optical columns, so the
  // light rolls over the lobes as they advect rather than tracing edges.
  float cap=clamp((head.r-.56*broad.r)*1.71,0.,1.);
  float base=clamp(scatter.g-.55*scatter.r,0.,1.);
  float shallow=1.-smoothstep(.041,.112,p.y);
  float exposure=1.-dusk;
  head.b*=1.-(.17*base+.16*shallow)*exposure;
  head.r+=exposure*(.152*cap*(1.-head.g*.37)-.147*base*head.r);
  aureole+=.59*scatter.r*(1.-head.g)*exposure;
  `:''}
  head.rba=mix(head.rba,broad.rba*head.g/max(.018,broad.g),vec3(.128,.238,.183));
  head.g=mix(head.g,broad.g,.035);
  head*=smoothstep(.008,.038,p.y)*(1.-smoothstep(.349,.382,p.y));
  return head+(1.-head.g)*distanceBank;
}

vec3 daylight(vec3 sky,vec4 m){
  vec3 radiance=vec3(.328,.411,.481)*m.g+vec3(.314,.311,.294)*m.b;
  radiance+=vec3(.548,.444,.301)*m.r;
  ${cinema?`
  radiance=vec3(.285,.389,.497)*m.g+vec3(.406,.391,.338)*m.b;
  radiance+=vec3(.624,.485,.344)*m.r;
  `:''}
  return sky+(radiance-m.g*sky);
}
`;
