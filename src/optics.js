import * as T from 'three';
import {castGlsl,createFlightShade} from './flightShade.js';
import {createForeground,closeLayer} from './nearGrass.js';
import {filmStock} from './film.js';
import {airy} from './aerial.js';
import {refractFilm,createGlass} from './glass.js';
import {createAirVolume,recoverAir} from './airVolume.js';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {createSunlight,fullscreen,shapeSun} from './sunlight.js';

// Linear light through the exposed image, volumetric air and the lens.
const grading=/* glsl */`
uniform sampler2D negative,zMap,daylight;
uniform float time,focus,shutter,flare,grade,grain,wind,aspect,cine,strength,zoom;
uniform vec2 size;
uniform vec4 frame,skyLight;
uniform vec3 lightEvent;
uniform vec2 sunFilm;
varying vec2 v;
${castGlsl}
${cloudFieldGLSL}
${canopyGLSL}
${recoverAir}
${closeLayer}
uniform mat4 eyeToWorld;
${refractFilm}
${airy}
float noise(vec2 p){
  return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))+time*3.475));
}
const vec3 lum=vec3(.248,.678,.074);
const vec3 tint=vec3(1.,.724,.403);
vec3 stock(vec3 c){
  return mix(12.92*c,1.055*pow(max(c,.000001),vec3(.416666667))-.055,step(.0031308,c));
}
vec3 expose(vec3 c,float shadow){
  float y=dot(c,lum);
  c*=1.046;
  c=mix(vec3(y),c,1.049);
  // A little blue skylight in the shade, a warmer paper white in the sun.
  c=c*vec3(1.032,1.006,.979)+vec3(.00092,.0018,.00338)*shadow;
  c*=mix(.914,1.02,smoothstep(.007,.271,y));
  vec3 s=max(c-.669,0.);
  vec3 tone=min(c,vec3(.669))+s/(1.+s*2.94);
  float l=max(max(c.r,c.b),c.g);
  tone=mix(tone,vec3(.999,.978,.931),.192*smoothstep(1.05,2.43,l));
  return max(tone,vec3(.00021));
}
${filmStock}
vec3 bokeh(vec2 q,float radius,vec2 px,vec3 center,float grain,float invD){
  float a=grain*.29;
  vec2 axis=vec2(cos(a),sin(a));
  float scale=clamp(radius*.58,.82,8.1);
  float lod=max(.0,log2(scale*.51));
  vec3 sum=vec3(0.);
  float weight=0.;
  vec2 pupil=(q-.5)*vec2(aspect,1.);
  float catEye=min(.29,dot(pupil,pupil)*.348);
  vec2 normal=pupil/max(.001,length(pupil));
  float gap=1./focus-invD;
  mat2 twist=mat2(-.737369,.67549,-.67549,-.737369);
  int taps=fidelity>2.5?26:12;
  for(int i=0;i<26;i++){
    if(i>=taps)break;
    axis=twist*axis;
    vec2 ray=axis-normal*dot(axis,normal)*catEye;
    vec2 at=q+ray*px*radius*sqrt((.55+float(i))/float(taps));
    vec3 c=textureLod(daylight,at,lod).rgb;
    float w=1.+2.09*dot(c,lum);
    // Reject foreground samples on the far side of a sharp silhouette.
    // The near/far test is asymmetric, as in an occluded entrance pupil.
    if(gap>.037){
      float other=(1.-textureLod(zMap,at,0.).r)*19.996875+.003125;
      w*=1.-.99964*smoothstep(.18,.686,(other-invD)/gap);
      if(gap>.272){
        vec3 clean=textureLod(negative,at,0.).rgb;
        float bleed=abs(dot(c-clean,vec3(.686,-.54,-.146)));
        w*=1.-.979*smoothstep(.030,.135,bleed);
      }
    }
    sum+=c*w;weight+=w;
  }
  return mix(center,sum/max(.001,weight),smoothstep(1.16,3.8,radius));
}
// Weak, decentered internal reflections emerge with the lower sun.
// Project the image on the optical axis of the current camera crop.
vec3 ghosts(vec2 p, vec2 ray, float power){
  if(power<=.018)return vec3(0.);
  vec2 h=p+.476*ray;
  float d=dot(h,h);
  float aperture=(1.-smoothstep(.006,.087,d))*(1.-smoothstep(.007,.112,d));
  h=p+.219*ray;
  float x=dot(h,h);
  h=p+.852*ray;
  float l=dot(h,h);
  vec3 a=vec3(.020,.031,.013)*aperture;
  a+=vec3(.034,.010,.006)*(.21+.79*smoothstep(.001,.003,x))*(1.-smoothstep(.0038,.0058,x));
  a+=vec3(.033,.019,.008)*(1.-smoothstep(.005,.015,l));
  return a*power;
}
void main(){
  vec2 axis=(v-.5)*2.;
  float radial=dot(axis,axis);
  vec2 dx=1./size;
  float z=texture2D(zMap,v).x;
  float invDist=(1.-z)*20.+z*.003125;
  float sky=1.-smoothstep(.005,.031,invDist);
  float lens=clamp((zoom-1.)/1.49,0.,1.);
  // At the wide stop the dog's eyes and bird share the sharp zone.
  // Close foliage, however, can be less than a metre from the pupil.
  float closeUp=smoothstep(.315,.583,invDist)*(1.-lens);
  float strengthOfField=clamp(size.y*.00297,1.64,7.1)+size.y*(.0134*closeUp+.027*lens*lens+.018*cine);
  float offAxis=max(.0,abs(invDist-1./focus)-.005*lens-.012*cine);
  float coc=offAxis*strengthOfField;
  float spread=clamp(.061+coc,.063,1.61);
  vec2 c=frame.xy+(v-.5)*frame.zw;
  vec2 sensor=mirage(c,v,invDist);
  vec3 center;
  if(fidelity>2.5&&size.y>outputSize.y*1.11){
    vec2 a=.5*min(vec2(1.),size/outputSize-1.)*dx;
    vec2 b=a*vec2(-1.,1.);
    center=.25*(texture2D(negative,sensor+a).rgb+texture2D(negative,sensor-a).rgb+
       texture2D(negative,sensor+b).rgb+texture2D(negative,sensor-b).rgb);
  }else center=texture2D(negative,sensor).rgb;
  vec3 rgb=center;
  float n=noise(gl_FragCoord.xy);
  if((spread>.235 && sky<.99)||shutter>.02){
    vec2 a=dx*(spread+shutter*vec2(.51,2.25));
    vec2 b=a*vec2(.866,.5);
    vec3 sum=texture2D(negative,v+vec2(0.,a.y)).rgb+texture2D(negative,v-vec2(0.,a.y)).rgb+
      texture2D(negative,v+b).rgb+texture2D(negative,v-b).rgb+
      texture2D(negative,v+vec2(b.x,-b.y)).rgb+texture2D(negative,v-vec2(b.x,-b.y)).rgb;
    float weight=(fidelity>2.5?.524:.636)*smoothstep(.235,.817,spread+shutter);
    rgb=mix(center,sum*(1./6.),weight);
  }
  float soft=lens>.12||closeUp>.02?smoothstep(1.16,3.8,coc):0.;
  if(soft>.001)rgb=bokeh(v,min(coc,19.),dx,rgb,n,invDist);
  if(radial>.55&&soft<.94){
    vec2 fr=dx*axis*(.106+.13*radial)*(1.-soft);
    rgb.r+=.49*(texture2D(negative,v-fr).r-center.r);
    rgb.b+=.46*(texture2D(negative,v+fr).b-center.b);
  }
  float y=dot(rgb,lum);
  float ao=contacts(z,invDist,v,coc);
  rgb*=1.-vec3(1.04,1.,.94)*ao;
  float shade=1.-smoothstep(.08,.61,y);
  float edge=clamp(.016*radial+.039*radial*radial,0.,.23);
  vec4 energy=textureLod(daylight,v,.74);
  vec3 halation=textureLod(daylight,v,2.83).rgb;
  vec3 back=max(energy.rgb-rgb,0.);
  vec3 veil=max(halation-rgb,0.);
  // Restore mid-frequency texture without intensifying MSAA edge fringes.
  vec3 local=rgb-energy.rgb;
  float contrast=(1.-smoothstep(.296,.612,max(abs(local.r),max(abs(local.g),abs(local.b)))));
  rgb+=clamp(local,-.149,.149)*contrast*(.081+.042*cine+step(2.5,fidelity)*.078)*(1.-smoothstep(.4,1.69,coc));
  rgb=max(vec3(.0),rgb);
  float shallow=smoothstep(.147,.267,invDist);
  float distant=smoothstep(.035,.075,invDist)*(1.-smoothstep(.109,.18,invDist));

  float cloud=skyLight.x, rain=skyLight.y, amber=skyLight.z, sunbreak=skyLight.w;
  float bolt=lightEvent.x;
  float sunny=1.-.974*cloud;
  float nearby=smoothstep(.024,.075,invDist);
  float wet=lightEvent.z;
  vec2 sun=sunFilm;
  vec2 ray=vec2((c.x-sun.x)*aspect,c.y-sun.y);
  float distance2=dot(ray,ray);
  float sunHaze=exp(-4.81*distance2);
  vec3 participation=airAt(v,invDist);
  float beam=min(1.,participation.x*3.87);
  vec3 surface=(eyeToWorld*vec4(vec3((c-.5)*vec2(aspect,1.)*.72794047,-1.)/invDist,1.)).xyz;
  float peak=sin(.77*time+.36)+.72*cos(1.18*time-.8)+.24*sin(1.76*time+2.1);
  float cut=smoothstep(.062,.144,invDist);
  float key=strength*sunny*sunny*(.90+.62*sunbreak+.31*amber);

  vec3 light=mix(tint,vec3(1.12,.549,.175),amber);
  vec3 roll=vec3(1.,.812,.536);
  float passing=clamp(.76*sunbreak+.363*amber+.118,0.,1.);
  vec2 src=(sun-frame.xy)/frame.zw*vec2(aspect,1.);
  float solar=exp(-1.36*dot(src,src))*passing*key*(.69+.21*peak);
  float height=clamp(1.-abs(c.y-.437)*3.01,0.,1.);
  // Rain cools the shade and fills it with scattered skylight. The field
  // and the sky light themselves, so introduce this only on local surfaces.
  // Keep pigment under diffuse skylight. The volume already contributes
  // veiling light up to this surface, and the field lights itself.
  vec3 underCloud=rgb*vec3(1.085,1.116,1.072);
  rgb=mix(rgb,underCloud,cloud*nearby);
  float lit=smoothstep(.043,.334,y);
  rgb*=1.+amber*nearby*mix(vec3(-.107,-.156,.082),vec3(.073,-.04,-.217),lit);
  float arc=1.-.91*abs(c.x-(.5+.198*lightEvent.y));
  vec3 sheet=vec3(.63,.789,1.)*bolt*(.7+.30*arc);
  rgb+=sheet*(.026+.169*rgb+.085*height)*nearby;
  // The sun's apparent size changes with the lens. Blend reflected
  // radiance around small, hot leaf edges rather than outlining them.
  rgb*=.974+.006*peak+.007*wind;
  // Only physical casters can put a shadow on the near field. The
  // distant crop samples this same irradiance in its own material.
  float glade=.64,leaf=0.;
  if(invDist>.109&&cloud<.965){
    glade=cloudDirect(surface);
    leaf=canopyShade(surface,2.14);
    float diffuse=(.87-.26*rain)*(.76+.24*shallow);
    float sunlit=glade*(1.-leaf);
    vec3 ratio=mix(vec3(.595,.678,.797),vec3(1.084,1.059,1.014),sunlit);
    rgb*=mix(vec3(1.),ratio,sunny*diffuse*(1.-.52*soft));
  }
  float passage=0.;
  if(invDist>.042&&soft<.97&&birds[0].w+birds[1].w>.001){
    passage=flyover(surface)*(1.-soft)*sunny*(1.-leaf*.643);
    rgb*=1.-passage*vec3(.619,.527,.412);
  }
  // The bright edge of a blade transmits sunlight. Retain dark stems
  // and fine veins underneath it, and suppress any fill in a bird shadow.
  float meadow=1.-smoothstep(.361,.485,c.y);
  float tender=smoothstep(.011,.096,rgb.g-rgb.b)*smoothstep(.004,.103,y);
  float fleck=smoothstep(.013,.167,dot(local,lum));
  float tip=meadow*mix(.26,1.,cut)*(.39*tender+.68*fleck+.32*lit);
  float glint=key*(.043+.28*glade+.61*beam)*(1.-.88*leaf)*(1.-passage)*(1.-.59*soft);
  rgb+=glint*tip*light*(.058+.71*rgb)*(1.-.62*smoothstep(.46,.89,y));
  rgb+=(.078+.074*wet)*(1.-soft)*back*smoothstep(.217,.731,dot(energy.rgb,lum));
  rgb+=veil*(1.-soft)*(.017+.072*smoothstep(.21,.65,dot(halation,lum)))*vec3(1.,.904,.765);
  // Sunlight, the broad sky and extinction are integrated along the
  // same line of sight. Occluders interrupt the integral in world space.
  vec3 sunlight=mix(vec3(1.26,1.016,.613),vec3(1.37,.688,.265),amber);
  vec3 diffuse=mix(vec3(.154,.242,.331),vec3(.133,.222,.331),rain);
  diffuse=mix(diffuse,vec3(.395,.202,.173),amber);
  vec3 inscatter=participation.r*sunlight*strength+participation.g*diffuse;
  inscatter+=participation.b*vec3(.053,.084,.128)*(1.+bolt*1.47);
  // Strongly illuminated surfaces already reflect the source; avoid
  // bleaching a bright cloud twice. Keep the shafts warm in the shade.
  float shoulder=smoothstep(.29,.83,dot(rgb,lum));
  // Sunlit vapour has much less contrast against a bright sky than
  // against the shaded side of the hill.
  inscatter*=1.-.251*shoulder;
  // Preserve the lit paths. Rain closer to the ground has a lower
  // diffuse return than the sky, especially within the first few metres.
  inscatter*=1.-(.10+.21*cloud)*nearby*(1.-.81*beam);
  rgb=rgb*(1.-min(.86,participation.b))+inscatter;
  rgb+=light*sunHaze*key*.026*(1.-shallow);
  float point=(1.-soft)*diffraction(v,dx,invDist,y);
  rgb+=light*point*(.152+.17*wet);
  rgb+=ghosts((v-.5)*vec2(aspect,1.),src,solar);
  rgb+=roll*solar*.069*exp(-2.131*distance2);

  rgb+=vec3(.0016,.002,.0031)*distant*(.31+beam);
  float deep=1.-smoothstep(.005,.148,y);
  rgb*=1.-deep*mix(.121,.203,distant);
  float backdrop=smoothstep(.016,.097,1./focus-invDist);
  rgb*=1.-(.247*backdrop+.019)*cine;
  rgb=inTheGrass(rgb,v,c,invDist);
  rgb*=1.-edge*grade;
  rgb+=flare*vec3(.34,.139,.044)*exp(-1.36*dot(axis-vec2(.0,.77),axis-vec2(.0,.77)));
  rgb=printLight(rgb,v,y,rain,amber,beam*key,soft);
  rgb=wetGlass(rgb,v,cloud,amber);
  rgb=mix(stock(max(rgb,0.)),develop(max(rgb,0.),shade),grade);
  float gr=n+.59*noise(gl_FragCoord.yx+5.891)-.795;
  float textureWeight=film>3.5?1.28:(fidelity>2.5?.38:.79);
  rgb+=gr*grain*textureWeight*(.0071+.0092*(1.-rgb.g));
  gl_FragColor=vec4(rgb,1.);
}
`;
export function createLens(renderer,camera){
  const device=renderer.getContext();
  const solar=new T.Vector3();
  const canHDR=renderer.extensions.has('EXT_color_buffer_float');
  const maxDim=Math.min(device.getParameter(device.MAX_RENDERBUFFER_SIZE),device.getParameter(device.MAX_TEXTURE_SIZE),8192);
  function supported(format){
    const values=device.getInternalformatParameter(device.RENDERBUFFER,format,device.SAMPLES);
    return Math.max(0,...Array.from(values||[]).filter(v=>v<=4));
  }
  const msaa=Math.min(supported(device.SRGB8_ALPHA8),supported(device.DEPTH_COMPONENT24));
  const hdrMSAA=canHDR?Math.min(msaa,supported(device.RGBA16F)):0;
  // Query the actual colour/depth pair. Some implementations support
  // four samples but do not expose the two-sample storage mode.
  const pairAA=canHDR&&hdrMSAA>=2&&[device.RGBA16F,device.DEPTH_COMPONENT24].every(format=>
    Array.from(device.getInternalformatParameter(device.RENDERBUFFER,format,device.SAMPLES)||[]).includes(2));
  let target=null,lastUltra=false;
  const uniforms={film:{value:1},outputSize:{value:new T.Vector2(1,1)},negative:{value:null},zMap:{value:null},time:{value:0},size:{value:new T.Vector2()},
    skyLight:{value:new T.Vector4()},lightEvent:{value:new T.Vector3()},sunFilm:{value:new T.Vector2()},
    eyeToWorld:{value:camera.matrixWorld},
    wind:{value:.5},zoom:{value:1},frame:{value:new T.Vector4()},strength:{value:1},daylight:{value:null},
    fidelity:{value:1},cine:{value:0},aspect:{value:1},focus:{value:5.25},shutter:{value:0},grade:{value:1},grain:{value:1},flare:{value:0}};
  const quad=new T.PlaneGeometry(2,2);
  const glass=createGlass(renderer,quad,uniforms);
  const cast=createFlightShade(renderer,uniforms);
  const shape=shapeSun(camera,uniforms);
  const sun=createSunlight(renderer,quad,uniforms);
  const medium=createAirVolume(renderer,quad,uniforms,fullscreen);
  const front=createForeground(renderer,camera,uniforms);
  const screen=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms,vertexShader:fullscreen,
    fragmentShader:grading,depthTest:false,depthWrite:false,toneMapped:false
  }));
  screen.frustumCulled=false;
  const fbCam=new T.OrthographicCamera(-1,1,1,-1,0,1);
  function resize(w,h,samples=4,hdr=false,ultra=false,outW=w,outH=h){
    uniforms.outputSize.value.set(outW,outH);
    hdr=hdr&&canHDR;
    samples=Math.min(device.getParameter(device.MAX_SAMPLES),samples);
    if(lastUltra===ultra&&target&&target.samples===samples&&target.width===w&&target.height===h&&hdr===(target.texture.type===T.HalfFloatType))return;
    lastUltra=ultra;
    target?.dispose();
    target=new T.WebGLRenderTarget(w,h,{
      samples,depthBuffer:true,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType),
      type:hdr?T.HalfFloatType:T.UnsignedByteType,
      colorSpace:hdr?T.LinearSRGBColorSpace:T.SRGBColorSpace,
      minFilter:T.LinearFilter,magFilter:T.LinearFilter
    });
    uniforms.fidelity.value=ultra?3:hdr?2:samples?1:0;
    sun.resize(w,h,!samples&&!ultra,ultra);
    medium.resize(w,h,!samples&&!ultra,ultra,hdr);
    glass.resize(w,h,!samples&&!ultra);
    front.resize(outW,outH,!samples&&!ultra,ultra);
    uniforms.size.value.set(w,h);
    uniforms.negative.value=target.texture;
    uniforms.zMap.value=target.depthTexture;
  }
  function render(scene,time,{film=1,focus=5.25,shutter=0,flare=0,grain=1,grade=1,wind=.55,zoom=1,cine=0,strength=1,weather={}}={}){
    if(!target)resize(renderer.domElement.width,renderer.domElement.height);
    uniforms.time.value=time;
    uniforms.film.value=film;
    uniforms.focus.value=focus;
    uniforms.wind.value=wind;
    uniforms.aspect.value=camera.aspect;
    uniforms.zoom.value=zoom;
    const {overcast=0,rain=0,gold=0,sunbreak=0,flash=0,flashSide=1,wet=0}=weather;
    // Project the incident direction through the uncropped lens. A
    // back-to-sun viewer can see a rainbow but not a flare from the sun.
    const p=solar.set(weather.sunX??-.73,weather.sunY??.74,weather.sunZ??-.31).transformDirection(camera.matrixWorldInverse);
    const inv=p.z<-.008?-1/(.72794047*p.z):0;
    if(inv>0)uniforms.sunFilm.value.set(.5+p.x*inv/camera.aspect,.5+p.y*inv);
    else uniforms.sunFilm.value.set(-50,-50);
    uniforms.skyLight.value.set(overcast,rain,gold,sunbreak);
    uniforms.lightEvent.value.set(flash,flashSide,wet);
    uniforms.strength.value=strength;
    uniforms.cine.value=cine;
    const f=camera.view;
    if(!f?.enabled)uniforms.frame.value.set(.5,.5,1,1);
    else uniforms.frame.value.set((f.offsetX+.5*f.width)/f.fullWidth,1-(f.offsetY+.5*f.height)/f.fullHeight,f.width/f.fullWidth,f.height/f.fullHeight);
    uniforms.shutter.value=shutter;
    uniforms.flare.value=flare;
    uniforms.grade.value=grade;
    uniforms.grain.value=grain;
    shape(time,wind,weather);
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    sun.render();
    medium.draw(weather);
    front.draw(time,focus,zoom,shutter);
    glass.draw(weather.skyTime??time,weather,shutter);
    renderer.setRenderTarget(null);
    renderer.render(screen,fbCam);
  }
  function print(film){
    uniforms.film.value=film;
    renderer.setRenderTarget(null);
    renderer.render(screen,fbCam);
  }
  function prepare(){
    const rt=renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    renderer.compile(screen,fbCam);
    renderer.setRenderTarget(rt);
    sun.compile();medium.compile();glass.compile();front.compile();
  }
  async function prime(scene,actors){
    const old=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    const compileProm=renderer.compileAsync(scene,camera);
    renderer.setRenderTarget(old);
    await compileProm;
    // Some drivers defer the final native pipeline link until actual
    // indexed draws. A small scissor covers the nonvisible variants too.
    const restore=[];
    scene.traverse(o=>{
      if(!o.visible&&o.name!=='Flight exposure'){
        restore.push(o); o.visible=true;
      }
    });
    target.scissor.set(0,0,20,20);
    target.scissorTest=true;
    renderer.setRenderTarget(target);
    try{
      renderer.render(scene,camera);
      for(const actor of actors)renderer.render(actor.group,camera);
      cast.prime(actors);
      // ANGLE may defer the first single-sample rasterizer pipeline until
      // a draw. Warm the alternate coverage mode before the meadow opens,
      // so an automatic reduction does not stall an ongoing chase.
      const coverage=new T.WebGLRenderTarget(12,12,{
        colorSpace:T.SRGBColorSpace,samples:target.samples?0:Math.min(4,device.getParameter(device.MAX_SAMPLES))
      });
      try{
        renderer.setRenderTarget(coverage);
        renderer.render(scene,camera);
      }finally{coverage.dispose()}
    }finally{
      for(const o of restore)o.visible=false;
      target.scissorTest=false;
      target.scissor.set(0,0,target.width,target.height);
      renderer.setRenderTarget(old);
    }
  }
  return {front,medium,print,render,resize,prepare,prime,cast,canHDR,hdrMSAA,pairAA,msaa,maxDim,wipe:glass.wipe,splash:glass.splash,dropCount:glass.count};
}
