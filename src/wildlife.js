import * as T from 'three';
import {clamp,ramp,bell,mix,damp,random,fovSpan} from './math.js';
import {createButterfly} from './wildlifeButterfly.js';
import {createFlower} from './wildlifeFlower.js';
import {createFlock} from './wildlifeFlock.js';
import {createFireflies} from './wildlifeFireflies.js';
import {daylight} from './wildlifeMesh.js';

const {sin,cos,atan2,exp,hypot}=Math;
const V=()=>new T.Vector3();
const times=[-1.45,-.87,-.45,0,.46,.92,1.32,1.82,2.27,2.73,3.16,3.58,4.07,4.52,
  4.81,4.99,5.14,7.12,7.25,7.49,7.89,8.31,8.84,9.32];
const meeting=[1.82,2.24,2.55,2.79,3.01,3.145,3.305,3.46,3.605,3.78,3.972,4.24,4.52,4.81,4.99];
const forage=0,bask=1,roost=2,flitTime=1.29;

// Time-parameterised cubic interpolation. Tangents are in metres/second,
// so the glide into the flower doesn't have a speed discontinuity.
function sample(points,t,out,knots=times){
  let i=0;
  const n=points.length-1;
  if(t<=knots[0])return out.copy(points[0]);
  if(t>=knots[n])return out.copy(points[n]);
  while(knots[i+1]<t)i++;
  const a=Math.max(0,i-1),b=Math.min(n,i+2);
  const h=knots[i+1]-knots[i],u=(t-knots[i])/h,k=u*u*(3-2*u);
  const f=u*(1-u)*(1-u)*h/(knots[i+1]-knots[a]);
  const g=u*u*(u-1)*h/(knots[b]-knots[i]);
  return out.copy(points[i]).multiplyScalar(1-k-g).addScaledVector(points[i+1],k+f)
    .addScaledVector(points[a],-f).addScaledVector(points[b],g);
}
const angle=a=>atan2(sin(a),cos(a));

