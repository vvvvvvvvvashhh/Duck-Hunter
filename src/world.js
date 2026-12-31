import * as T from 'three';
import {createCanopyLight} from './canopyLight.js';
import {createCloudPrint} from './cloudLight.js';
import {sunFrame} from './sunlight.js';
import {makeSky} from './sky.js';
import {createField} from './field.js';
import {createGrove} from './grove.js';
import {createReeds} from './reeds.js';
import {createDog} from './dog.js';
import {createQuarry} from './duck.js';
import {laneScale} from './retriever.js';
import {createFlight} from './flight.js';
import {createExposure} from './exposure.js';
import {createAir} from './air.js';
import {createTuft} from './tuft.js';
import {createDownpour} from './downpour.js';
import {createMurmur} from './murmur.js';
import {createWeather} from './atmosphere.js';
import {createWildflowers} from './wildflowers.js';
import {createBreeze} from './breeze.js';
import {createGusts} from './gust.js';
import {createWildlife} from './wildlife.js';
import {createMargin} from './margin.js';
import {createImpacts} from './impacts.js';
import {createLadybird} from './ladybird.js';
import {createNaturalist} from './naturalist.js';
import {observer} from './stance.js';
import {createViewfinder} from './viewfinder.js';
import {createLens} from './optics.js';
import {clamp,pitch,fovSpan,damp,ramp} from './math.js';

