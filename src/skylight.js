import * as T from 'three';
import {parcelGLSL} from './airmass.js';

const march=/*glsl*/`
varying vec2 uvFilm;
uniform mat4 inverseFilm;
uniform vec3 origin,sun;
uniform float stepCount,dither,gold;
uniform vec2 offset;
layout(location=1) out vec4 moments;
${parcelGLSL}

// RGB is premultiplied radiance, alpha is the total optical coverage.
// Sample each cone in the same fixed world used by the ground projector.
vec4 scatterVolume(vec3 ray,float entry,float exit,float jitter,out float depth,out float first){
  float through=1.,range=0.;
  first=820.;
  vec3 radiance=vec3(0.);
  // Space strata by height inside the deck, retaining finer intervals
  // below the inversion. Foreshortened high layers occupy less solid
  // angle and their accumulated radiance is strongly attenuated.
  float bank=smoothstep(.134,.899,storm);
  float count=floor(stepCount*(1.-.297*bank)+.5);
  float spacing=(exit-entry)/count;
  float spread=.352*bank*smoothstep(28.,74.,exit*ray.y);
  float interval=spacing*(1.-spread+spread/count);
  float next=entry;
  float growth=2.*spacing*spread/count;
  float cosine=max(0.,dot(ray,sun));
  float forward=.08+.22*pow(cosine,4.)+.73*pow(cosine,18.);
  float m=pow(smoothstep(.025,.937,storm),.78);
  vec3 ambient=mix(vec3(.164,.262,.378),vec3(.032,.052,.068),m);
  vec3 sky=mix(vec3(.262,.26,.255),vec3(.184,.231,.263),m);
  vec3 beam=mix(vec3(1.18,1.065,.94),vec3(.292,.318,.342),m);
  beam=mix(beam,vec3(1.37,.555,.246),gold);
  ambient=mix(ambient,vec3(.195,.105,.131),gold);
  for(int i=0;i<104;i++){
    if(float(i)>=count||through<.016)break;
    float dt=interval;
    float t=next+fract(jitter+float(i)*.381966)*dt;
    next+=interval;
    interval+=growth;
    vec3 p=origin+ray*t;
    float d=waterAt(p,true);
    if(d<.003)continue;
    float envelope=1.-smoothstep(490.,806.,t);
    float ext=1.-exp(-d*dt*.14*envelope);
    // Short, progressively wider samples toward the sun. A second,
    // soft return from above gives shadowed folds a sky-facing side.
    float a=waterAt(p+sun*3.48,d<.431&&storm<.36);
    float b=waterAt(p+sun*8.7,false);
    float f=waterAt(p+sun*18.8,false);
    float g=waterAt(p+sun*35.1,false);
    float zenith=waterAt(p+vec3(0.,8.,0.),false);
    float lightDepth=.298*d+.836*a+1.66*b+2.45*f+2.88*g;
    float l=exp(-1.143*lightDepth);
    float glow=exp(-.36*lightDepth);
    float height=smoothstep(17.,67.,p.y);
    vec3 skylight=ambient*(.54+.37*height+.21*(1.-zenith))+
      sky*(.32*height+.42*(1.-zenith))*(1.-.32*d);
    float contour=.38+.62*(1.-.72*a-.28*b);
    vec3 lighting=beam*((.82+forward)*l+.47*glow*contour+.077*glow);
    // Far fair-weather cells have a warm sunlit wall, blue light
    // leaking through the shadow and a denser, much darker underside.
    // Measure shielding on the solar path and the open arc above it.
    float fair=1.-smoothstep(.08,.72,m);
    float interior=smoothstep(.42,3.71,lightDepth)*(.68+.32*zenith);
    float openRim=(1.-smoothstep(.018,1.23,lightDepth))*smoothstep(.008,.29,d);
    skylight*=1.-fair*(.086+.48*interior+.21*(1.-height));
    float shield=smoothstep(.46,2.22,.72*b+1.24*f+.98*g);
    skylight+=vec3(.008,.021,.042)*fair*interior*(1.-.68*zenith);
    lighting*=1.+fair*(.094+.275*openRim-.328*interior-.098*shield);
    lighting*=.621+.316*smoothstep(.004,.207,d);
    // Return a little blue skylight across the inner terminator.
    lighting*=1.-.123*fair*smoothstep(.37,1.041,l)*smoothstep(.016,.13,d);
    skylight*=1.-.091*fair*shield*(1.-height);
    vec3 energy=skylight+lighting*(1.-.342*storm*(1.-height));
    // Rain-dark bellies catch low, reflected light from the horizon.
    // Retain the downwind edge even when the sun is fully occluded.
    float hollow=(1.-.72*zenith)*(1.-.62*a);
    float floorLight=.43+.68*height+.13*(1.-d)+.39*hollow;
    energy*=mix(1.,floorLight,m);
    energy+=hollow*vec3(.047,.063,.079)*m;
    // Distance to the actual scattering sample is used for aerial perspective.
    float haze=1.-exp(-max(0.,t-82.)*(.00161+.00193*m));
    vec3 fog=mix(vec3(.427,.679,.822),vec3(.131,.201,.278),m);
    fog=mix(fog,vec3(.848,.327,.157),gold);
    energy=mix(energy,fog,haze*(.896-.41*fair*(1.-.6*gold)));
    radiance+=through*ext*energy;
    range+=t*through*ext;
    through*=1.-ext;
    if(through<.808)first=min(t,first);
  }
  depth=range/max(.001,1.-through);
  return vec4(radiance,1.-through);
}
void main(){
  vec4 v=inverseFilm*vec4((uvFilm+offset)*2.-1.,1.,1.);
  vec3 ray=normalize(v.xyz);
  moments=vec4(1.,0.,1.,0.);
  if(ray.y<=.01){gl_FragColor=vec4(0.);return;}
  float base=mix(33.,12.,smoothstep(.0,.081,storm));
  float a=max(0.,(base-origin.y)/ray.y);
  float b=min(814.,(115.-origin.y)/ray.y);
  if(b<=a){gl_FragColor=vec4(0.);return;}
  // Scramble the sample along each ray. A new stratification is used
  // at each depth, so a flat cloud floor never traces a grid on film.
  uvec2 id=uvec2(gl_FragCoord.xy);
  uint seed=id.x*29137u+id.y*5741u;
  seed=(seed^(seed>>16u))*2246822519u;
  seed=(seed^(seed>>13u))*3266489917u;
  float xi=float(seed^(seed>>16u))*(1./4294967296.);
  float z,first;
  vec4 light=scatterVolume(ray,a,b,fract(xi+dither),z,first);
  float range=light.a<.02?.71*a+.29*b:z;
  float shelf=(1.-smoothstep(25.,54.,range*ray.y))*smoothstep(.005,.35,storm);
  moments=vec4(sqrt(range/820.),shelf,sqrt(first/820.),light.a);
  gl_FragColor=light;
}
`;