export function createWildlife(scene,grove){
  const sky=daylight(),flock=createFlock(scene,grove,sky),flower=createFlower(scene,sky);
  const fireflies=createFireflies(scene,flower,sky.keyDirection);
  const {mesh,motion}=createButterfly(sky);
  mesh.visible=false;
  scene.add(mesh);
  const api={update,shot,startle,butterfly:mesh.position,flowerTip:V(),attention:0,
    get butterflyVisible(){return mesh.visible}
  };
  const r=random(103018),points=times.map(V),v=V(),p=mesh.position,before=V(),after=V();
  const visit=meeting.map(V),probe=V(),visitOrigin=V();
  const origin=V(),momentum=V(),haven=V();
  let start=0,rate=1,pass=0,wake=Infinity,escape=Infinity,side=1;
  let yaw=0,bank=0,pitch=0,ready=false,eyeX=0,eyeZ=-4.05;
  let drift=0,weight=0,close=0;
  let shelter=false,diving=false,kind=forage,lastShot=-100,coverLane=-.219;
  let brushed=-100,hold=0,flitSide=1,flitSpan=0,flitLift=0,flitDepth=0;

  function takeFlight(t,aspect,storm){
    api.attention=0;
    if(mesh.visible&&ready&&!Number.isFinite(escape)){
      escape=t;origin.copy(p);momentum.copy(v).clampLength(0,1.48);
      side=p.x<0?-1:1;
      diving=storm;
      if(storm){
        const span=4.93*fovSpan*aspect;
        coverLane=side*clamp((side*(p.x+.394)+.259)/span,.124,.37);
        haven.set(coverLane*span,.229,-4.93);
      }else wake=t+4.3+3.86*r();
    }
  }
  function startle(t,aspect=.8,hard=false){
    if(!mesh.visible||!ready||shelter||Number.isFinite(escape))return false;
    if(hard){takeFlight(t,aspect,false);return true}
    if(t-brushed<flitTime+.396)return false;
    api.attention=0;
    // A hand near the flower only sends it up and around the visitor.
    // Pause the feed so the return point is still the swaying flower.
    brushed=t;hold=motion.w>.78?flitTime:0;start+=hold;
    flitSide=p.x<0?1:-1;
    flitSpan=clamp(-p.z*aspect*fovSpan*.174,.118,.362);
    flitLift=clamp(1.142-p.y,.062,.236);
    flitDepth=clamp((-p.z-1.49)*.49,.048,.297);
    return true;
  }
  function flit(age,aspect,out){
    const k=ramp(0,.413,age)*ramp(flitTime,.576,age);
    const lift=ramp(0,.276,age)*ramp(flitTime,.419,age);
    out.z+=k*flitDepth*(.802-.417*sin(7.28*age));
    const room=clamp(-out.z*aspect*fovSpan*.413-flitSide*out.x,0,flitSpan);
    out.x+=flitSide*room*k*(.756+.313*cos(6.15*age+.084));
    out.y+=lift*flitLift*(.832+.183*sin(9.14*age-.651));
  }
  function shot(t,aspect){
    lastShot=t;
    fireflies.shot(t);
    takeFlight(t,aspect,false);
    return flock.shot(t,aspect);
  }
  function flyAway(a,out){
    // Carry momentum through the first reflex. The insect springs up, turns
    // away from the centre of the opening, and dives behind the next row.
    const age=Math.max(0,a),coast=.098*(1-exp(-10.2*age)),u=age-coast;
    out.copy(origin).addScaledVector(momentum,coast);
    if(diving){
      // The first gust blows the insect downwind. It recovers briefly
      // before slipping low under the arch of the back row of leaves.
      const k=ramp(0,1.083,u);
      out.x=mix(out.x,haven.x,k)+.189*sin(Math.PI*k);
      out.y=mix(out.y,haven.y,ramp(.093,1.117,u))+.174*(1-exp(-12*u))*exp(-3.1*u);
      out.z=mix(out.z,haven.z,k);
      return;
    }
    out.x+=side*(1.17*u+.078*sin(7.7*u));
    const lift=.286*(1-exp(-12.6*u))*exp(-1.39*u);
    out.y=mix(out.y+lift,.238+.038*sin(4.6*u),ramp(.31,1.127,u));
    out.z-=.77*u+1.39*u*u;
  }

  function route(tip,aspect){
    // A pass across the dog's sightline, a shallow arc towards the lens,
    // then a slow landing on the same moving flower as its supporting stem.
    const mirror=kind===bask?(coverLane>0?-1:1):pass%2===0?1:-1;
    const lane=clamp(aspect/.67,.62,1.2);
    const z0=clamp(-eyeZ,3.8,4.47),offset=z0-4.05;
    const near=pass%3===1?.46:0;
    const at=(i,x,y,d,follow=0)=>{
      const limit=.415*d*aspect*fovSpan;
      const pos=x*mirror*lane+eyeX*follow*d/z0;
      points[i].set(clamp(pos,-limit,limit),y+drift*follow,-d-offset*follow);
    };
    const a=tip.x;
    if(kind===bask){
      // Back out of the same shelter, out to the patch of sun in the
      // clearing, and then a wide braking turn above the open flowers.
      const h=coverLane*aspect*fovSpan;
      points[0].set(4.93*h,.229,-4.93);
      points[1].set(4.14*h,.759,-4.274);
      points[2].set(mix(3.57*h,-.389*lane*mirror,.62),.912,-3.91);
      at(3,-.546,1.047,3.58,.24);
      at(4,-.491,1.025,3.34,.42);
      at(5,-.254,.941,3.28,.69);
      at(6,.012,.886,3.39,.79);
      at(7,.171,.979,3.18,.68);
      at(8,.074,1.042,2.67,.32);
      at(9,-.244,1.013,2.08);
      at(10,-.144,1.081,1.56);
      at(11,.121,1.035,1.911);
      points[12].set(.58*a,.987,-2.69);
      points[13].set(Math.min(.937*a,.387*3.49*aspect*fovSpan),.961,-3.49);
      points[14].set(a+.037,tip.y+.093,tip.z+.043);
    }else if(kind===roost){
      // In the low light the turns are slower and much closer to the
      // grass. Land facing the other way on the shorter side flower.
      at(0,-.921,.211,5.21);
      at(1,-.838,.728,4.25);
      at(2,-.663,.823,3.86,.32);
      at(3,-.408,.908,3.44,.58);
      at(4,-.391,.858,3.09,.43);
      at(5,-.267,.834,2.77,.24);
      at(6,-.042,.927,2.62,.21);
      at(7,.216,.915,2.33,.12);
      at(8,.187,.974,2.04);
      at(9,-.117,.986,1.86);
      at(10,-.274,.935,2.37);
      at(11,-.171,.833,2.78,.14);
      points[12].set(.41*a-.091,.864,-3.24);
      points[13].set(a-.172,.838,-3.41);
      points[14].set(a-.061,tip.y+.082,tip.z+.062);
    }else{
      at(0,-1.06,.22,4.89);
      at(1,-.86,.834,4.05,.24);
      at(2,-.56,.931,3.39,.43);
      at(3,-.304,.894,2.73,.57);
      at(4,-.217,.974,3.18,.85);
      at(5,-.102,.883,3.38,.96);
      at(6,.072,.913,3.49,.98);
      at(7,.249,.965,3.22,.89);
      at(8,.092,1.017,2.79+near*.55,.57);
      at(9,-.211,.931,2.16+near,.18);
      at(10,-.113,.994,1.58+near);
      at(11,.168,.957,1.92+near);
      points[12].set(.64*a,.921,-2.63-near*.54);
      points[13].set(Math.min(1.014*a,.391*3.29*aspect*fovSpan),.908,-3.29);
      points[14].set(Math.min(a+.043,.413*(-tip.z-.093)*aspect*fovSpan),tip.y+.066,tip.z+.093);
    }
    for(let i=15;i<19;i++)points[i].set(a+(kind===roost?-.011:.011),tip.y+.0087,tip.z+.0034);
    if(kind===roost){
      points[19].set(a+.073,tip.y+.142,tip.z+.094);
      points[20].set(a+.039,.932,tip.z+.28);
      points[21].set(.71*a,.858,-3.747);
      points[22].set(.78*a,.771,-4.235);
      points[23].set(a,.201,-4.812);
      return;
    }
    points[19].set(a-.094,tip.y+.149,tip.z+.041);
    points[20].set(a-.35,.884,tip.z+.239);
    points[21].set(.59*a-.16,.969,-3.85);
    points[22].set(.18*a-.25,.833,-4.63);
    points[23].set(-.46,.206,-5.15);
  }

  // Only the undisturbed opening has a close encounter. The curve follows
  // the bridge of the raised muzzle, keeping the wings clear of both eyes.
  function greet({x,y:h,z},aspect,tip){
    const lane=clamp(aspect/.67,.71,1.12);
    visit[0].copy(points[7]);
    visit[1].set(x+.073*lane,.948,z+.734);
    visit[2].set(x-.159*lane,.961,z+.552);
    visit[3].set(x-.194*lane,.879,z+.452);
    visit[4].set(x-.095,h+.096,z+.402);
    visit[5].set(x-.047,h+.021,z+.358);
    visit[6].set(x-.009,h-.013,z+.352);
    visit[7].set(x+.013,h+.019,z+.36);
    visit[8].set(x+.066,h+.156,z+.461);
    visit[9].set(x+.118*lane,.917,z+.537);
    visit[10].set(x+.225*lane+.119*Math.max(0,tip.x-x-.69),.935,z+.594);
    visit[11].set(mix(x,tip.x,.44)+.104,.887,-3.18);
    visit[12].set(Math.min(mix(x,tip.x,.756)+.121,points[13].x),.908,-3.29);
    visit[13].copy(points[14]);
    visit[14].copy(points[15]);
  }
  function position(u,out){
    sample(points,u,out);
    if(close>0){
      const approach=close*ramp(1.82,2.4,u)*ramp(4.99,4.81,u);
      out.lerp(sample(visit,u,probe,meeting),approach);
    }
  }

  function update(t,dt,{wind=.55,aspect=.8,dogX=0,dogZ=-4.05,ownerCall=0,pet=0,rise=0,carry=0,run=0,demo=true,weather}={}){
    const rain=weather?.rain??0,gold=weather?.gold??0,wet=weather?.wet??0;
    const squall=weather?.squall??0,sunbreak=weather?.sunbreak??0,rainbow=weather?.rainbow??0;
    sky.keyDirection.value.set(weather?.sunX??-.73,weather?.sunY??.74,weather?.sunZ??-.31).normalize();
    sky.light.value.set(weather?.sun??1,weather?.overcast??0,gold,weather?.flash??0);
    sky.dew.value.set(wet,rain,sunbreak,t);
    flock.update(t,dt,wind,aspect);
    // Hysteresis prevents uncertain little reversals on the leading and
    // trailing edges of a shower. A sunlit gap lets it out a little sooner.
    const exposure=rain*(1-.64*sunbreak*rainbow);
    const next=gold>.428?roost:wet>.28||rainbow>.43?bask:forage;
    if(!shelter&&(exposure>.311||rain>.54||squall>.385)){
      shelter=true;
      takeFlight(t,aspect,true);
    }else if(shelter&&exposure<.208&&rain<.458&&squall<.32){
      shelter=false;
      wake=Math.max(t+.163,lastShot+1.62,Number.isFinite(escape)?escape+1.52:0);
    }
    if(!ready&&!pass)kind=next;
    if(!shelter&&t>=wake){
      pass++;rate=.93+r()*.21;drift=.054*(r()-.35);
      kind=next;
      if(kind===roost)rate*=.929;
      start=t+1.45/rate;escape=wake=Infinity;ready=false;
    }
    const age=t-brushed,touched=age>=0&&age<flitTime;
    const flutter=touched?ramp(0,.074,age)*ramp(flitTime,flitTime-.116,age):0;
    const raw=(t-start+Math.max(0,hold-age))*rate,extra=kind===roost?2.27:kind===bask?.49:0;
    const u=raw-extra*clamp((raw-5.18)/(1.9+extra)),flee=t-escape,scared=flee>=0;
    const landing=ramp(4.84,5.02,u)*ramp(7.39,7.20,u);
    const seated=landing*(1-flutter)*(scared?ramp(.081,0,flee):shelter?0:1);
    const load=seated*(1+.4*bell(u,5.045,.061));
    weight=damp(weight,load,27,dt);
    const tip=flower.update(t,wind,aspect,dogX,dogZ,rise,weight,carry,run,dt,kind===roost);
    api.flowerTip.copy(tip);
    fireflies.update(t,dt,wind,aspect,dogX,dogZ,rise,run,gold,rain);
    api.attention=0;
    if(!scared&&u>9.32&&!shelter){
      if(wake===Infinity)wake=t+2.96+4.29*r();
      // The first stirring of the reeds can flush a resting butterfly.
      if(squall>.064&&squall<.31&&gold<.3&&wet<.2)wake=Math.min(wake,t+.213);
      if(kind!==roost&&next===roost)wake=Math.min(wake,t+.361);
    }
    mesh.visible=scared?flee<1.31:!shelter&&u>=-1.45&&u<=9.32;
    if(!mesh.visible)return;
    // If play starts halfway through the close shot, the hound may duck.
    // Finish that arc at its last height instead of snapping to a new depth.
    if(pass||kind!==forage||scared||u>4.99)close=0;
    else if(demo&&!carry&&!run&&rise>.61){
      close=1;
      visitOrigin.set(dogX,.676-.57*(1-clamp(rise,.87,1.08)),dogZ);
    }else if(u<1.82)close=0;
    const hoverNear=close*ramp(2.78,3.08,u)*ramp(3.65,3.435,u)*(1-flutter);
    if(scared){
      flyAway(flee,p);
      flyAway(flee-.021,before);flyAway(flee+.021,after);
    }else{
      eyeX=ready?damp(eyeX,dogX,3.9,dt):dogX;
      eyeZ=ready?damp(eyeZ,dogZ,4.6,dt):dogZ;
      route(tip,aspect);
      if(close){
        probe.copy(visitOrigin);
        const occupied=clamp((ownerCall||0)+.83*pet);
        probe.x+=.127*occupied;probe.y+=.21*occupied;
        greet(probe,aspect,tip);
      }
      position(u,p);
      position(u-.021,before);position(u+.021,after);
      if(touched){
        flit(age,aspect,p);
        flit(age-.021/rate,aspect,before);flit(age+.021/rate,aspect,after);
      }
    }
    v.subVectors(after,before).multiplyScalar((scared?1:rate)/.042);
    const speed=hypot(v.x,v.z),hover=scared?0:ramp(1.73,.38,speed);
    const gust=ramp(.229,.409,squall);
    const phase=1.57+t*39.24+.60*sin(4.62*t)+.18*sin(10.29*t)+1.71*gust+
      (scared?14.73*flee:touched?2*Math.PI*ramp(0,.823,age):0);
    // A last small flare before the feet take the weight of the body.
    const brake=.51*bell(u,4.86,.174);
    const glide=scared?0:(1-.81*gust)*(1-.81*flutter)*Math.max(.81*bell(u,.48,.15),.62*bell(u,1.24,.142),.95*bell(u,2.61,.267),
      mix(.86,.51,close)*bell(u,3.38,.17),.49*hoverNear,.69*bell(u,4.12,.17),brake,.86*bell(u,8.29,.25));
    const fan=bell(u,5.74,.19)+.64*bell(u,6.69,.28);
    // Basking requires an open dorsal surface. At dusk the wings slowly
    // close over the back and only part again just before taking off.
    const sunTurn=kind===bask?ramp(5.16,5.87,u)*ramp(7.32,6.87,u):0;
    const shiver=kind===bask?.18*bell(u,5.34,.118)*sin(59.1*t):0;
    const open=kind===bask?.973-.445*ramp(5.08,5.43,u)+.176*fan+.049*sin(t*4.6)+shiver:
      kind===roost?1.39-.56*bell(u,5.37,.22)-.361*bell(u,7.12,.13)+.029*sin(t*5.7):
      1.336-.68*fan+.046*sin(t*6.4);
    const rest=seated*(1-.13*bell(u,5.21,.083));
    const arc=mix(.66-.073*hover-.51*glide,.015,rest);
    motion.set(phase,mix(.703+.067*hover+.312*glide,open,rest),arc,seated);
    const air=(1-seated)*(scared?ramp(0,.071,flee):1);
    const jitter=air*(1-.71*glide)*(1-.84*hoverNear);
    p.x+=air*(.012*cos(7.72*t)+.022*wind)*(1-.87*hoverNear);
    p.y+=jitter*(.016*sin(11.71*t)+.011*sin(17.13*t)+.0048*sin(phase-1.16));
    p.z+=jitter*.018*cos(t*9.42);
    if(hoverNear){
      const puff=bell(u,3.224,.053)+1.39*bell(u,3.431,.059);
      p.y+=.009*puff;p.z+=.014*puff;
    }
    if(scared&&Math.abs(p.x)>-.5*p.z*fovSpan*aspect+.072)mesh.visible=false;
    // Bank toward a turn, with a softer lift of the thorax than the wings.
    const turnIn=scared?seated:(1-flutter)*ramp(4.59,4.89,u)*ramp(7.39,7.2,u);
    let face=atan2(-v.z,v.x);
    face+=angle((kind===roost?.337:2.846+(.69+.087*sin(4.3*t))*sunTurn)-face)*turnIn;
    face+=angle(-.152-face)*.73*hoverNear;
    const turn=ready?angle(face-yaw):0;
    const roll=air*(1-.76*turnIn)*clamp(-turn*.63+.28*sin(4.46*t+.68)+.23*sin(t*7.13),-.74,.74)
      -.126*sunTurn*seated;
    const lift=mix(.246+.119*hover+.136*hoverNear+
      clamp(.46*atan2(v.y,.34+speed),-.38,.49)+.104*glide,.006+.053*sunTurn,seated);
    if(!ready){yaw=face;pitch=lift;bank=roll;ready=true}
    else{
      yaw+=clamp(turn*(1-exp(-dt*(scared?14:9))),-dt*7.64,dt*7.64);
      bank=damp(bank,roll,9.6,dt);
      pitch=damp(pitch,lift,12.4,dt);
    }
    // Pivot around the feeding tube, keeping its tip over one floret
    // while the body turns broadside to the returning sun.
    if(kind===bask&&seated&&!scared){
      p.x+=.0115*(cos(2.846)-cos(yaw))*seated;
      p.z+=.0115*(sin(yaw)-sin(2.846))*seated;
    }
    mesh.rotation.set(bank,yaw,pitch+.086*arc*cos(phase-.61)+.012*seated*sin(t*8.44),'YZX');
    if(!scared){
      const d=hypot(p.x-dogX,p.y-.69,p.z-dogZ-.18);
      const watch=Math.max(ramp(-.27,.46,u)*ramp(2.62,1.83,u),demo?close*ramp(1.83,2.48,u)*ramp(4.31,3.88,u):0);
      api.attention=(1-flutter)*watch*ramp(1.34,.63,d)*
        ramp(.25,.79,rise)*(1-clamp(carry))*(1-clamp(run));
    }
  }
  return api;
}
