import * as T from "three";
import {clamp,pointAtUV,ramp,TAU} from "./math.js";
import {makeLeaf,bladeFrame,breadth,placeFoot} from "./ladybirdLeaf.js";
import {makeBeetle} from "./ladybirdBody.js";
import {makeFlightWings} from "./ladybirdWings.js";

const V=T.Vector3;
const walking=8.035,arrive=9.72,lift=11.34;
const footX=[7.63,-.82,-6.71],footY=[5.86,7.88,6.64];

function approach(t) {
  const a=1-clamp((t-walking)/(arrive-walking));
  return -209*a**1.91-90*a**19+.39*Math.sin(29*t)*Math.sin(Math.PI*a);
}

export function createLadybird(scene) {
  const origin=new T.Group();
  origin.name="Field study • Coccinella septempunctata";
  origin.scale.setScalar(.001);
  const windBend=new V();
  const contacts=Array.from({length:6},()=>new V());
  const feet=Array.from({length:6},()=>new V());
  const shade=new T.Vector4(0,0,1,0);
  const shadows=[new T.Vector4(),new T.Vector4()];
  const uniforms={
    bend:{value:windBend},contact:{value:contacts},visitor:{value:shade},
    coverShadows:{value:shadows},opening:{value:0},
    climate:{value:new T.Vector4(1,0,0,0)},
    lightDir:{value:new V(-.68,.78,.42).normalize()}
  };
  const leaf=makeLeaf(uniforms);
  const {body,pose,covers}=makeBeetle(uniforms);
  const wings=makeFlightWings(body,uniforms);
  body.visible=false;
  origin.add(leaf,body);
  scene.add(origin);
  const pos=new V(),forward=new V(),side=new V(),up=new V();
  const W=new V(),U=new V(),toes=new V();
  const frame=new T.Matrix4(),heading=new T.Quaternion(),inverse=new T.Quaternion();
  const attitude=new T.Euler(),direction=new V();
  const world=new V();
  const sample=new V();
  let cycle=-1,early=Infinity,blocked=false,lastTime=-1;
  const api={update,startle,position:world,visible:false};

  function startle(t) {
    const local=t-60*cycle;
    if(!api.visible || local>=lift-.183 || early!==Infinity)return false;
    early=local;
    return true;
  }

  // The key light hits each opening cover at a different height. Project its
  // longitudinal axis back onto the actual inclined blade before softening.
  function projectCovers(s) {
    const light=uniforms.lightDir.value;
    const slope=1/Math.max(.18,up.dot(light));
    for(let i=0;i<2;i++) {
      const joint=covers[i];
      for(let j=0;j<2;j++) {
        sample.set(j?2.35:-5.62,(i?-1:1)*(j?3.17:2.92),j?6.51:5.32)
          .sub(joint.position).applyQuaternion(joint.quaternion).add(joint.position)
          .applyQuaternion(body.quaternion).add(body.position).sub(pos);
        sample.addScaledVector(light,-sample.dot(up)*slope);
        shadows[i].setComponent(2*j,s+sample.dot(forward));
        shadows[i].setComponent(2*j+1,sample.dot(side));
      }
    }
  }

  // During stance, the longitudinal stride cancels body travel. Each toe
  // stays in the leaf's coordinates until its own tripod enters swing.
  function legs(t,s,run,air) {
    const stride=7.71;
    inverse.copy(body.quaternion).invert();
    for(let i=0;i<6;i++) {
      const r=i%3;
      const sign=i<3?1:-1;
      const strideTime=s/stride+(i%2?.51:.01);
      const phase=strideTime-Math.floor(strideTime);
      const swing=clamp((phase-.606)/.394);
      const excess=stride*(.293-phase+ramp(0,1,swing));
      const explore=i===0?.61*Math.sin(17*t)*ramp(9.89,10.16,t)*ramp(10.62,10.31,t):0;
      const at=s+footX[r]+excess*run+explore;
      const rise=.81*Math.sin(Math.PI*swing)*run+Math.abs(explore)*.31;
      const width=breadth(at);
      const across=sign*Math.min(footY[r]+.24*Math.sin(Math.PI*phase)*run,width*.955);
      placeFoot(leaf,at,across,feet[i]).addScaledVector(up,rise+.012)
        .sub(body.position).applyQuaternion(inverse);
      if(air>0) {
        toes.set(footX[r]-1.48-.27*Math.sin(t*22+i),sign*(footY[r]-.54),
          -.24+.49*air+.25*Math.cos(t*32+i));
        feet[i].lerp(toes,air);
      }
      contacts[i].set(at,across,(1-air)*(1-.9*rise));
    }
  }

  function update(t,dt,pack) {
    const current=Math.floor(t/60);
    if(current!==cycle || t<lastTime) {
      cycle=current;
      early=Infinity;
      blocked=false;
    }
    lastTime=t;
    const local=t-60*cycle;
    const weather=pack.weather||{};
    const wind=pack.wind??.56;
    const aspect=pack.aspect??.8;
    const gold=weather.gold||0;
    uniforms.climate.value.set(weather.sun??1,weather.wet||0,gold,weather.flash||0);
    uniforms.lightDir.value.set(weather.sunX??-.68,weather.sunY??.78,weather.sunZ??.42).normalize();
    const anchor=.762+.016*ramp(1.12,.63,aspect);
    pointAtUV(anchor,.801,1.23,aspect,origin.position);
    origin.position.x-=.00138;
    origin.position.y-=.00257;
    origin.position.z-=.00326;

    const age=local-Math.min(lift,early+.184);
    if(local>=walking&&age<1.151&&(weather.rain||0)>.018)blocked=true;
    const seen=local>=walking && age<1.151 && !blocked && (weather.rain||0)<.019;
    const spring=blocked?0:age<0?-1.46*ramp(8.04,9.67,local):
      Math.exp(-5.66*age)*(-1.46*Math.cos(32*age)+1.79*Math.sin(32*age));
    const strength=.48+wind*.92;
    windBend.set((4.69*Math.sin(2.37*t+.68)+.63*Math.sin(t*12.11))*strength,
      (1.38*Math.cos(t*2.13)+.37*Math.sin(11.91*t))*strength+spring,
      (1.65*Math.sin(3.32*t+1.13)+.67*Math.sin(7.33*t))*strength);
    api.visible=body.visible=seen;
    if(!seen) {
      // Near the right-hand lane the returning chest parts this oat
      // stem. Relax it when the delivery ends, before the insect shot.
      const x=.5+(pack.dogX??0)/(.72794*aspect*Math.max(2,-(pack.dogZ??-3)));
      const lean=ramp(.184,.045,Math.abs(x-anchor))*ramp(.18,.98,pack.rise??0)*ramp(.17,.94,pack.carry??0);
      origin.position.y-=.062*lean;
      origin.position.x+=.029*lean;
      shade.w=0;
      world.copy(origin.position).addScaledVector(windBend,.0008);
      return;
    }

    const crawl=approach(Math.min(early,local));
    const run=ramp(-.06,-2.53,crawl)*ramp(-.145,-.21,age);
    const opening=ramp(-.222,-.044,age);
    const spread=ramp(-.128,-.014,age);
    const liftOff=ramp(0,.127,age);
    const shake=TAU*crawl/7.71;
    const nod=.086*Math.sin(t*9.4)+.029*Math.sin(t*4.1)+.031*run*Math.sin(shake*2);
    bladeFrame(crawl,windBend,pos,forward,side,up);
    body.position.copy(pos).addScaledVector(up,.087+nod-.135*opening);
    body.quaternion.setFromRotationMatrix(frame.makeBasis(forward,side,up));
    const rolling=.037*run*Math.sin(shake)+.023*Math.sin(t*4.14);
    attitude.set(rolling,-.024-.048*opening,.079*Math.sin(t*6.31)+.083*run*Math.sin(shake*.21),"ZYX");
    body.quaternion.multiply(heading.setFromEuler(attitude));
    legs(local,crawl,run,liftOff);
    const a=Math.max(age,0);
    const d=a*a;
    if(a>0) {
      // First the feet extend, then the animal banks toward open sky.
      // If startled while climbing the steep part, push off along the local
      // normal. The launch direction at the tip would run into the stalk.
      const liftSpeed=44+63*ramp(0,-95,crawl)+28*ramp(-102,-187,crawl);
      const push=Math.max(0,liftSpeed-up.dot(direction.set(-81,121,11)));
      body.position.x+=-81*a-165*d-283*d*a;
      body.position.y+=121*a+27*d+662*d*a;
      body.position.z+=11*a-294*d-81*d*a;
      body.position.addScaledVector(up,a*push);
      direction.set(-81-330*a-849*d,121+54*a+1986*d,11-588*a-243*d)
        .addScaledVector(up,push).normalize();
      W.crossVectors(up,direction).normalize();
      U.crossVectors(direction,W);
      heading.setFromRotationMatrix(frame.makeBasis(direction,W,U));
      body.quaternion.slerp(heading,ramp(0,.238,a)*.91);
      body.rotateX(liftOff*(.294*Math.sin(13*a)+.061*Math.sin(38*a)));
    }
    shade.set(crawl,0,1+1.87*ramp(.002,.073,a),ramp(.095,0,a));
    wings(age,spread,ramp(-.043,.049,age));
    pose(t,feet,opening,liftOff);
    uniforms.opening.value=opening;
    if(opening>.001&&shade.w>.001)projectCovers(crawl);
    world.set(-.14,0,4.22).applyQuaternion(body.quaternion)
      .add(body.position).multiplyScalar(.001).add(origin.position);
  }

  return api;
}
