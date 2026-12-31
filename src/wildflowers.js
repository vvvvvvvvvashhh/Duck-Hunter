import * as T from 'three';
import {clamp,fovSpan,mix,ramp} from './math.js';
import {growWildflowers} from './wildflowerHeads.js';
import {createFlowerFlights} from './wildflowerFlight.js';

// The positions are the resting tips, measured in the uncropped field of
// view. Recompose on resize only. The long lens and follow camera should
// move past the flowers, not drag them along the edge of the screen.
function meadow(){
  const plants=[];
  function plant(kind,wide,narrow,depth,h,x,z,size,flex,axis){
    plants.push({kind,wide,narrow,depth,h,x,z,size,flex,axis,
      ax:0,az:0,vx:0,vz:0,phase:plants.length*2.39996});
  }
  // One loose stand of corn poppies, a hanging bud and a young cup.
  plant('poppy',.191,.12,3.29,.678,.018,.067,.058,.68,[.59,.84,.37,0]);
  plant('poppy',.158,.047,3.16,.557,-.097,.058,.042,.63,[-.62,.74,.39,.32]);
  plant('poppy',.235,.219,3.27,.521,.139,-.039,.039,.67,[.42,.8,-.08,.79]);
  plant('bud',.221,.186,3.175,.653,.077,.032,.013,.82);
  // Queen Anne's lace is kept clear of the butterfly's purple scabious.
  plant('lace',.88,.896,3.13,.611,-.013,.12,.069,.65,[-.19,.93,.36]);
  plant('lace',.912,.969,3.19,.492,.126,.036,.047,.69,[.22,.94,.16]);
  plant('lace',.709,.715,3.28,.526,-.155,.077,.044,.72,[-.31,.92,.29]);
  // A few open panicles among the sedges. The nearer, bearded spikes
  // and a broken dandelion clock soften as the camera follows the dog.
  plant('oat',.045,.013,3.63,.871,-.057,-.05,1.09,1.04);
  plant('oat',.071,.026,3.52,.76,.061,.027,.84,.93);
  plant('oat',.235,.239,3.39,.761,.232,.074,.96,1.01);
  plant('oat',.768,.774,3.57,.702,-.173,.046,.9,.98);
  plant('oat',.942,.96,4.03,.876,-.064,.116,.97,.94);
  plant('oat',.972,.994,3.91,.901,.186,-.083,1.07,1.08);
  plant('barley',.078,.002,2.73,.651,-.183,.22,.88,.84);
  plant('barley',.792,.83,2.62,.684,.148,.29,1.04,.89);
  plant('clock',.316,.291,2.823,.573,.068,.134,.03,.74);
  return plants;
}