// Resolve subpixel samples at the game camera's angular resolution. The
// second attachment holds the scattering depth and shear, not lens depth.
// All pixels get a new observation, including during a slow change of sky.
const integrate=/*glsl*/`
varying vec2 uvFilm;
uniform vec3 origin,priorEye;
uniform mat4 inverseFilm,lastFilm;
uniform vec2 offset,footprint;
uniform float elapsed,history;
uniform sampler2D present,previous,momentMap;
void main(){
  vec2 st=clamp(uvFilm-offset,vec2(0.),vec2(1.));
  vec4 now=texture2D(present,st);
  if(history<.001||now.a<.002){
    gl_FragColor=now;
    return;
  }
  vec2 state=texture2D(momentMap,st).rg;
  vec3 ray=normalize((inverseFilm*vec4(uvFilm*2.-1.,1.,1.)).xyz);
  float range=820.*state.x*state.x;
  vec3 before=origin-priorEye+ray*range-
        mix(vec3(1.64,0.,.39),vec3(3.31,0.,-1.14),state.y)*elapsed;
  vec4 screen=lastFilm*vec4(before,0.);
  vec2 uv=screen.xy/max(.01,screen.w)*.5+.5;
  if(screen.w<=0.||min(uv.x,uv.y)<.002||max(uv.x,uv.y)>.998){
    gl_FragColor=now;
    return;
  }
  vec4 was=texture2D(previous,uv);
  // Reject disocclusion along a changing edge. Clamp the history using
  // the actual neighbourhood rather than blurring the newer silhouette.
  vec2 dx=vec2(footprint.x,0.),dy=vec2(0.,footprint.y);
  vec4 a=texture2D(present,st+dx),b=texture2D(present,st-dx);
  vec4 c=texture2D(present,st+dy),d=texture2D(present,st-dy);
  vec4 low=min(min(a,b),min(c,d)),high=max(max(a,b),max(c,d));
  vec4 margin=.42*(high-low)+vec4(.042,.043,.048,.068);
  float error=max(abs(now.a-was.a),abs(now.g-was.g)*.48);
  was=clamp(was,min(low,now)-margin,max(high,now)+margin);
  float k=history*(1.-.74*smoothstep(.19,.626,error));
  // Suppress isolated strata specks without widening a silhouette.
  float flatField=1.-smoothstep(.044,.261,max(high.a-low.a,high.g-low.g));
  vec4 sampleNow=mix(now,.25*(a+b+c+d),.324*flatField);
  gl_FragColor=max(vec4(0.),mix(sampleNow,was,k));
}
`;

