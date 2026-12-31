import * as T from 'three';
import {clamp,ramp,TAU,random} from './math.js';
import {airFlow} from './fieldGust.js';
import {upland} from './fieldSlope.js';
import {hub,yaw,millScale} from './fieldSkyMill.js';

// The mill and its outbuildings are seen over a shoulder of the crop.
// Build the limewashed tower, cap, stock, lattice and stretched cloth as
// one small mesh. Only vertices on the windshaft turn.
const distance=138.5;
const sin=Math.sin,cos=Math.cos;
function buildings(){
  const points=[],tints=[],motion=[],r=random(77132),patina=random(829);
  let spin=0;
  // Surface finishes share the one building draw. Keep fine trim on a
  // separate random stream, preserving the layout of the thorn hedges.
  const wall=1,tile=2,glass=3,hedgerow=4,cloth=5,metal=6;
  function tri(a,b,c,tone,k=1,finish=0,extra=false){
    points.push(...a,...b,...c);
    for(let j=0;j<3;j++){
      const m=(Array.isArray(k)?k[j]:k)*(.963+.066*(extra?patina():r()));
      tints.push(...tone.map(x=>x*m/255));
      motion.push(spin,finish);
    }
  }
  function quad(a,b,c,d,tone,k,finish,extra){
    tri(a,b,c,tone,k,finish,extra);tri(a,c,d,tone,k,finish,extra);
  }
  const brick=[162,81,53],lime=[229,211,175],oak=[78,57,44],dark=[51,39,32],trim=[191,153,94];
  const polar=(y,rad,a)=>[rad*sin(a),y,rad*cos(a)];
  function ring(y,b,h,t,tone,k=1){
    const n=24;
    for(let i=0;i<n;i++){
      const a=TAU*i/n,beta=a+TAU/n;
      const base=.57+.018*r();
      const left=k*(base+.454*Math.max(0.,cos(a+.79)));
      const right=k*(base+.454*Math.max(0.,cos(beta+.79)));
      const finish=tone===lime?wall:tone===brick?tile:0;
      const l=polar(y,b,a),m=polar(y,b,beta),u=polar(h,t,beta),v=polar(h,t,a);
      tri(l,m,u,tone,[left,right,right],finish);
      tri(l,u,v,tone,[left,right,left],finish);
    }
  }
  ring(-.65,1.69,.48,1.54,oak);
  ring(.48,1.54,3.81,.972,lime);
  ring(3.81,1.05,3.91,1.06,dark);
  ring(3.91,.961,4.27,.929,lime,.73);
  ring(4.27,1.18,4.43,1.21,dark);
  ring(4.43,1.21,4.72,.98,brick);
  ring(4.72,.98,4.95,.721,brick,1.07);
  ring(4.95,.721,5.14,.303,brick,1.12);
  ring(5.14,.32,5.27,.03,oak);
  // A timber door with a lintel, and small windows all around the tower.
  for(let i=0;i<7;i++){
    const a=-.31+i*TAU/7;
    const door=i===0;
    function inset(y,h,w,col,proj,finish=0,extra=false){
      const b=1.626-.168*y+proj,t=b-.168*h;
      quad(polar(y,b,a-w/b),polar(y,b,a+w/b),polar(y+h,t,a+w/t),polar(y+h,t,a-w/t),col,1,finish,extra);
    }
    inset(door?.28:.97,door?1.13:.406,door?.323:.174,dark,.058,door?0:glass);
    inset(1.386,.074,door?.391:.203,oak,.064);
    inset(2.71,.533,.174,dark,.041,glass);
    inset(2.62,.101,.224,trim,.052);
    inset(2.71,.533,.018,trim,.063,0,true);
    inset(2.976,.029,.177,trim,.063,0,true);
    inset(3.239,.063,.208,oak,.056,0,true);
    if(!door)inset(.97,.406,.018,trim,.071,0,true);
  }
  // The windshaft carries a broad iron nave and four oak stocks. Slats on
  // the outer portion of each sail stand proud of the pale weathered cloth.
  spin=1;
  for(let j=0;j<4;j++){
    const a=j*Math.PI*.5;
    const point=(u,v,z)=>[u*cos(a)-v*sin(a),v*cos(a)+u*sin(a),z];
    function strip(v,w,x,y,b,c,z,col,k,finish){
      quad(point(x,v,z),point(y,v,z),point(c,w,z),point(b,w,z),col,k,finish);
    }
    strip(-.183,.183,-.181,.181,-.182,.182,1.97,oak);
    strip(.091,3.57,-.082,.092,-.064,.061,1.884,dark);
    strip(1.027,3.53,.003,.429,.0,.602,1.81,[232,209,166],.954,cloth);
    strip(1.91,3.48,.124,.421,.137,.563,1.836,[248,235,196],1,cloth);
    strip(.89,3.611,.388,.439,.567,.632,1.872,oak);
    strip(.93,3.618,-.104,-.034,-.081,-.014,1.905,trim);
    strip(3.33,3.528,.038,.593,.012,.622,1.854,brick);
    for(let i=0;i<10;i++){
      const v=.976+i*.289,b=.436+.021*i;
      strip(v,v+(i===0||i===9?.107:.036),-.091,b,-.094,b,1.881,oak,.92);
    }
    strip(.421,1.02,.039,.1,.384,.448,1.872,dark);
    strip(.62,1.692,-.071,-.034,.411,.467,1.889,oak);
  }
  const boss=(a,r,z)=>[r*cos(a),r*sin(a),z];
  for(let i=0;i<16;i++){
    const a=TAU*i/16,b=a+TAU/16;
    const k=.73+.32*sin(a);
    quad(boss(a,.16,.84),boss(b,.16,.84),boss(b,.16,1.937),boss(a,.16,1.937),oak,k,0,true);
    quad(boss(a,.221,1.96),boss(b,.221,1.96),boss(b,.207,2.037),boss(a,.207,2.037),dark,k,metal,true);
    quad(boss(a,.207,2.037),boss(b,.207,2.037),boss(b,.127,2.078),boss(a,.127,2.078),trim,k,metal,true);
    tri(boss(a,.127,2.078),boss(b,.127,2.078),[0,0,2.116],oak,k,metal,true);
  }
  spin=0;
  // Outbuildings, with a red gabled roof, recessed doors and a chimney.
  function cottage(x,z,w,h,d,a,red){
    const P=(u,v,q)=>[x+u*cos(a)+q*sin(a),v,z-u*sin(a)+q*cos(a)];
    const peak=h+d*.78;
    const face=(l,b,u,t,q,col,k,finish,extra)=>quad(P(l,b,q),P(u,b,q),P(u,t,q),P(l,t,q),col,k,finish,extra);
    face(-w,-.84,w,h,d,lime,.88,wall);
    face(-w,h*.887,w,h,d+.023,dark);
    face(-w,-.23,w,.38,d+.022,oak,1.13);
    for(const s of [-1,1]){
      const q=w*s;
      quad(P(q,-.8,-d),P(q,-.8,d),P(q,h,d),P(q,h,-d),lime,s===1?.61:1.,wall);
      tri(P(q,h,-d),P(q,h,d),P(q,peak,0),lime,s===1?.59:1.,wall);
      const e=(d+.137)*s;
      quad(P(-w-.127,h-.062,e),P(w+.127,h-.062,e),P(w+.127,peak,0),P(-w-.127,peak,0),red,s===1?1:.739,tile);
      face(-w-.127,h-.116,w+.127,h-.061,e,oak,.84,0,true);
    }
    face(-w-.12,peak-.024,w+.12,peak+.041,.019,red,1.16,tile,true);
    for(let i=-1;i<=1;i++){
      const p=i*w*.613;
      face(p-.143,i===0?.11:h*.442,p+.143,h*.731,d+.019,dark,1,i?glass:0);
      if(i){
        face(p-.202,h*.38,p+.203,h*.436,d+.036,trim,.7);
        face(p-.016,h*.43,p+.016,h*.732,d+.032,trim,1,0,true);
        face(p-.143,h*.577,p+.143,h*.607,d+.032,trim,1,0,true);
      }
    }
    face(-.347,peak-.52,-.071,peak+.32,.124,brick,.89);
    face(-.388,peak+.32,-.036,peak+.389,.14,oak);
    // Reveal the thickness of the gables and the irregular lower edge of
    // the tiling when the player looks across the fields through the glass.
    for(const s of [-1,1]){
      const e=w+.131;
      const q=s*e;
      quad(P(q,h-.061,d+.112),P(q,peak,.006),P(q,peak-.08,.006),
        P(q,h-.133,d+.112),trim,.76,0,true);
      for(let i=0;i<13;i++){
        const u=(i/13-.5)*(2*w+.14),b=u+(w+.07)*2/13;
        const z=(d+.146)*s;
        const c=h-.091-.029*patina();
        face(u,c,b,c+.043,z,red,.68+.286*patina(),tile,true);
      }
    }
    face(-w,h-.096,w,h-.172,d+.031,[93,74,64],.94,0,true);
    // A small raised doorstep and a narrow jamb.
    face(-.207,.166,.209,.227,d+.068,[117,102,89],.969,0,true);
    face(-.187,.206,-.141,h*.744,d+.052,oak,.81,0,true);
    face(.143,.206,.187,h*.743,d+.052,oak,.79,0,true);
  }
  cottage(4.03,-.69,1.68,1.32,.924,.309,brick);
  cottage(6.65,-1.176,.924,.883,.712,-.27,[122,83,61]);
  cottage(-3.01,-.98,1.24,1.04,.88,-.235,[129,76,53]);

  // Small dense thorn hedges sheltering the farmyard. Their uneven broken
  // profiles sit in front of the eaves and tie the buildings to the wheat.
  const shrub=(x,z,h,w)=>{
    tri([x-.07,-.52,z],[x+.07,-.52,z],[x,h,z],oak,.79,hedgerow);
    const narrow=h>3*w;
    for(let i=0;i<(narrow?157:76);i++){
      const y=h*r()**.86;
      const radius=w*Math.sqrt(Math.max(0,1-(y/h-.31)**2*1.91))*(.46+.59*r());
      const a=TAU*r(),u=x+radius*cos(a),v=z+radius*sin(a);
      const b=.101+.219*r(),l=.12+.22*r();
      const k=.39+.24*(1.-cos(a))+.24*y/h+.31*r();
      tri([u-b,y-.032,v],[u+b,y-.072,v+.081],[u+.06,y+l,v-.038],[96,106,50],k,hedgerow);
    }
  };
  for(const [x,z,h,w] of [[-4.54,-.39,1.94,.72],[-5.11,.14,.71,.81],[1.91,.16,.84,.841],
      [5.74,.016,1.16,.61],[6.36,.01,.661,.96],[7.95,-1.44,2.71,.398],[8.79,-1.65,2.11,.376]]){
    shrub(x,z,h,w);
  }
  for(const [x,z,h,w] of [[-4.84,.91,.73,.96],[-3.97,1.44,.491,.96],[-1.69,1.33,.414,.59],
      [2.36,.913,.606,.74],[4.89,1.19,.463,.93],[6.04,1.37,.816,.86],[6.78,1.24,.687,.76],
      [7.52,1.61,.431,.54],[7.88,.667,1.398,.737],[8.39,.433,.862,.73]]){
    shrub(x,z,h,w);
  }
  // A low, crumbling stone wall follows the cut edge of the farmyard.
  for(const [start,end] of [[-5.3,-1.92],[1.98,3.66],[4.29,8.51]]){
    const p=(x,y)=>[x,y,1.417+.163*Math.sin(x-.618)];
    for(let x=start;x<end;){
      const x1=Math.min(end,x+.316+.391*patina());
      const y=.197+.133*patina();
      quad(p(x,-.47),p(x1,-.47),p(x1,y),p(x,y),[99,89,74],.913+.251*patina(),0,true);
      quad(p(x,y),p(x1,y),p(x1,y+.081),p(x,y+.081),[179,154,121],.764+.31*patina(),0,true);
      x=x1;
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('pigment',new T.Float32BufferAttribute(tints,3));
  g.setAttribute('joinery',new T.Float32BufferAttribute(motion,2));
  g.computeVertexNormals();
  return g;
}

const millVertex=/*glsl*/`
  attribute vec2 joinery;
  attribute vec3 pigment;
  ${airFlow}
  centroid varying vec3 albedo;
  centroid varying vec3 plaster;
  centroid varying vec4 lime;
  void main(){
    vec3 p=position;
    vec3 tone=pigment;
    float rotor=joinery.x,finish=joinery.y;
    lime.xy=(position.xy+vec2(.37,0.)*position.z)*vec2(.026,.011);
    lime.w=finish;
    if(abs(finish-4.)<.1){
      float bend=sin(.817*p.x-2.762*windPhase+.35*sin(2.14*t));
      float tip=smoothstep(.371,2.71,p.y);
      p.x+=(.083+.117*bend+.047*wxAir.w)*wind*tip;
      p.y-=wind*tip*.046;
      tone*=1.+.096*wind*tip*bend;
    }
    if(rotor>.5){
      p.xy=mat2(millAngle.x,millAngle.y,-millAngle.y,millAngle.x)*p.xy;
      p.y+=${hub};
      tone*=1.+.062*(millAngle.y*sign(position.y)+millAngle.x*sign(position.x));
    }
    p.xz=mat2(${cos(yaw)},${-sin(yaw)},${sin(yaw)},${cos(yaw)})*p.xz;
    plaster=p;
    p=hamlet+p*${millScale};
    float shade=cloudShadeAt(p);
    vec3 air=weatherPatch(p.xz,shade);
    vec3 n=normal;
    n.xz=mat2(${cos(yaw)},${-sin(yaw)},${sin(yaw)},${cos(yaw)})*n.xz;
    if(abs(finish-2.)<.1&&n.y<-.1)n=-n;
    float face=dot(n,fieldSun);
    if(abs(finish-4.)>.1&&rotor<.5){
      float skylight=.82+.091*max(0.,n.y);
      tone*=mix(.91,skylight+.426*max(0.,face),wxLight.w);
    }
    lime.z=(1.-rotor)*wxLight.w*smoothstep(.697,1.13,shade)*(1.-air.y);
    tone*=1.+.27*wxLight.z*face;
    tone*=shade*(.53+.47*smoothstep(.12,.71,p.y-hamlet.y));
    tone=fieldDistance(tone,p);
    float glass=1.-step(.1,abs(finish-3.));
    float roof=1.-step(.1,abs(finish-2.));
    float canvas=1.-step(.1,abs(finish-5.));
    float iron=1.-step(.1,abs(finish-6.));
    tone*=1.-wxAir.z*(.093*canvas+.122*roof);
    tone=surface(tone,air,.073+.123*rotor+.231*roof+.267*iron);
    vec3 reflection=mix(vec3(.082,.106,.133),vec3(.487,.232,.053),wxLight.z);
    tone+=glass*(reflection+.291*air.z)*(.69+.31*face);
    tone+=vec3(.096,.106,.121)*air.z*(.43+.57*rotor);
    albedo=pow(max(vec3(.01),tone),vec3(2.2));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;

// Each cross-section of the plume remembers the wind since that puff
// left the chimney. New smoke rises in the slipstream of the roof while
// the oldest smoke is still spread along the path of the previous gust.
function chimney(uniforms){
  const n=30,step=.14,history=new Float32Array(n+2);
  const x=new Float32Array(n+1),y=new Float32Array(n+1);
  const geometry=new T.PlaneGeometry(1,1,1,n);
  const vertices=geometry.attributes.position;
  vertices.setUsage(T.DynamicDrawUsage);
  const plume=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms,
    vertexShader:`
      ${airFlow}
      varying vec2 v;
      varying vec2 sunlit;
      void main(){
        v=uv;
        vec3 p=hamlet+position*${millScale};
        float cover=cloudShadeAt(p);
        sunlit=vec2(cover,strikeLight(p.x/-p.z));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float t;
      uniform vec4 wxLight,wxAir;
      varying vec2 v;
      varying vec2 sunlit;
      void main(){
        vec2 a=vec2(.024*v.x,.043*v.y-.0102*t);
        vec2 e=texture2D(grain,.286*a).ra-.5;
        vec2 g=texture2D(grain,a).gb;
        float w=abs(v.x-.5+v.y*(.38*e.x+.22*(g.x-.5)));
        float density=(1.-smoothstep(.0,.364+.167*e.y,w))*(.41+.64*g.y+.46*e.y);
        float fade=(1.-smoothstep(.104,.974-.194*wxAir.w,v.y))*(1.-.59*wxAir.y);
        float eddy=smoothstep(.26,.704,.57*g.x+.43*(.5+e.y));
        fade*=1.-.61*wxAir.w*smoothstep(.134,.59,v.y)*eddy;
        vec3 ash=mix(vec3(.493,.547,.592),vec3(.636,.652,.651),sunlit.x);
        ash=mix(ash,vec3(.856,.491,.281)*sunlit.x,wxLight.z);
        ash*=.783+.35*g.x-.234*wxAir.x+.281*v.y;
        ash+=sunlit.y*vec3(.173,.211,.273);
        gl_FragColor=vec4(pow(ash,vec3(2.2)),.729*density*fade*smoothstep(-.011,.015,v.y));
        #include <colorspace_fragment>
      }`
  }));
  plume.material.forceSinglePass=true;
  plume.frustumCulled=false;
  plume.name='Chimney smoke';
  let last=-1,carry=0;
  function update(t,wind,squall){
    const velocity=.327+2.92*wind+1.44*squall;
    if(last<0||last>t||t-last>1){
      history.fill(velocity);carry=0;
    }else{
      carry+=t-last;
      while(carry>=step){
        history.copyWithin(1,0);
        history[0]=velocity;
        carry-=step;
      }
    }
    last=t;
    let travel=0;
    for(let j=0;j<=n;j++){
      const s=j/n,age=j*step;
      if(j)travel+=history[j]*step+(history[j-1]-history[j])*carry;
      const offset=travel*(1.-.831*Math.exp(-1.51*age));
      x[j]=3.849+offset+s*(.29*sin(age*3.8-t*3.3)+.41*sin(age*1.4-t*1.1));
      y[j]=2.402+.97*age+.562*(1.-Math.exp(-1.87*age))-.126*offset
        +s*(.331*sin(age*2.63-t*2.3)+.231*sin(age*5.1-t*3.94));
    }
    // Follow the mean flow so short eddies do not flip the ribbon.
    for(let j=0;j<=n;j++){
      const age=j*step;
      const dx=(x[j]-3.849)/(.163+age);
      const dy=.946-.12*dx+.93*Math.exp(-2.56*age);
      const r=(.242+2.43*j/n)/Math.hypot(dx,dy);
      const i=(n-j)*2;
      vertices.setXYZ(i,x[j]-r*dy,y[j]+r*dx,.623);
      vertices.setXYZ(i+1,x[j]+r*dy,y[j]-r*dx,.623);
    }
    vertices.needsUpdate=true;
  }
  return {plume,update};
}

export function createMill(uniforms){
  const angle=uniforms.millAngle.value;
  const sails=new T.Mesh(buildings(),new T.ShaderMaterial({
    side:T.DoubleSide,uniforms,vertexShader:millVertex,
    fragmentShader:`
      centroid varying vec3 albedo;
      centroid varying vec3 plaster;
      centroid varying vec4 lime;
      ${airFlow}
      void main(){
        vec2 stain=texture2D(grain,lime.xy).gb;
        float wear=.827+.236*stain.x+.11*stain.y;
        if(lime.z>.001)wear*=1.-.62*lime.z*sailShade(plaster);
        // At long focal lengths, resolve the staggered tile courses.
        // Average out seams that fall below the pixel footprint.
        float along=plaster.x+.267*plaster.z;
        vec2 tile=vec2(4.87*along,5.78*plaster.y);
        vec2 footprint=fwidth(tile);
        if(abs(lime.w-2.)<.1){
          tile.x+=.5*mod(floor(tile.y),2.);
          vec2 edge=min(fract(tile),1.-fract(tile));
          vec2 mortar=(1.-smoothstep(vec2(.51),vec2(1.09),footprint))*
            (1.-smoothstep(vec2(.018),.099+.33*footprint,edge));
          float grainTone=textureLod(grain,(floor(tile)+.5)/256.,0.).r-.5;
          wear*=1.-.092*mortar.x-.187*mortar.y+.217*grainTone*(1.-smoothstep(.31,.97,footprint.x));
        }else if(abs(lime.w-1.)<.1){
          vec2 streak=texture2D(grain,vec2(.018*along,.0031*plaster.y)).ra;
          wear*=1.-(.16+.146*wxAir.z)*smoothstep(.46,.89,streak.r+.12*streak.g);
        }
        gl_FragColor=vec4(albedo*wear,1.);
        #include <colorspace_fragment>
      }`
  }));
  sails.name='Wheat hill • mill and cottages';
  sails.frustumCulled=false;
  const smoke=chimney(uniforms);
  sails.add(smoke.plume);
  // As with the near tree, compensate for aspect ratio. Keep the turning
  // sails in the opening above the field, to the left of the retriever.
  let last=-1;
  sails.onBeforeRender=(renderer,scene,camera)=>{
    const a=camera.aspect||1;
    if(a===last)return;
    const left=.106-.036*ramp(.802,.426,a)-.023*ramp(.593,.413,a);
    const x=-left*distance*clamp(a,.412,2.51);
    uniforms.hamlet.value.set(x,.22+upland(x,distance),-distance);
    last=a;
  };
  let phase=-.398,velocity=.51,then=0;
  function update(time,wind,weather){
    const dt=time-then;
    then=time;
    const squall=weather?.squall??0;
    const goal=.197+.65*Math.min(wind,1.37)+.173*squall;
    if(dt<0||dt===time&&dt>1){
      phase=-.398-.507*time;
      velocity=.51;
    }else{
      const decay=1.-Math.exp(-.73*dt);
      phase-=goal*dt+(velocity-goal)*decay/.73;
      velocity+=(goal-velocity)*decay;
    }
    angle.set(cos(phase),sin(phase));
    smoke.update(time,wind,squall);
  }
  return {sails,update};
}
