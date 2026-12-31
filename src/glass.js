import * as T from 'three';
import {clamp,random,TAU,ramp} from './math.js';

// The front element stays fixed as the photographer pans and changes focus.
// Its low-resolution contact map stores integrated surface normals. Weighing
// the normals by coverage also gives a smooth bridge as two drops touch.
const glassVertex=/*glsl*/`
attribute vec4 bead; // centre, horizontal and vertical half span, in film heights
attribute vec4 fall; // cap size (negative for a rivulet), coverage, tilt, asymmetry
uniform float aspect;
varying vec2 p;
varying vec4 f;
void main(){
  p=position.xy*vec2(1.52,-1.52);
  f=fall;
  vec2 a=p*bead.zw;
  a.x+=a.y*fall.z;
  vec2 pos=(bead.xy+a)/vec2(aspect,1.);
  gl_Position=vec4(pos*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const glassFrag=/*glsl*/`
varying vec2 p;
varying vec4 f;
void main(){
  bool run=f.x<0.;
  vec2 c=p;
  // Gravity moves the belly below the contact line. The narrow end can
  // stay pinned on a surface defect as the advancing edge starts to slip.
  float slip=smoothstep(.38,1.,abs(f.x));
  c.x+=f.w*(.056+.169*slip)*c.y*c.y;
  c.x*=1.-(.074+.157*slip)*p.y+.126*f.w*p.y*p.x;
  if(run)c.x*=1.+.09*sin(5.1*p.y+f.w);
  else {
    // Only the contact line is pinned. Irregular shoulders broaden at
    // the lower end as the cap advances over the coating.
    c.y+=slip*(.087*f.w*p.x+.046*sin(p.x*4.36+3.87*f.w));
    c.x+=slip*.058*sin(p.y*5.79+2.94*f.w);
  }
  float d=dot(c,c);
  // The entrance pupil averages the contact line. Small beads are
  // almost wholly out of focus, even when the finder is magnified.
  float aa=clamp(.72*fwidth(d)+.32-.08*slip,.28,1.16);
  float mask=(1.-smoothstep(.913-aa,.913+aa,d))*(1.-smoothstep(1.27,1.51,max(abs(p.x),abs(p.y))));
  vec2 n=vec2(c.x,-c.y+f.z*c.x);
  if(run)n.y*=.33;
  n*=inversesqrt(1.+.223*d);
  float opacity=.423*mask*f.y;
  gl_FragColor=vec4(.5+.43*n,1.,abs(f.x))*opacity;
}`;

export const refractFilm=/*glsl*/`
uniform sampler2D drops;
uniform float water;
uniform vec3 glassSun;
vec3 wetGlass(vec3 image,vec2 uv,float cover,float gold){
  if(water<.001)return image;
  vec4 film=texture2D(drops,uv);
  if(film.b<.006)return image;
  // Each drop is a small convex lens. Read its inverted image from the
  // current scene, softening it as refraction approaches the contact rim.
  float weight=clamp(film.b*(1./.423),0.,1.);
  float thickness=clamp(film.a/film.b,0.,1.);
  vec2 n=(film.rg/film.b-.5)*(1./.43);
  float rr=min(1.,dot(n,n)*1.15);
  vec2 radial=n*vec2(1./aspect,1.);
  vec2 shift=radial*(.049+.128*thickness+.071*rr*rr);
  vec2 through=clamp(uv-shift,vec2(.002),vec2(.998));
  vec3 detail=textureLod(negative,through,0.).rgb;
  vec3 soft=textureLod(daylight,through,1.54+1.96*rr).rgb;
  float tele=smoothstep(1.,2.46,zoom);
  vec3 transmitted=mix(detail,soft,min(.986,.786+.084*tele+.187*rr));
  // The reflected landscape bends around the meniscus in the opposite
  // direction. The darker strip inside the lip is its grazing-angle image.
  vec2 mirror=vec2(.5,.47)+.418*n+(uv-.5)*.239;
  vec3 surroundings=textureLod(daylight,clamp(mirror,vec2(.01),vec2(.99)),2.74).rgb;
  float edge=smoothstep(.23,.93,rr);
  float lip=smoothstep(.52,1.,rr);
  float sky=smoothstep(-.29,.55,n.y);
  float sunbreak=skyLight.w,flash=lightEvent.x;
  float sun=(1.-.958*cover)*(.765+.649*sunbreak);
  vec3 ray=normalize(glassSun*mat3(eyeToWorld));
  vec2 key=normalize(ray.xy+vec2(.0001));
  vec2 lightning=normalize(vec2(lightEvent.y*.672,.84));
  vec3 warm=mix(vec3(1.,.937,.791),vec3(1.,.647,.269),clamp(gold+.28*sunbreak,0.,1.));
  vec3 cold=vec3(.682,.865,1.087);
  vec3 tint=mix(warm,cold,cover);
  vec2 a=n-key*sqrt(max(.075,.362-.316*ray.z));
  vec2 b=n-.569*lightning;
  float bead=max(0.,1.-dot(a,a)*8.63);
  float bolt=max(0.,1.-dot(b,b)*5.96);
  float curve=dot(n,key);
  float focus=1.-smoothstep(.0,.368,abs(rr-.588));
  float pool=focus*smoothstep(.239,.716,-curve);
  float rim=lip*(.097+.47*sky+.27*max(.0,-curve));
  // Let bent cloud and grass colours carry the drop. An opaque white
  // light source would draw the same ring even below the storm shelf.
  vec3 body=transmitted*(1.046-.409*edge-.153*rr);
  body=mix(body,surroundings,.032+.31*lip+.083*sky);
  vec3 ambient=tint*(.019+.057*sun)+.169*surroundings;
  body+=ambient*(.197+.496*sky+.782*rim+1.186*pool);
  body+=tint*(.091+.742*sun)*bead*bead;
  body+=cold*flash*(.67*bolt*bolt+.104*rim+.039*sky);
  float opacity=weight*(.367+.387*thickness+.053*edge);
  return mix(image,body,min(.816,opacity));
}`;

export function createGlass(renderer,quad,u){
  const rand=random(65439);
  const bag=[],limit=224,grid=new T.InstancedBufferGeometry();
  const bead=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
  const fall=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
  grid.setAttribute('position',quad.attributes.position);grid.setIndex(quad.index);
  grid.setAttribute('bead',bead);grid.setAttribute('fall',fall);
  grid.instanceCount=0;
  const mat=new T.ShaderMaterial({
    uniforms:{aspect:u.aspect},vertexShader:glassVertex,fragmentShader:glassFrag,
    transparent:true,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    depthWrite:false,depthTest:false,toneMapped:false
  });
  const mesh=new T.Mesh(grid,mat);
  mesh.frustumCulled=false;
  const cam=new T.OrthographicCamera(-1,1,1,-1,0,1),color=new T.Color();
  let stage=null,last=-1,spawn=0,previousAspect=.8,dirty=true,previousKick=0;
  let clearX=-1,clearY=-1,clearAt=-10,animalClock=-1;
  u.drops={value:null};u.water={value:0};u.glassSun={value:new T.Vector3(-.73,.74,-.31)};
  function resize(w,h,low){
    const scale=Math.min(low?.50:.721,1024/h);
    const x=Math.max(32,Math.round(scale*w)),y=Math.max(32,Math.round(scale*h));
    if(!stage)stage=new T.WebGLRenderTarget(x,y,{depthBuffer:false,generateMipmaps:false,
      minFilter:T.LinearFilter,magFilter:T.LinearFilter});
    else stage.setSize(x,y);
    u.drops.value=stage.texture;
    for(const d of bag){
      d.x*=w/h/previousAspect;
      d.tailX*=w/h/previousAspect;
    }
    previousAspect=w/h;
    dirty=true;
  }

  // 0 is a full drop, 1 a satellite, 2 a short trace of its passage.
  function add(x,y,r,speed=0,side=0,kind=0,length=0){
    if(bag.length>=limit)return;
    bag.push({x,y,r,speed,side,kind,length,age:0,ring:0,phase:rand()*TAU,
      life:kind===2?.29+.22*rand():kind?.437+1.096*rand():2.22+rand()*3.16,
      pin:.0081+.0057*rand(),tailX:x,tailY:y,travel:0});
  }
  function streak(aspect,rain,wind){
    const nx=rand(),x=nx*aspect,y=Math.pow(rand(),1.411)*.975-.014;
    const edge=Math.abs(nx-.5);
    // Reserve the centre of the finder and the last point swept by hand.
    const lane=edge<.283&&y>.135&&y<.816;
    if((lane&&rand()<.804)||((x-clearX*aspect)**2+(y-clearY)**2<.0049))return;
    const hero=rand()<.129&&(edge>.274||y<.09);
    const r=hero?.0126+.0069*rand():.00254+.0101*rand()**2.24;
    const speed=(hero?.019:.0046)*rain;
    add(x,y,lane?Math.min(.0057,r):r,speed,speed*(.57*wind-.19));
    if(r>.0071&&rand()<.73){
      const n=2+Math.floor(3*rand());
      for(let i=0;i<n;i++){
        const angle=rand()*TAU,off=(1.52+rand()*1.43)*r;
        const u=Math.cos(angle),v=Math.sin(angle);
        add(x+u*off,y+v*off,r*(.135+.208*rand()),v*.044,u*.061,1);
      }
    }
  }
  const inFlight=[];
  function splash(t,nx,ny,wet){
    if(wet<.46)return;
    const n=8+Math.round(rand()*4);
    const bias=clamp(nx,.19,.81),height=clamp(ny,.24,.91);
    const first=rand()<.5?1:-1;
    // The ears flip in succession. The larger drops cross first and
    // retain a transverse velocity on the front element. Keep the two
    // fans centred on the projected head, even in a cropped finder.
    for(let i=0;i<n;i++){
      const turn=i%2,sign=turn?-first:first;
      const range=sign>0?.994-bias:bias-.006;
      const arc=.378+.591*rand();
      const x=bias+sign*range*arc;
      const lift=.043+.38*(1.-arc)+.53*rand();
      const y=height*(1.-lift)+(.083+.102*turn)*(rand()-.25);
      const mass=rand()**1.76;
      const r=wet*(.0046+.0139*mass)*(.81+.23*arc);
      const at=t+.287+.076*turn+.088*(1.-mass)+.066*rand();
      inFlight.push({at,x,y,r,side:sign*(.026+.07*arc)});
    }
  }
  function wipe(nx,ny){
    const x=nx*previousAspect;
    const sx=x-clearX*previousAspect,sy=ny-clearY;
    const travel=sx*sx+sy*sy;
    // Integrate the part of the wipe between pointer samples. A pointer
    // entering the frame or jumping across the display is a new stroke.
    const stroke=last-clearAt<.137&&travel<.118&&travel>1e-8;
    clearX=nx;clearY=ny;clearAt=last;
    for(const d of bag){
      const f=stroke?clamp(((x-d.x)*sx+(ny-d.y)*sy)/travel):0;
      const dx=d.x-x+f*sx,dy=d.y-ny+f*sy;
      const distance=dx*dx+dy*dy;
      const width=.049+.34*d.r;
      if(distance<width*width){
        const pressure=1.-distance/(width*width);
        if(d.kind!==2){
          d.side=clamp(d.side+.73*dx+(stroke?.41*sx*pressure:0),-.118,.118);
          d.speed=clamp(Math.max(.071,d.speed)+(stroke?.36*sy*pressure:0),-.056,.224);
        }
        d.life=Math.min(d.life,d.age+.254-.156*pressure);
      }
    }
  }
  function merge(a,b){
    const va=a.r**3,vb=b.r**3,f=vb/(va+vb);
    a.x+=(b.x-a.x)*f;
    a.y+=(b.y-a.y)*f;
    a.r=Math.min(.0217,Math.cbrt(va+vb));
    a.speed=Math.max(b.speed,a.speed)+.029;
    a.side+=(b.side-a.side)*f;
    a.life=Math.max(a.life,a.age+1.04);
    a.ring=0;
    a.tailX=a.x;a.tailY=a.y;
    b.r=0;
  }
  function move(a,dt,wind,gust,kick){
    if(kick&&!a.kind){
      a.speed+=.043+.053*rand();
      a.side+=.044*(rand()-.474);
      a.ring=0;
    }
    // The advancing edge pins at a higher threshold than the receding
    // edge. A large bead can slip, leave water and catch on the glass again.
    const ratio=a.r/a.pin;
    const roughness=.17*Math.sin(81*a.y+a.phase)+.095*Math.sin(193*a.y-a.phase);
    const drive=ratio+.081*gust+.037*wind+roughness;
    const mobility=a.kind?0:clamp((drive-(a.speed>.034?.71:.994))*2.98);
    const drag=a.kind?14.22:mobility>.01?4.42:10.17;
    const bias=.038*wind+.147*Math.sin(62*a.y+a.phase)+.086*Math.sin(133*a.y-a.phase);
    // Integrate linear drag over the whole step. Short shutter previews
    // and low-refresh displays must leave equally long rivulets.
    const terminal=mobility*(.321+.305*ratio)/drag;
    const lateral=mobility*bias/6.81;
    const dy=(terminal-a.speed)*(1-Math.exp(-drag*dt));
    const dx=(lateral-a.side)*(1-Math.exp(-6.81*dt));
    a.y+=terminal*dt-dy/drag;
    a.x+=lateral*dt-dx/6.81;
    a.speed+=dy;a.side+=dx;
    if(a.kind||a.r<.0062||a.life-a.age<.197)return;
    if(a.y-a.tailY>Math.max(.0068,a.r*.86)){
      const dy=a.y-a.tailY,dx=a.x-a.tailX;
      // Deposit a continuous, short-lived film and occasional pinned beads.
      add((a.x+a.tailX)*.5,(a.y+a.tailY)*.5,a.r*.174,0,dx/dy,2,dy*.714);
      a.travel+=dy;
      if(a.travel>a.r*2.37){
        add(a.tailX,a.tailY,a.r*(.142+.202*rand()),0,0,1);
        a.travel=0;
      }
      a.tailX=a.x;a.tailY=a.y;
      a.r*=.986;
    }
  }
  function draw(t,weather={},shock=0){
    const dt=last<0?0:clamp(t-last,0,.083);
    last=t;
    const rain=weather.rain??0,wind=weather.wind??.6;
    const gust=weather.gust??0;
    const aspect=u.aspect.value;
    const kick=shock>previousKick+.145;
    previousKick=shock;
    if(rain>.018){
      spawn+=dt*(6.74*rain+4.96*rain*rain)*Math.min(2.04,.41+aspect*.827)*(.93+.086*wind+.231*gust);
      while(spawn>1){spawn-=1;streak(aspect,rain,wind)}
    }
    // Spray from the dog's ears is timed by its animation. A paused
    // weather preview may already have advanced the rain on the glass.
    const animalTime=u.time?.value??t;
    if(animalTime<animalClock-.001)inFlight.length=0;
    animalClock=animalTime;
    for(let k=inFlight.length-1;k>=0;k--){
      const a=inFlight[k];
      if(animalTime<a.at)continue;
      add(a.x*aspect,a.y,a.r,.113*rand(),a.side);
      add(a.x*aspect+(rand()-.5)*.064,a.y+.031*rand(),a.r*.34,.013,a.side,1);
      inFlight.splice(k,1);
    }
    const count=bag.length;
    for(let i=0;i<count;i++){
      const a=bag[i];
      a.age+=dt*(rain>.087?1:1.57);
      a.ring+=dt;
      if(a.age>=a.life||a.y>1.071||a.x<-.09||a.x>aspect+.085){a.r=0;continue}
      if(a.kind!==2&&(dt||kick))move(a,dt,wind,gust,kick);
      if(a.kind||!dt)continue;
      // Test both fast and pinned drops so merging is independent of age.
      for(let k=0;k<i;k++){
        const b=bag[k];
        if(b.kind||!b.r)continue;
        const dy=a.y-b.y,dx=a.x-b.x,span=a.r+b.r;
        if(dy*dy+dx*dx<.776*span*span)merge(a,b);
      }
    }
    // A long lens puts the front element further outside the range of
    // acceptable focus. Ease the droplets back across the enlarged
    // finder, keeping the visible runs at the edges of the frame.
    const tele=ramp(1.18,2.52,u.zoom?.value??1);
    const centreGain=.419-.186*tele;
    let j=0;
    for(const a of bag){
      if(!a.r)continue;
      bag[j]=a;
      const run=a.kind===2;
      const alpha=ramp(0,run?.041:.059,a.age)*ramp(a.life,a.life-(run?.215:.438),a.age);
      const lane=ramp(.071+.039*tele,.309+.048*tele,Math.abs(a.x/aspect-.5));
      const centre=ramp(.126+.115*tele,.296+.126*tele,Math.abs(a.y-.465));
      const protect=centreGain+(1-centreGain)*Math.max(lane,centre);
      const film=(run?.411:a.kind?.784:1)*(1-.116*tele);
      const swing=a.ring<.387?.231*Math.cos(64*a.ring)*Math.exp(-11.7*a.ring):0;
      const width=a.r*(1+swing);
      const length=run?a.length:a.r*(1.053+.129*Math.cos(a.phase)+a.speed*3.06-swing);
      const tilt=run?a.side:.114*Math.sin(a.phase)+a.side*3.16;
      const strength=run?-.241:Math.min(1,.261+a.r*44.7);
      bead.setXYZW(j,a.x,a.y,width,length);
      fall.setXYZW(j++,strength,alpha*film*protect,tilt,Math.sin(a.phase));
    }
    bag.length=j;
    u.water.value=j?1:0;grid.instanceCount=j;
    if(!j&&!dirty)return;
    dirty=false;
    const gold=weather.gold??0;
    u.glassSun.value.set(weather.sunX??(-.73-.05*gold),weather.sunY??(.74-.624*gold),weather.sunZ??(-.31-.305*gold));
    bead.needsUpdate=fall.needsUpdate=true;
    const opacity=renderer.getClearAlpha();
    renderer.getClearColor(color);
    renderer.setClearColor(0,0);
    renderer.setRenderTarget(stage);
    renderer.render(mesh,cam);
    renderer.setClearColor(color,opacity);
  }
  return {resize,draw,wipe,splash,compile:()=>renderer.compile(mesh,cam),count:()=>bag.length};
}