export function createSkyMarch(renderer,shape,volume,u){
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const make=()=>new T.WebGLRenderTarget(4,4,{depthBuffer:false,
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType});
  let front=make(),back=make(),last=-99,seq=0,cover=0,lastFlow=0;
  const rayBank=new T.WebGLRenderTarget(4,4,{count:2,type:front.texture.type,depthBuffer:false});
  const moments=rayBank.textures[1];
  moments.type=T.UnsignedByteType;
  moments.format=T.RGBAFormat;
  u.cloudDepth={value:moments};
  moments.name='Cloud scattering distance and shear';
  const m={
    inverseFilm:{value:new T.Matrix4()},lastFilm:{value:new T.Matrix4()},
    origin:{value:new T.Vector3()},priorEye:{value:new T.Vector3()},
    sun:{value:new T.Vector3()},stepCount:{value:64},history:{value:0},
    offset:{value:new T.Vector2()},footprint:{value:new T.Vector2()},
    present:{value:rayBank.texture},momentMap:{value:moments},elapsed:{value:0},previous:{value:back.texture},dither:{value:0},gold:{value:0},
    parcel:{value:shape},volume:{value:volume},slot:{value:shape.userData.dryVein},
    seconds:{value:0},clockWind:{value:0},storm:{value:0},opening:{value:0}
  };
  const pane=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:m,toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 uvFilm; void main(){uvFilm=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:march
  }));
  pane.frustumCulled=false;
  // Keep the sampler count and the same water function. When the lower
  // deck is absent, omit its live registers from the inner march.
  const weather=pane.material,dry=new T.ShaderMaterial({
    defines:{DRY_DECK:1},uniforms:m,toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:weather.vertexShader,fragmentShader:march
  });
  const exposure=new T.Mesh(pane.geometry,new T.ShaderMaterial({
    uniforms:m,toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:pane.material.vertexShader,fragmentShader:integrate
  }));
  exposure.frustumCulled=false;
  const rotation=new T.Matrix4();
  const film=new T.Matrix4();
  return function project(t,w,camera,dims){
    const q=dims.quality;
    const fac=[.49,.34,.58,.74][q];
    const H=Math.min([550,326,676,894][q],Math.ceil(dims.outH*fac));
    const W=Math.ceil(H*camera.aspect);
    const reset=front.width!==W||front.height!==H;
    if(reset){front.setSize(W,H);back.setSize(W,H)}
    rotation.copy(camera.matrixWorldInverse).setPosition(0,0,0);
    film.multiplyMatrices(camera.projectionMatrix,rotation);
    m.inverseFilm.value.copy(film).invert();
    m.origin.value.copy(camera.position);
    m.sun.value.set(w.sunX,w.sunY,w.sunZ).normalize();
    m.history.value=reset||t<last||t-last>.16||Math.abs(cover-w.overcast)>.072?0:.708;
    const flow=w.cloudTime??t;
    const dt=t-last;
    const steady=m.history.value>0&&dt>0&&dt<.079;
    const rate=[.732,.669,.761,.794][q]-(w.overcast>.036?.142:0);
    const rw=Math.round(rate*W),rh=Math.round(rate*H);
    if(rayBank.width!==rw||rayBank.height!==rh)rayBank.setSize(rw,rh);
    m.elapsed.value=m.history.value>0?flow-lastFlow:0;
    m.history.value=steady?Math.min(.851,Math.pow(.821,dt*60))*(1-Math.min(.48,13*Math.abs(cover-w.overcast))):0;
    m.footprint.value.set(1/rw,1/rh);
    if(steady)m.offset.value.set(((seq*.754877666)%1-.5)*.934/rw,((seq*.56984029)%1-.5)*.934/rh);
    else m.offset.value.set(0,0);
    lastFlow=flow;
    m.seconds.value=t;
    m.clockWind.value=w.cloudTime??t;
    m.storm.value=w.overcast;
    m.opening.value=w.sunbreak;
    m.gold.value=w.gold;
    m.dither.value=(++seq*.6180339887)%1;
    m.stepCount.value=[47,31,61,82][q];
    m.previous.value=back.texture;
    const previous=renderer.getRenderTarget();
    pane.material=w.overcast>.002?weather:dry;
    const auto=renderer.autoClear;
    renderer.autoClear=false;
    renderer.setRenderTarget(rayBank);
    renderer.render(pane,ortho);
    renderer.setRenderTarget(front);
    renderer.render(exposure,ortho);
    renderer.autoClear=auto;
    renderer.setRenderTarget(previous);
    u.radiance.value=front.texture;
    m.lastFilm.value.copy(film);
    m.priorEye.value.copy(camera.position);
    [front,back]=[back,front];
    last=t;cover=w.overcast;
  };
}