export function createWorld(canvas,hunt){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:false,
    stencil:false,alpha:false,preserveDrawingBuffer:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.info.autoReset=false;
  renderer.setClearColor(0x61adcb,1);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(40,.8,.05,320);
  const sun=new T.DirectionalLight(0xffe5bc,3.35);
  const sunOffset=new T.Vector3(-.73,.74,-.31).normalize().multiplyScalar(2.7);
  const lightColor=new T.Color(0xffe5bc),honey=new T.Color(0xffbb77),rainColor=new T.Color(0xe3efff);
  const hemi=new T.HemisphereLight(0xddeeff,0xc79971,1.16);
  const map=sun.shadow;
  Object.assign(map.camera,{near:1.20,far:4.25,top:.75,bottom:-.75,left:-.75,right:.75});
  map.camera.updateProjectionMatrix();
  map.mapSize.set(1024,1024);
  map.bias=-.00015;
  map.normalBias=.00125;
  map.radius=1.25;
  sun.castShadow=true;
  scene.add(sun,sun.target,hemi);

  const lens=createLens(renderer,camera);
  // KHR_parallel_shader_compile lets the graphics driver finish one
  // material while the CPU grows the next plant. Queue the work as
  // soon as each geometry is ready, with the final output colour space.
  const compileStage=new T.WebGLRenderTarget(4,4,{colorSpace:T.SRGBColorSpace,depthBuffer:false});
  const queue=object=>{
    if(renderer.extensions.has('KHR_parallel_shader_compile')){
      renderer.setRenderTarget(compileStage);
      if(object)renderer.compile(object,camera,scene);
      else lens.prepare();
      renderer.setRenderTarget(null);
      renderer.getContext().flush();
    }
  };
  const sky=makeSky(renderer);
  queue(sky.mesh);
  queue();
  lens.medium.bind(sky.masses.volume);
  const sunMap=createCloudPrint(renderer,sky,sunFrame(camera));
  const field=createField(sunMap.shared,sky.mesh.material.uniforms.veils.value);
  queue(field.group);
  const grove=createGrove(sunFrame(camera),sky.mesh.material.uniforms);
  queue(grove.group);
  const solarTree=createCanopyLight(renderer,grove,sunFrame(camera));
  const reeds=createReeds();
  queue(reeds.group);
  const dog=createDog();
  queue(dog.group);
  const quarry=createQuarry();
  dog.mouthSocket.add(quarry.group);
  quarry.group.visible=false;
  const behavior={};
  const attentionPoint=new T.Vector3();
  const pack={heldBird:quarry.group,eye:camera.position};
  const ears=[0,1].map(()=>({p:new T.Vector3(),v:new T.Vector3(),previous:new T.Vector3(),acc:0,now:-1}));
  scene.add(sky.mesh,field.group,grove.group,dog.group,reeds.group);
  if(reeds.bake)reeds.bake(renderer);
  const flight=createFlight(scene,camera,hunt,renderer);
  queue(flight.birds[0].group);
  compileStage.dispose();
  const exposure=createExposure(scene,camera,renderer,flight,hunt);
  const air=createAir(scene,camera);
  const tuft=createTuft(scene,dog.nose);
  const impacts=createImpacts(scene,camera,grove,reeds);
  const margin=createMargin(scene,grove);
  const wildlife=createWildlife(scene,grove);
  let attention=0;
  const gusts=createGusts(scene,grove);
  const weather=createWeather(scene,camera);
  const rain=createDownpour(scene,camera,reeds);
  const starlings=createMurmur(scene);
  const climate=hunt.weather;
  const flowers=createWildflowers(scene);
  const breeze=createBreeze(hunt,reeds,flowers,gusts,weather);
  const hand={x:-2,y:-2,at:-5,rustleAt:-6,rustleSide:1,pet:0,petSide:1,touch:-5,signal:0,track:0};
  const aim={x:-1,y:-1,r:0};
  const fingertip=new T.Vector3();
  const brush={x:0,z:0,last:-6,scatter:-6,stamp:-6,distance:0};
  function comb(x,y,held=false){
    // Direct the gesture through the actual current camera, including
    // the off-centre crop when the dog approaches the player.
    const now=hunt.t;
    const dir=fingertip.set(x*2-1,1-y*2,.352).unproject(camera).sub(camera.position);
    const slope=dir.y/dir.z;
    if(slope<.053||slope>.39)return false;
    const z=-5.62+2.124*ramp(.05,.212,slope);
    const wx=camera.position.x+dir.x*(z-camera.position.z)/dir.z;
    const dx=now-brush.last<.161?wx-brush.x:0;
    const power=held?.911:.39+clamp(Math.abs(dx)*1.35,0,.31);
    if(slope>.076)lens.front.touch(camera.position.x+dir.x*(-1.72-camera.position.z)/dir.z,dx,now);
    if(!reeds.brush(wx,z,dx,power))return false;
    const span=now-brush.last<.172?Math.hypot(dx,z-brush.z):0;
    brush.distance+=Math.min(span,.49);
    brush.x=wx;brush.z=z;brush.last=now;
    if(now-brush.stamp>.064&&Math.abs(dx)>.009){
      brush.stamp=now;
      flowers.disturb(wx,z,power*.81);
    }
    if(brush.distance>.237&&now-brush.scatter>.195){
      brush.distance=0;brush.scatter=now;
      if(now-hand.rustleAt>1.32){
        hand.rustleAt=now;
        hand.rustleSide=wx>laneX(d.x,d.z)?1:-1;
      }
      gusts.spray(wx,clamp(.246-.083*z,.43,.68),z,.43+power*.38,'touch');
      hunt.emit('grassBrush',{pan:2*x-1,gain:.14+.20*power});
    }
    return true;
  }
  function stroke(x,y,press=false){
    if(x===-1){hand.at=-5;return false}
    lens.wipe(x,y);
    const speed=Math.hypot((x-hand.x)*hunt.aspect,y-hand.y);
    hand.x=x;hand.y=y;hand.at=hunt.t;
    hand.nature=macro.respond(x,y,press);
    if(hand.nature)return true;
    if(aim.r<.001||d.rise<.535||d.run>.17||hunt.mode==='end')return false;
    const dx=(x-aim.x)*hunt.aspect/aim.r;
    const dy=(y-aim.y)/aim.r;
    if(dx*dx+dy*dy*1.55>1.19)return false;
    if(Math.abs(dx)>.085)hand.petSide=dx>0?1:-1;
    hand.signal=press?1:clamp(hand.signal+Math.min(.266,speed*7.11)+.011);
    if(press)hand.touch=hunt.t;
    return true;
  }
  const dims={w:1,h:1,width:1,height:1,ss:1,quality:0,samples:4,hdr:false};
  const director=createViewfinder(hunt);
  const {optics,focus,magnify}=director;
  const stance=observer(hunt,optics,hand);
  const d=hunt.dog;
  const bug=createLadybird(scene);
  const macro=createNaturalist(hunt,camera,optics,{flowers,wildlife,bug,starlings,nose:dog.nose});
  function laneX(x,z){return x*laneScale(hunt.aspect)*(-z)*fovSpan}
  function dogCue(name,info){
    const x=laneX(d.x,d.z);
    if(name==='take'){
      weather.rise(x,.634,d.z,.168);
      flowers.disturb(x,d.z,.7);
      gusts.spray(x,.667,d.z,.82,'land');
      impacts.grass(laneX(d.x,d.z),d.z,.78);
    }else if(name==='emerge'){
      weather.rise(x,.642,d.z+.03,d.carry>.5?.226:.132,4);
      flowers.disturb(x,d.z,1.03);
      gusts.spray(x,.612,d.z+.112,d.carry>.6?1.114:.704,'emerge');
      impacts.grass(laneX(d.x,d.z),d.z,d.carry>.7?.81:.26);
    }else if(name==='shake'){
      gusts.spray(x,.742,d.z+.138,.81,'shake');
    }else if(name==='runstep'){
      weather.rise(x,.583,d.z,.154,2);
      flowers.disturb(x,d.z,.62);
      gusts.spray(x,.548,d.z,.78,'runstep');
      reeds.disturb?.(laneX(d.x,d.z)+(Math.sin(d.stride)>0?-.072:.072),d.z,.41*info.power);
    }
  }
  let lastSpritz=-3,shake=0,impulse=0,sign=1;
  function resize(w,h,ratio,quality=0,ss=1){
    const pixels=w*h,ultra=quality===3;
    const limited=matchMedia('(pointer:coarse)').matches||(+navigator.deviceMemory||8)<=4;
    const cap=ultra?(limited?4718592:8847360):quality===2?6340000:quality===1?1250000:3130000;
    const preferred=ultra?Math.max(2,Math.min(3,ratio*1.38)):
      quality===2?Math.max(1.388,ratio):quality===1?Math.min(1.25,ratio):Math.max(1,Math.min(ratio,2));
    const scale=Math.min(preferred,Math.sqrt(cap/pixels),lens.maxDim/Math.max(w,h))*ss;
    const width=Math.max(32,Math.round(w*scale)),height=Math.max(32,Math.round(h*scale));
    const hdr=quality>=2&&lens.canHDR;
    // In Ultra the film plane is oversampled. Resolve to display pixels in
    // linear light inside the lens, before the shoulder and sRGB encoding.
    const outW=ultra?Math.min(width,Math.round(w*Math.max(1,ratio))):width;
    const outH=ultra?Math.min(height,Math.round(h*Math.max(1,ratio))):height;
    // With four real radiance evaluations per display pixel, pair
    // coverage still gives eight geometric samples. Avoid a second
    // 190 MiB of colour and depth traffic at 3840 x 2160. Keep full
    // coverage on the native, smaller or resolution-capped image.
    const paired=ultra&&hdr&&lens.pairAA&&width*height>7e6&&width>=outW*2&&height>=outH*2;
    const samples=quality===1||ss<.75?0:paired?2:hdr?lens.hdrMSAA:lens.msaa;
    const shadow=ultra?2048:1024;
    if(map.mapSize.x!==shadow){
      map.map?.dispose();map.map=null;
      map.mapSize.set(shadow,shadow);
      map.normalBias=ultra?.00086:.00125;
      map.needsUpdate=true;
    }
    Object.assign(dims,{w,h,width,height,outW,outH,quality,samples,hdr,ss,shadow});
    if(renderer.domElement.width!==outW||renderer.domElement.height!==outH)renderer.setSize(outW,outH,false);
    const aspect=w/h;
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    hunt.setAspect(aspect);
    const edge=fovSpan*aspect*Math.cos(pitch);
    const spread=ramp(.85,1.86,aspect),narrow=ramp(.79,.48,aspect);
    const tx=-(.39+.032*spread+.054*narrow)*11.9*edge;
    const bx=(.27+.054*spread+.067*narrow)*10.9*edge;
    grove.tree.position.set(tx,0,-11.9);
    grove.bush.position.set(bx,0,-10.9);
    grove.tree.scale.set(1+.138*spread,1,1+.06*spread);
    grove.bush.scale.set(1+.163*spread,1+.04*spread,1);
    field.hedge.set(tx,-11.9,bx,-10.9);
    lens.resize(width,height,samples,hdr,ultra,outW,outH);
  }
  function setFilm(value,preview=false){
    optics.film=value;
    if(preview)lens.print(value);
  }
  function kick(x,y){
    macro.fire();
    weather.shot(x??.5,y??.3);
    starlings.shot(hunt.t,2*(x??.5)-1);
    shake=1;impulse=.75;
    sign=-sign;
    const pan=wildlife.shot(hunt.t,hunt.aspect);
    if(pan!==null&&Number.isFinite(pan)){
      hunt.emit('covey',{pan});gusts.drop(pan<0,5,1.24);
    }
  }
  function hit(b){
    macro.impact(b);
    const origin=flight.drop(b);
    air.burst(origin,b.dir,b.hen);
  }
  function tick(dt){
    const t=hunt.t;
    const {aspect,wind}=hunt;
    sunOffset.set(climate.sunX,climate.sunY,climate.sunZ).normalize().multiplyScalar(2.7);
    sun.color.copy(lightColor).lerp(honey,.69*climate.gold).lerp(rainColor,climate.overcast);
    sun.intensity=3.35*(.56+.44*climate.sun)+.54*climate.flash;
    // Passing light on the ears and muzzle follows openings in the canopy.
    const lit=climate.sun*(.58*Math.sin(t*1.49+wind*.5)+.42*Math.sin(t*.91-1.6));
    sun.intensity*=1+.069*lit+.12*climate.sunbreak+.103*climate.gust*climate.sun;
    // The lit wheat becomes a large warm reflector as the sun drops
    // behind the dog. Keep camera-facing fur out of a hard silhouette.
    const rim=climate.gold*climate.gold;
    hemi.intensity=1.16+.392*climate.overcast+.46*climate.flash+.442*rim;
    hemi.color.setRGB(.723+.063*rim,.855-.068*rim,1.-.091*rim);
    hemi.groundColor.setRGB(.571+.27*rim,.319+.168*rim,.165+.053*rim);
    const rec=1.31*Math.exp(-14.8*(1-shake))*Math.sin((1-shake)*17.75);

    shake=clamp(shake-dt*.58);
    impulse=Math.max(0,impulse-dt*10.4);
    director.update(dt,hand);
    hunt.observing=optics.follow&&!optics.zoom&&t-hand.touch>1.6&&t-hand.rustleAt>1.21;
    const shot=optics.cine;
    const head=stance.update(t,dt);
    const bob=.0053*Math.sin(1.614*t)+.0028*Math.sin(.53*t+.1)+.0042*Math.sin(t*4.6)*shot;
    const stride=.0094*Math.sin(1.19*t)+.0056*Math.cos(.417*t)+
      shot*.034*Math.sin(2.16*t)+optics.track*.045*Math.cos(t*2.61);
    camera.position.set(stride+head.x,1.12+bob+head.y,.0075*Math.sin(.72*t)+.028*rec-optics.dolly+head.z);
    const lean=optics.k===1?1:.58;
    camera.rotation.set(pitch-head.y*head.comp+lean*(.00080*Math.sin(t*1.22)+.00065*Math.cos(t*1.74))+.029*rec,
      head.x*head.comp+lean*(.0012*Math.sin(t*.873)-.00048*Math.sin(t*1.95))+.003*rec*sign-.017*optics.pan,
      lean*(.0008*Math.sin(t*.637)+.00041*Math.sin(1.89*t))+.0033*rec*sign+optics.roll-.011*head.dx-.025*head.x,'YXZ');
    camera.updateMatrixWorld();
    macro.update(dt);
    macro.portraits(dt);
    macro.descend(dt);
    if(optics.k!==1){
      const cropW=dims.w/optics.k,cropH=dims.h/optics.k;
      camera.setViewOffset(dims.w,dims.h,(dims.w-cropW)*optics.x,(dims.h-cropH)*optics.y,cropW,cropH);
    }else if(camera.view&&camera.view.enabled)camera.clearViewOffset();
    const dogZ=d.z,dogX=laneX(d.x,dogZ);
    Object.assign(pack,{dogX,dogZ,wind,aspect,demo:hunt.mode==='demo',rise:d.rise,vel:d.vel,run:d.run,
      turn:d.turn,shoulder:d.shoulder??0,snort:d.snort,shake:d.shakeOff,stride:d.stride,carry:d.carry,proud:d.proud,side:d.side,weather:climate,focus:optics.focus,
      zoom:optics.k,height:dims.height,width:dims.width,quality:dims.quality});
    dog.group.position.set(dogX,0,dogZ);
    dog.group.rotation.y=Math.atan2(-dogX,-dogZ)+d.turn;
    Object.assign(behavior,d,{weather:climate,
      eyeLine:Math.atan2(camera.position.x-dogX,camera.position.z-dogZ)-dog.group.rotation.y,
      eyeHeight:Math.atan2(camera.position.y-(.676-(1-d.rise)*.57),camera.position.z-dogZ)});
    wildlife.update(t,dt,pack);
    const interest=wildlife.attention*(hunt.mode==='demo'?ramp(1.09,1.656,t):.65)*(1-d.fetch)*(1-(d.ownerCall||0))*(d.shakeOff>=0?0:1);
    attention=damp(attention,interest,18.4,dt);
    behavior.insect=attention;
    if(attention>.001&&!d.carry){
      const m=wildlife.butterfly;
      const dx=m.x-dogX,dy=m.y-(.676-(1-d.rise)*.57);
      const dz=Math.max(.25,m.z-dogZ);
      behavior.lookX+=attention*(clamp(Math.atan2(dx,dz)*2,-.90,.90)-behavior.lookX);
      behavior.lookY+=attention*(clamp(Math.atan2(dy,dz)*1.17,-.43,.77)-behavior.lookY);
      behavior.curious+=attention*(clamp(dx*4.3,-.94,.94)-behavior.curious);
      behavior.joy+=attention*(.205-behavior.joy);
      behavior.alert=Math.max(behavior.alert,attention);
    }
    const age=t-hand.at;
    const inReach=ramp(.4,.89,d.rise)*(1-d.run)*ramp(1.52,.169,age);
    hand.signal*=Math.exp(-dt*2.76);
    hand.pet=damp(hand.pet,Math.max(hand.signal,ramp(.83,.381,t-hand.touch))*inReach,12.4,dt);
    hand.track=damp(hand.track,inReach*(1-attention)*(1-d.carry),10.5,dt);
    if(hand.track>.003){
      const weight=hand.track*(hunt.mode==='demo'?.88:.316);
      behavior.lookX+=(clamp((hand.x-aim.x)*aspect*3.25,-.97,.97)-behavior.lookX)*weight;
      behavior.lookY+=(clamp((aim.y-hand.y)*1.49,-.42,.73)-behavior.lookY)*weight;
    }
    const start=t-hand.rustleAt;
    const free=(1-d.carry)*(1-d.run)*(1-hand.pet)*(1-(d.ownerCall||0))*ramp(.25,.72,d.rise);
    behavior.hearSide=hand.rustleSide;
    behavior.hear=ramp(.007,.125,start)*ramp(.71,.218,start)*free;
    const turn=ramp(.091,.28,start)*ramp(1.08,.51,start)*free;
    behavior.lookX+=(hand.rustleSide*.929-behavior.lookX)*turn;
    behavior.lookY+=(-.211-behavior.lookY)*turn;
    behavior.curious+=(hand.rustleSide*.684-behavior.curious)*turn;
    behavior.insect*=1-.96*turn;
    behavior.pet=hand.pet;
    if(hand.pet>.36)d.patAt=hunt.t;
    behavior.petSide=hand.petSide;
    dog.update(t,dt,behavior);
    tuft.update(t,dt,behavior,climate);
    dog.mouthSocket.getWorldPosition(attentionPoint);
    aim.r=.219*camera.projectionMatrix.elements[5]*.5/Math.max(1,camera.position.z-attentionPoint.z);
    attentionPoint.y+=.104;
    attentionPoint.z-=.104;
    attentionPoint.project(camera);
    aim.x=attentionPoint.x*.5+.5;
    aim.y=.5-.5*attentionPoint.y;
    quarry.group.visible=d.carry>.008;
    if(quarry.group.visible)quarry.update(t,dt,behavior);
    if(dog.waterAnchors&&dt>0&&d.shakeOff>=0){
      if(d.shakeOff>.212&&t-lastSpritz>1.8){
        lastSpritz=t;
        lens.splash(t,aim.x,aim.y,climate.wet);
      }
      const u=d.shakeOff;
      const peak=ramp(.09,.268,u)*ramp(.94,.56,u);
      for(let i=0;i<2;i++){
        const e=ears[i];
        dog.waterAnchors[i].getWorldPosition(e.p);
        if(t-e.now<.083){
          e.v.subVectors(e.p,e.previous).multiplyScalar(1/dt).clampLength(0,4.3);
          const strength=peak*(.33+.67*clamp(e.v.length()*.41));
          e.acc+=strength*dt*434;
          const n=Math.floor(e.acc);e.acc-=n;
          if(n>0)gusts.fling(e.p,e.v,.54+.73*strength,n);
        }
        e.previous.copy(e.p);e.now=t;
      }
    }
    sun.target.position.set(dogX,.53,dogZ);
    sun.position.copy(sun.target.position).add(sunOffset);
    sky.update(climate.skyTime,climate);
    field.update(t,wind,climate);
    grove.update(t,dt,wind,climate);
    breeze.update(t,dt,pack);
    reeds.update(t,dt,pack);
    flowers.update(t,dt,pack);
    bug?.update(t,dt,pack);
    flight.update(dt);
    air.update(t,dt,wind,dims.height*optics.k,climate);
    margin.update(t,dt,wind,hunt.time-hunt.lastShot);
    impacts.update(dt,wind);
    let focus=5.55+(-dogZ-.176-5.55)*ramp(.002,.573,shot);
    if(optics.track>.001&&!optics.zoom)focus+=(hunt.birds[0].z-focus)*ramp(.002,.653,optics.track);
    if(optics.zoom){
      const cx=optics.probe?.x??optics.cx,cy=optics.probe?.y??optics.cy;
      const b=hunt.birds.find(b=>b.state==='fly'&&Math.hypot((b.x-cx)*aspect,b.y-cy)<.25);
      const q=attentionPoint.copy(wildlife.butterfly).project(camera);
      const dx=(q.x*.5+.5-cx)*aspect,dy=.5-q.y*.5-cy;
      const insect=wildlife.butterflyVisible&&dx*dx+dy*dy<.061;
      const closeUp=(cy>.645||Math.abs(cy-.66)<.056&&Math.abs(cx-.5-d.x)*aspect<.136);
      focus=b?b.z:insect?-wildlife.butterfly.z:macro.bring(cx,cy,closeUp?-dogZ-.132:11.5);
    }
    focus+=camera.position.z;
    if(macro.sniff>.001)focus+=(macro.snoutDepth-focus)*macro.sniff;
    if(macro.dropFocus>.001)focus+=(macro.dropDepth-focus)*macro.dropFocus;
    if(macro.weight>.001){
      const f=ramp(.062,.732,macro.weight);
      focus=1/((1-f)/Math.max(focus,.49)+f/Math.max(.41,macro.depth));
    }
    optics.focus=damp(optics.focus,focus,macro.weight>.11?18.3:shot>.21?17.8:9.6,dt);
    pack.focus=optics.focus;
    starlings.update(t,dt,pack);
    rain.update(climate.skyTime,dt,pack);
    gusts.update(t,dt,wind,dims.height,optics.focus,optics.k);
    weather.update(t,dt,wind,dims.height,optics.focus,climate);
  }
  async function prime(){
    tick(0);
    // The storm shader otherwise gets its first native pipeline and
    // render target exactly as the front arrives. Prime both 3-D banks
    // off-screen without starting a second simulation or weather event.
    const lead={...climate,overcast:.87,rain:.67,curtain:.95};
    sky.update(climate.skyTime,lead);
    sky.project(climate.skyTime,lead,camera,dims);
    sky.update(climate.skyTime,climate);
    quarry.update(0,0,{...d,carry:1});
    await lens.prime(scene,flight.birds);
  }
  function draw(){
    renderer.info.reset();
    sky.project(climate.skyTime,climate,camera,dims);
    sunMap.project(climate.skyTime,climate,dims.quality);
    solarTree.update(hunt.t,sunOffset,dims.quality,climate);
    lens.cast.draw(flight.birds,camera,sunOffset,dims,climate);
    exposure.begin(dims,optics.rate);
    lens.render(scene,hunt.t,{focus:optics.focus,shutter:impulse,flare:.48*impulse**2,cine:optics.nature,
      film:optics.film??1,zoom:optics.k,wind:hunt.wind,quality:dims.quality,strength:optics.sun??1,weather:climate});
    exposure.end();
  }
  function landing(b){
    const pos=b.path.point;
    const x=pos.x*5.60/-pos.z;
    impacts.grass(x,-5.60,.99);
    weather.rise(x,.711,-5.61,.293,5);
    gusts.spray(x,.777,-5.63,1.185,'land');
  }
  function launch(b){
    const x=(b.x-.5)*hunt.aspect*fovSpan*5.66;
    impacts.grass(x,-5.66,.87);
    weather.rise(x,.68,-5.7,.263,3);
    gusts.spray(x,.743,-5.56,.994,'land');
  }
  function test(nx,ny,touch,verify=false){return flight.test(nx,ny,dims.h,touch,verify)}
  function stats(){return {drops:lens.dropCount(),film:optics.film??1,temporal:exposure.samples??0,...renderer.info.render, ...renderer.info.memory,...dims,programs:renderer.info.programs.length}}
  return {stance,front:lens.front,sunMap,solarTree,medium:lens.medium,resize,prime,tick,draw,focus,setFilm,magnify,breeze,macro,cast:lens.cast,dogCue,aim,hand,brush,stroke,comb,exposure,kick,hit,test,miss:impacts.miss,launch,landing,stats,marks:flight.marks,renderer,scene,camera,optics};
}