// Circular bending keeps the stem's length. Transport the attached
// section on the tangent so the papery blossom never stretches or tears.
const vertexShader=/* glsl */`
  uniform vec4 roots[STEMS],motion[STEMS];
  uniform vec4 origins[PETALS],petalsAt[PETALS],spins[PETALS],folds[PETALS];
  uniform float recovery[PETALS];
  uniform vec4 climate,clockCentre;
  attribute vec2 station;
  attribute vec3 part;
  centroid varying vec3 pigment,vNormal,skin,eye;
  vec3 transport(vec3 p,vec2 a,float sn,float cs){
    float d=dot(a,p.xz);
    return p+vec3(a.x*(sn*p.y-cs*d),-sn*d-cs*dot(a,a)*p.y,a.y*(sn*p.y-cs*d));
  }
  vec3 turn(vec4 q,vec3 v){
    return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
  }
  void main(){
    int i=int(station.x);
    vec4 root=roots[i],sway=motion[i];
    float h=station.y,t=h*root.z;
    // A heavy brush also tips the stalk at its foot. This moves the
    // lower branches out from under the shoulder before the tip springs up.
    vec2 base=sway.xy*(.33*smoothstep(.47,1.76,dot(sway.xy,sway.xy)));
    vec2 a=(sway.xy-base)*t;
    float b=dot(a,a);
    // sin(x)/x and (1-cos(x))/(x*x), finite when a stem is upright.
    float sn=1.-b*(.16666667-b*(.00833333-b*.000198413));
    float cs=.5-b*(.04166667-b*(.00138889-b*.000024802));
    vec3 p=position-vec3(0.,h,0.);
    float twist=sway.z*t*t;
    float snTw=twist*(1.-twist*twist*.166667);
    float csTw=1.-twist*twist*(.5-.041667*twist*twist);
    mat2 tilt=mat2(csTw,snTw,-snTw,csTw);
    vec3 n=normal;
    if(i<PETALS && part.x>.5 && part.x<1.5){
      // Relieved of the pressure at their overlapping edges, the two
      // adjacent petals relax slightly into the gap left by the lost one.
      float j=mod(floor((part.x-1.)/.041+.5),4.);
      float side=i==0?(j==2.?1.:j==0.?-1.:0.):(j==3.?1.:j==1.?-1.:0.);
      float arc=side*max(0.,recovery[i])*(.18+.31*smoothstep(-.71,.92,side*part.y))*part.z;
      vec4 relax=vec4(folds[i].xyz*sin(.5*arc),cos(.5*arc));
      vec3 local=position-origins[i].xyz;
      p+=turn(relax,local)-local;
      n=turn(relax,n);
    }
    if(part.x==3.){
      vec3 offset=position-clockCentre.xyz;
      float weight=climate.z*(.46+.54*climate.w)*smoothstep(.39,1.,length(offset)*clockCentre.w);
      p-=weight*(.124*offset+vec3(0.,.0031,0.));
    }
    p.xz=tilt*p.xz;
    n.xz=tilt*n.xz;
    bool loose=part.x>4.5;
    if(loose||(part.x>.5&&part.x<1.5)){
      float rim=part.z*part.z*part.z;
      p+=n*(.0028*sway.w*rim*part.y*(1.-.57*climate.z));
      p.y-=rim*.0052*climate.z;
    }
    p=transport(p,a,sn,cs)+vec3(cs*a.x*h,sn*h,cs*a.y*h);
    vNormal=transport(n,a,sn,cs);
    float q=dot(base,base);
    if(q>0.){
      float s=1.-q*(.16666667-.00833333*q);
      float c=.5-q*(.04166667-.00138889*q);
      p=transport(p,base,s,c);
      vNormal=transport(vNormal,base,s,c);
    }
    p.xz+=root.xy;
    skin=part;
    if(loose){
      int j=int(part.x-5.);
      vec4 at=petalsAt[j];
      skin.x=1.238+.141*float(j);
      if(at.w>=0.){
        // The same petal, now folded around its midrib and tumbling.
        vec4 fold=folds[j];
        vec3 flap=position-origins[j].xyz;
        float u=part.y,v=part.z;
        flap+=fold.xyz*origins[j].w*fold.w*v*(.62*u*u+.34*v-.28);
        vec3 local=normalize(normal-fold.w*(.39*u*u+.46*v-.16)*flap/origins[j].w);
        float attached=at.w<1.?smoothstep(.82,.992,at.w):max(0.,-recovery[j]);
        vNormal=mix(turn(spins[j],local),vNormal,attached);
        p=mix(turn(spins[j],flap*at.w)+at.xyz,p,attached);
      }
    }
    eye=normalize(cameraPosition-p);
    // The frontmost stems see more daylight than those under the grass.
    float open=smoothstep(.19+.107*root.w,.54+.136*root.w,p.y);
    pigment=color*(.142+.858*open);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

const fragmentShader=/* glsl */`
  centroid varying vec3 pigment,vNormal,skin,eye;
  uniform vec4 climate,skyLight;
  uniform vec3 keyDirection;
  uniform float time;
  vec3 dew(vec3 c,vec2 q,vec3 light){
    float d=dot(q,q);
    float aa=clamp(fwidth(d)*.76,.047,1.5);
    float mask=1.-smoothstep(.93-aa,1.+aa,d);
    vec2 glint=q-vec2(-.32,.49);
    float sky=max(0.,1.-dot(glint,glint)*5.13);
    float pool=max(0.,1.-3.1*abs(q.y+.47));
    vec3 water=c*(.67+.46*pool)+light*(.84*sky*sky+.091*pool)+vec3(.019,.034,.046);
    return mix(c,water,mask);
  }
  void main(){
    float gold=skyLight.x,wet=climate.z;
    vec3 sun=keyDirection;
    float direct=climate.x*(1.+.19*skyLight.y);
    vec3 warm=mix(vec3(1.,.904,.677),vec3(1.31,.727,.293),gold)*direct;
    vec3 cold=mix(vec3(.415,.477,.54),vec3(.29,.362,.502),gold)*(1.-.14*climate.y);
    vec3 n=vNormal*inversesqrt(max(.0001,dot(vNormal,vNormal)));
    if(dot(n,eye)<0.)n=-n;
    float l=dot(n,sun);
    float halfLight=max(0.,dot(n,normalize(sun+eye)));
    float spec=halfLight*halfLight;
    spec*=spec;spec*=spec;spec*=spec;
    float back=max(0.,-l),front=max(0.,l);
    vec3 rgb=pigment*(cold*(.69+.24*n.y)+warm*(front+.43*back));
    if(skin.x>.5 && skin.x<1.5){
      // Thin scarlet tissue transmits warm sunlight. The uneven basal
      // spots converge under the stamens. Radial veins fade at distance.
      float u=skin.y,t=skin.z;
      float vein=u*46.+1.73*sin(8.*u+t*2.)+t*4.;
      float ridge=1.-smoothstep(.55,3.4,fwidth(vein));
      float fold=.59+.11*sin(u*16.+t)+.49*smoothstep(.11,.76,t);
      float spot=smoothstep(.19,.383,t+.23*u*u+.021*sin(u*9.));
      vec3 red=pigment*(fold+.071*ridge*sin(vein));
      vec3 light=cold*vec3(.699,.524,.685)+warm*(vec3(1.09,1.25,1.08)*front+vec3(1.139,.693,.664)*back);
      rgb=mix(vec3(.029,.004,.013),red*light,spot);
      float rim=smoothstep(.85,1.,t);
      rgb+=vec3(.42,.111,.044)*warm*rim*(.25+abs(l))+.059*spec*warm*spot;
      if(wet>.015){
        float seed=fract(skin.x*11.723);
        float grain=fract(seed*5.348);
        vec2 uv=vec2(max(.32,t)*u*.934,t);
        vec3 light=warm+cold*.69;
        // Rain collects at the lip and rolls down a fold. Tiny drops
        // trapped in the crinkles outlast the shower.
        float rain=smoothstep(.04,.62,climate.w);
        float phase=fract(time*(.161+.147*grain)+seed);
        float slide=rain*smoothstep(.57,.956,phase);
        float fill=smoothstep(.036,.553,phase)*(1.-smoothstep(.89,.99,phase));
        float radius=(.026+.041*wet)*mix(.79+.43*seed,.37+.83*fill,rain);
        vec2 bead=vec2((.46*seed-.295)*(1.-.49*slide),.618+.208*seed-.326*slide);
        vec3 beaded=dew(rgb,(uv-bead)/radius,light);
        beaded=dew(beaded,(uv-vec2(.288-.17*seed,.864-.201*grain))/(.018+.039*wet*grain),light);
        beaded=dew(beaded,(uv-vec2(-.309+.137*grain,.821-.27*seed))/(.01+.018*wet*seed),light);
        rgb=mix(rgb,beaded,smoothstep(.04,.68,wet));
      }
    }else if(skin.x>1.5){
      float silk=skin.x>3.5?.43:skin.x>2.5?1.:0.;
      rgb+=pigment*warm*(.26+.27*silk+.21*back)+spec*warm*.16;
    }else{
      rgb+=.044*spec*warm;
    }
    float gloss=spec*spec;
    rgb*=1.-wet*.137-climate.y*.121;
    rgb+=wet*(warm+.86*cold)*(.328*gloss*gloss+.038*gloss);
    rgb+=skyLight.z*(.29*pigment+vec3(.045,.058,.076));
    gl_FragColor=vec4(rgb,1.);
    #include <colorspace_fragment>
  }`;

export function createWildflowers(scene){
  const plants=meadow();
  const roots=new Float32Array(4*plants.length),motion=new Float32Array(roots.length);
  const sockets={seeds:[],petals:[],tufts:[]};
  const geometry=growWildflowers(plants,sockets);
  const climate=new T.Vector4(1,0,0,0),skyLight=new T.Vector4(0,0,0,0);
  const uniforms={roots:{value:roots},motion:{value:motion},clockCentre:{value:sockets.clock},
    keyDirection:{value:new T.Vector3(-.73,.74,-.31).normalize()},climate:{value:climate},skyLight:{value:skyLight},time:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,defines:{STEMS:plants.length,PETALS:sockets.petals.length},vertexShader,fragmentShader,
    vertexColors:true,side:T.DoubleSide
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Poppies and wild carrot';
  mesh.frustumCulled=false;
  scene.add(mesh);
  const flights=createFlowerFlights(scene,plants,sockets,uniforms);
  let lastTime=-1,lastAspect=0;
  const impacts=[];
  function disturb(x,z,power=1){
    if(!Number.isFinite(x+z+power)||power<=0)return;
    if(impacts.length>=5){
      const i=impacts.findIndex(hit=>!hit.crown||hit.taken);
      impacts.splice(Math.max(i,0),1);
    }
    const crown=power>.77&&Math.abs(x-flights.crown.x)+Math.abs(z-flights.crown.z)<.146;
    impacts.push({x,z,power:clamp(power),age:0,crown});
  }
  function resize(aspect){
    const narrow=ramp(1.31,.47,aspect);
    for(let i=0;i<plants.length;i++){
      const s=plants[i],k=i*4;
      const u=mix(s.wide,s.narrow,narrow);
      roots[k]=(u-.5)*aspect*fovSpan*s.depth-s.x;
      roots[k+1]=-s.depth-s.z;
      roots[k+2]=1/s.h;
      roots[k+3]=ramp(2.82,3.59,s.depth);
    }
    lastAspect=aspect;
  }
  function update(t,dt,{dogX=0,dogZ=-4.05,wind=.55,aspect=1.78,
                       rise=0,carry=0,run=0,stride=0,vel=0,weather}={}){
    const rain=weather?.rain??0,wet=weather?.wet??0;
    uniforms.time.value=t;
    uniforms.keyDirection.value.set(weather?.sunX??-.73,weather?.sunY??.74,weather?.sunZ??-.31).normalize();
    climate.set(weather?.sun??1,weather?.overcast??0,wet,rain);
    skyLight.set(weather?.gold??0,weather?.sunbreak??0,weather?.flash??0,weather?.squall??0);
    const reset=lastTime<0||t<lastTime||t-lastTime>.17||aspect!==lastAspect||(!dt&&t!==lastTime);
    if(aspect!==lastAspect)resize(aspect);
    if(lastTime>=0&&(t<lastTime||t-lastTime>.43))impacts.length=0;
    const step=t===lastTime?0:clamp(dt||0,0,.07);
    lastTime=t;
    for(const hit of impacts)hit.age+=step;
    while(impacts.length&&impacts[0].age>.43)impacts.shift();
    const active=ramp(.046,.76,rise),carried=clamp(carry);
    // The running animal drives a bow wave through the bank before its
    // head appears. Open the nearest stems first, including the front row.
    const approach=carried*(.81+.19*ramp(-5.69,-5.258,dogZ));
    const perspective=dogX/dogZ;
    for(let i=0;i<plants.length;i++){
      const s=plants[i],k=4*i,x=roots[k],z=roots[k+1];
      // Match the pressure lobe in reeds.js. The heavier flower heads
      // respond later and at a lower frequency than slender oat stalks.
      const q=t-.161,wave=1.67*x-.87*z-2.49*q;
      const packet=ramp(-.47,1.17,Math.sin(wave)+.54*Math.sin(.505*wave+z-.49*q)
        +.22*Math.sin(.8*x+1.1*z-1.41*q));
      const curl=Math.sin(4.1*x+3.3*z-3.1*q);
      const flutter=Math.sin(7.7*q+s.phase+3.3*z);
      const lean=wind*s.flex*(.026+.212*packet+.044*curl+.018*flutter);
      let ax=2*lean,az=.39*ax+.08*wind*s.flex*Math.sin(wave+.7);
      // Heavy wet umbels nod. A short impulse from each drop excites the
      // same spring as a gust, at different intervals on neighbouring stems.
      if(wet+rain>.001){
        const heavy=s.kind==='lace'?1.22:s.kind==='poppy'?1.04:s.kind==='clock'?.76:.59;
        const phase=(t*(1.64+.591*Math.cos(s.phase))+i*.394)%1;
        const strike=phase<.137?rain*Math.sin(phase*22.93):0;
        const load=(.212*wet+.047*rain+.19*strike)*heavy;
        ax+=load*(s.x*2.3+.164*flutter);
        az+=load;
      }
      // A shoulder parts the stems along the dog's path. Test the tips
      // as well as the roots and leave space for the hanging bird.
      const sign=s.wide<.5?-1:1;
      const ahead=z-dogZ,dx=x-z*perspective;
      const tip=sign*(dx+s.x-s.z*perspective);
      const side=sign*(ax-az*perspective)*s.h*.49;
      const gap=Math.min(tip+side,sign*dx+.083);
      const near=ramp(-.43,.06,ahead)*ramp(1.55,.78,ahead);
      const broad=.21+.2*carried;
      const reach=Math.max(near*(active+.34*run*(1-active)),approach);
      const brush=reach*ramp(broad+.24,broad-.012,gap)*ramp(-1.22,-.51,tip);
      const paw=.5+.5*sign*Math.sin(stride);
      const part=clamp((broad+.073-gap)*2.44/s.h,0,1.61);
      ax+=sign*brush*(.091+part+.125*run*paw);
      az+=brush*(.263+.22*part+.027*Math.max(0,vel));
      for(const event of impacts){
        const u=x-event.x,v=(z-event.z)*.73;
        const d=Math.sqrt(.004+u*u+v*v);
        const phase=(event.age-.125*d)*7.8;
        if(phase<=0||phase>=1||d>1.76)continue;
        const pulse=event.power*Math.sin(phase*Math.PI)*ramp(1.76,.066,d)*(1-.52*brush);
        ax+=pulse*(u/d+.11*flutter);
        az+=pulse*(.78*v/d+.21);
      }
      if(reset){
        s.ax=ax;s.az=az;s.vx=s.vz=0;
      }else if(step>0){
        // Closed-form underdamped spring. The velocity survives a change
        // of direction and gives each branch its own settling time.
        const w=7.2+4.1*s.flex+1.6*Math.cos(s.phase),c=4.52+3.1*brush;
        const decay=Math.exp(-c*step),u=Math.cos(step*w),v=Math.sin(step*w)/w;
        const a=s.ax-ax,b=s.az-az,f=w*w+c*c;
        s.ax=ax+decay*(a*u+(s.vx+c*a)*v);
        s.az=az+decay*(b*u+(s.vz+c*b)*v);
        s.vx=decay*(s.vx*u-(f*a+c*s.vx)*v);
        s.vz=decay*(s.vz*u-(f*b+c*s.vz)*v);
      }
      const bend=Math.sqrt(s.ax*s.ax+s.az*s.az),excess=Math.max(0,bend-1.25);
      const limit=bend>1.25?(1.25+excess/Math.sqrt(1+4.3*excess*excess))/bend:1;
      motion[k]=s.ax*limit;
      motion[k+1]=s.az*limit;
      motion[k+2]=clamp(.048*wind*flutter+.063*packet*curl-.034*s.vx,-.41,.41);
      motion[k+3]=wind*flutter+.15*s.vx;
    }
    flights.update(t,step,wind,aspect,dogX,dogZ,rise,carried,run,impacts,weather?.gust);
  }
  resize(1.78);
  flights.update(0,0,.55,1.78,0,-4.05,0,0,0,impacts);
  return {update,disturb,crown:flights.crown,poppy:flights.poppy};
}
