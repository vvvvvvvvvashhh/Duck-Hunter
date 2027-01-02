import * as T from 'three';
import {makeFrameSet} from './hound-mesh.js';
import {clamp,damp,ramp,bell,mix,TAU} from './math.js';
import {upland} from './fieldSlope.js';

// +Z is forward in the dog's frame. All constraints are evaluated in
// world metres, so a planted foot doesn't travel with the torso.
const V=T.Vector3;
const {cos,sin,abs,sqrt,max,min,hypot,atan2}=Math;
const wrap=x=>atan2(sin(x),cos(x));
const angle=(a,b,k)=>a+wrap(b-a)*k;
const ground=(x,z)=>upland(x,-z);
const v=()=>new V();
const up=new V(0,1,0);
const temp=v(),side=v(),normal=v(),axis=v(),frame=new T.Matrix4();
function basis(bone,point,tangent,right){
  axis.copy(tangent).normalize();
  normal.crossVectors(axis,right).normalize();
  side.crossVectors(normal,axis);
  bone.position.copy(point);
  bone.quaternion.setFromRotationMatrix(frame.makeBasis(side,normal,axis));
}
function advance(p,bearing,x,y,z){
  const s=sin(bearing),c=cos(bearing);
  p.x+=x*c+z*s;p.y+=y;p.z+=z*c-x*s;
  return p;
}
function align(frames,points,right){
  for(let i=0;i<frames.length;i++){
    temp.subVectors(points[min(i+1,points.length-1)],points[max(0,i-1)]);
    basis(frames[i],points[i],temp,right);
  }
}
function createFoot(i){
  const front=i<2,sign=i%2?1:-1;
  return {front,sign,i,side:v(),sole:v(),from:v(),target:v(),rest:v(),rate:v(),last:v(),brake:0,
    shoulder:v(),joint:v(),wrist:v(),toe:v(),normal:v(),
    grounded:true,phase:0,since:0,takeoff:0,airtime:0,direction:0,goalYaw:0,yaw:0,travel:0,
    weight:0,lift:0,stamp:0,contact:false,stepLength:0};
}
function clampHeight(p){
  p.y=ground(p.x,p.z)+.001;return p;
}
function launch(leg,t,speed,omega,shuffle,period,gallop){
  const run=ramp(.35,2.95,speed);
  leg.from.copy(leg.sole);
  leg.direction=leg.yaw;
  leg.takeoff=t;
  leg.grounded=false;
  const late=ramp(.107,.18,leg.sole.distanceTo(leg.rest));
  const sweep=(.418+.053*gallop-.04*run)*period*(1.-.221*late);
  leg.airtime=shuffle?.154:clamp(sweep,.072,.162);
  leg.hurry=late;
  leg.curve=omega;
  const stanceHorizon=min(.126/max(.01,speed),clamp((period-leg.airtime)*.508,.026,.098)/(1.+abs(omega)*.048));
  leg.hold=stanceHorizon;
  const lead=(leg.airtime+stanceHorizon)*(1.-.59*leg.brake);
  const predicted=leg.target.copy(leg.rest);
  predicted.addScaledVector(leg.rate,lead*(shuffle?.42:.868));
  clampHeight(predicted);
  leg.goalYaw+=omega*lead*.63;
  leg.stepLength=leg.sole.distanceTo(leg.target);
  leg.travel=max(.036,leg.stepLength);
}
function swing(leg,t,dt,speed,mate,right){
  leg.contact=false;
  if(leg.grounded){leg.lift=0;return}
  const a=clamp((t-leg.takeoff)/leg.airtime);
  // The heel breaks contact first. At mid swing the toes fold under the
  // palm. The leg straightens just before the pad accepts the load.
  const p=ramp(.002,.981,a+.29*leg.hurry*a*(1.-a));
  // A flying foot can redirect before extension. The loaded paw stays
  // fixed. This handles a new quarry off the opposite shoulder.
  if(a<.814){
    const look=(1.-a)*leg.airtime+leg.hold;
    // The outside leg sweeps a larger arc than the centre of mass.
    // Predict along the curve, limiting only the projected support.
    const speed=leg.rate.length();
    const ahead=min(.135/max(.01,speed)+(1-a)*leg.airtime,look)*.965*(1.-.771*leg.brake);
    temp.copy(leg.rate).applyAxisAngle(up,.43*ahead*leg.curve).multiplyScalar(ahead).add(leg.rest);
    leg.target.lerp(temp,1.-Math.exp(-dt*32.6));
    clampHeight(leg.target);
  }
  // Keep an outside lane around a supporting paw during a pivot. Alter
  // the swing destination only. A loaded foot never slides to make room.
  const neighbour=mate.grounded?mate.sole:mate.target;
  const dx=leg.target.x-neighbour.x,dz=leg.target.z-neighbour.z;
  const across=(dx*right.x+dz*right.z)*leg.sign;
  const along=dz*right.x-dx*right.z;
  const room=.117*ramp(.145,.04,abs(along));
  if(across<room&&room>.001){
    const push=min(.072,max(.0,room-across)*ramp(-.166,-.027,across));
    leg.target.addScaledVector(right,leg.sign*push);
    clampHeight(leg.target);
  }
  const legSpeed=ramp(.46,2.63,speed);
  const h=sin(Math.PI*a);
  leg.lift=h*h;
  leg.sole.lerpVectors(leg.from,leg.target,p);
  leg.sole.y=max(leg.sole.y,ground(leg.sole.x,leg.sole.z)+.001)+h*h*(.032+.031*ramp(.07,.27,leg.travel)+.041*legSpeed)*(1.-.225*a);
  if(mate.grounded){
    const gap=hypot(leg.sole.x-mate.sole.x,leg.sole.z-mate.sole.z);
    const stepOver=.069*ramp(.103,.033,gap)*ramp(.025,.231,a)*ramp(.977,.738,a);
    leg.sole.y=max(leg.sole.y,mate.sole.y+stepOver);
  }
  leg.yaw=angle(leg.direction,leg.goalYaw,p);
  if(a>=1){
    leg.since=t;
    leg.contact=true;
    leg.grounded=true;
    leg.stamp+=1;
    leg.sole.copy(leg.target);
  }
}
function swingClearance(left,right,axis){
  if(left.grounded&&right.grounded)return;
  const dx=right.sole.x-left.sole.x,dz=right.sole.z-left.sole.z;
  const span=dx*axis.x+dz*axis.z;
  const along=dz*axis.x-dx*axis.z;
  const depth=right.sole.y-left.sole.y;
  // A soft, forgiving separation plane turns each airborne paw away
  // before it enters the partner's lane. The parabola contains the
  // 92 mm contact sphere, including a toe passing above the other.
  // A sphere test alone can switch sides in one frame at a fast pivot.
  const extra=.096-3.64*(along*along+depth*depth)-span;
  if(extra<=-.012)return;
  const deficit=extra>=.012?extra:(extra+.012)*(extra+.012)/.048;
  const share=right.grounded?1:left.grounded?0:(left.lift+.05)/(left.lift+right.lift+.1);
  if(share>0){
    left.sole.addScaledVector(axis,-deficit*share);
    left.sole.y=max(left.sole.y,ground(left.sole.x,left.sole.z)+.001);
  }
  if(share<1){
    right.sole.addScaledVector(axis,deficit*(1-share));
    right.sole.y=max(right.sole.y,ground(right.sole.x,right.sole.z)+.001);
  }
}
// Intersection of the upper and lower limb spheres. Bend in the pole
// plane, elbow to the rear, stifle to the front. Never mirror a knee.
const line=v(),pole=v();
function joint(a,b,forward,out,front,wipe=0){
  const l=front?.153:.17,m=front?.177:.198;
  line.subVectors(b,a);
  const d=max(.012,line.length());
  line.multiplyScalar(1/d);
  const f=(l*l-m*m+d*d)/(2*d);
  const h=sqrt(max(.0002,l*l-f*f));
  pole.copy(forward).multiplyScalar(front?-1:1);
  pole.y-=1.46*wipe;
  pole.addScaledVector(line,-line.dot(pole)).normalize();
  return out.copy(a).addScaledVector(line,f).addScaledVector(pole,h);
}
const muzzleQ=new T.Quaternion(),pawQ=new T.Quaternion(),pawEuler=new T.Euler(),fold=v();
function articulate(l,rig,root,heading,forward,right,squat,load,weight,wipe=0,snout=null,shy=0){
  const front=l.front,s=l.sign,step=l.lift;
  const sweep=temp.subVectors(l.sole,root).dot(forward);
  // A canine scapula glides on the thorax. Advancing the socket extends
  // the stride without ever translating a loaded toe over the ground.
  const reach=clamp((sweep-(front?.016:-.036))*.309,-.043,.057);
  const turn=wrap(l.yaw-heading);
  const lateral=(front?.088:.086)*s;
  const rot=angle(heading,l.yaw,.284);
  l.side.set(cos(rot),0,-sin(rot));
  const socket=advance(l.shoulder.copy(root),heading,lateral+(front?.001:.004)*s,
    (front?.0:-.004)+.016*step-.007*weight+.011*abs(turn),reach+(front?.016:-.011));
  const paw=l.sole;
  const stretch=ramp(.062,.236,-sweep);
  const ankle=advance(l.wrist.copy(paw),angle(l.yaw,heading,.41),s*.003,
    (front?.087:.131+.011*stretch)-squat*(front?.016:.031)+step*.005,
    (front?-.015:-.062+.063*stretch)-step*(front?.019:.028)-squat*.015);
  if(l.i===0&&shy)advance(ankle,heading,0,-.043*shy,-.044*shy);
  // The carpus travels outside the cheek. The paw clears the nose
  // before crossing the bridge, then settles down into the coat.
  const loop=wipe?sin(Math.PI*wipe):0;
  if(wipe){
    fold.set(.098,.025,-.024).applyQuaternion(muzzleQ).add(snout);
    ankle.lerp(fold,wipe).addScaledVector(right,.073*loop);
    ankle.y+=.172*loop*wipe;
    socket.addScaledVector(forward,.041*wipe).addScaledVector(right,.027*wipe);
  }
  const d=socket.distanceTo(ankle),excess=max(0,d-(front?.327:.365));
  if(excess>0)socket.lerp(ankle,min(.41,excess/d));
  const elbow=joint(socket,ankle,forward,l.joint,front,wipe);
  elbow.addScaledVector(l.side,(.004+.013*squat+.046*wipe)*s);
  l.toe.copy(paw);
  advance(l.toe,l.yaw,0,.022,-.007);
  const q=.033;
  if(l.slopeX!==paw.x||l.slopeZ!==paw.z){
    const nx=ground(paw.x-q,paw.z)-ground(paw.x+q,paw.z);
    const nz=ground(paw.x,paw.z-q)-ground(paw.x,paw.z+q);
    l.normal.set(nx,q*2,nz).normalize();
    l.slopeX=paw.x;l.slopeZ=paw.z;
  }
  temp.set(sin(l.yaw),0,cos(l.yaw));
  temp.y=-(l.normal.x*temp.x+l.normal.z*temp.z)/l.normal.y;
  const curl=step*clamp(l.travel*2.21,.21,.74);
  temp.y-=curl;
  side.crossVectors(l.normal,temp).normalize();
  const f=rig.paw;
  f.position.copy(paw);
  normal.crossVectors(temp,side).normalize();
  frame.makeBasis(side,normal,temp.normalize());
  f.quaternion.setFromRotationMatrix(frame);
  if(front)rig.digits.rotation.x=.415*ramp(.82,1,wipe);
  if(wipe){
    fold.set(.034,.029,.007).applyQuaternion(muzzleQ).add(snout);
    paw.lerp(fold,wipe).addScaledVector(right,.113*loop).addScaledVector(forward,.069*loop);
    paw.y+=.176*loop*wipe+.008*bell(wipe,.845,.096)*ramp(1,.92,wipe);
    f.position.copy(paw);
    pawQ.setFromEuler(pawEuler.set(.097,-1.504,-.425,'YXZ')).premultiply(muzzleQ);
    f.quaternion.slerp(pawQ,ramp(.148,.889,wipe));
    l.toe.set(0,.022,-.007).applyQuaternion(f.quaternion).add(paw);
    l.weight*=1.-wipe;l.lift=wipe;l.grounded=false;
  }
  f.scale.set(1+.047*weight,1-.081*weight,1+.013*weight);
}
export function createHound(parent,map){
  const body=new T.Group();
  body.name='Birch • world-space gait';
  body.matrixAutoUpdate=false;parent.add(body);
  const rig=makeFrameSet(body,map);
  const ruff=[v(),v()],tail=rig.tail.map(v);
  const legs=rig.legs.map((_,i)=>createFoot(i));
  const previous=v(),velocity=v(),speedNow=v(),withers=v(),hips=v(),head=v(),anchor=v();
  const right=v(),forward=v(),rearRight=v(),rearFront=v(),offset=v();
  const arc=v(),base=v(),mouth=v(),feetCenter=v(),reachWorld=v();
  let lastTime=-100,bodyYaw=1.,hipYaw=1.,neckYaw=0,lastChest=0,neckRate=0,headingRate=0,stepCycle=0;
  let excite=.19,wag=0,frequency=1.41,flagHeight=.71,swish=.15,breath=0;
  let slip=0,low=0,burden=0,shoulderFall=0,croupFall=0,rub=0,rubSide=0;
  const planted=v(),snout=v();
  let wiping=false;
  const probe={legs,tail,ruff,withers,hips,head,body,rig,velocity,nose:v()};
  function integrate(t,dt,state,sculpt,face,jaws,renderPose=true){
    if(wiping){
      const foot=legs[1];foot.sole.copy(planted);foot.grounded=true;foot.lift=0;foot.weight=1;
      wiping=false;
    }
    const h=clamp(dt,.00001,.068);
    const reset=t<lastTime||t-lastTime>.164;
    const advanceTime=t>lastTime&&dt>0;
    lastTime=t;
    const pos=parent.position,az=parent.rotation.y;
    parent.updateMatrix();
    body.matrix.copy(parent.matrix).invert();
    body.matrixWorldNeedsUpdate=true;
    const load=clamp(state.carry||0);
    const pair=clamp(state.pair||0);
    const rise=clamp(state.rise);
    const pet=clamp(state.pet||0),call=state.ownerCall||0;
    const active=state.run||0;
    const found=state.proud||0;
    const wet=state.weather?.wet||0;
    const track=clamp(state.tracking||0);
    const target=az+face.rotation.y;
    feetCenter.copy(pos);
    feetCenter.x+=state.reachX||0;feetCenter.z+=state.reachZ||0;
    if(reset)previous.copy(feetCenter);
    if(advanceTime){
      speedNow.subVectors(feetCenter,previous).multiplyScalar(1/h).clampLength(0,6.2);
      velocity.lerp(speedNow,1-Math.exp(-23*h));
    }
    previous.copy(feetCenter);
    const speed=velocity.length();
    const rushing=state.phase==='watch'?.38*ramp(.24,.86,speed):ramp(.167,1.01,speed);
    const gallop=ramp(2.04,3.11,speed);
    const shy=state.shy||0,dip=state.dip||0,arch=state.arch||0,pulse=state.wagPulse||0;
    const notice=clamp(.099+.49*call+.917*pet+.676*found+.23*state.joy-.065*track);
    if(reset){
      excite=notice;
      bodyYaw=hipYaw=.977;
      velocity.setScalar(0);
    }
    const dtMove=advanceTime?h:0;
    excite=damp(excite,notice,notice>excite?8.53:3.31,dtMove);
    const fear=state.flinch||0;
    const wagSpeed=1.09+.19*sin(3.13*t)+1.64*excite+.383*track;
    frequency=damp(frequency,wagSpeed,5.6,dtMove);
    wag+=dtMove*TAU*frequency;
    const shelter=state.shelter||0;
    const shake=clamp(state.shakeOff??0);
    const braceToShake=ramp(.18,.33,shake)*ramp(1,.73,shake);
    const ripple=braceToShake*sin(TAU*(3.86*shake-.37*shake*shake)-2.47);
    const lift=.811-.273*shy+.269*arch+.258*track+.424*excite-.49*rushing-.556*fear-.16*wet-.41*shelter;
    flagHeight=damp(flagHeight,lift,6.09,dtMove);
    const enthusiasm=((.458-.259*track)+.691*excite+.102*call)*(1-.78*shy);
    swish=damp(swish,clamp(enthusiasm,.135,1.17)*(1-.58*rushing),6.51,dtMove);
    const oscillation=Math.sin(wag)*swish+.48*pulse;
    const brace=ramp(.0,.47,active)*ramp(1,.17,rise);
    // His head searches low, but he still needs clearance to run. Only
    // the pickup and set-down ask for the full depth of a bow.
    const searching=state.phase==='watch'&&!state.commit?1:.357-.138*load;
    const dropping=clamp(max(state.drop||0,(1-ramp(.058,.84,rise))*searching*(1-.63*rushing))+.074*pet+.091*fear);
    low=reset?dropping:damp(low,dropping,13.87,dtMove);
    const snuffling=state.noseDown||0;
    const bendToBird=state.grip||0;
    const squat=mix(max(low,.486*snuffling,.363*shelter,.213*braceToShake),.933,bendToBird);
    const loadScale=(.064+.075*pair)*load;
    // The head fixes first. On the next stride the chest catches up and
    // the hips follow round the same turn, slightly later than the ribs.
    const view=atan2(-pos.x,-pos.z);
    const narrow=ramp(.829,.405,state.aspect??1.78);
    rub=damp(rub,pet,6.43,dtMove);
    rubSide=damp(rubSide,rub*(.73*sin(t*5.73-.147)+.41*clamp(state.lookX,-1,1)),7.21,dtMove);
    const idle=angle(view+.951,view+.413,load)+.112*rub+.097*rubSide-.117*call-.192*narrow+.305*(state.resting||0)+
      .078*sin(.686*t)+.146*clamp(state.lookX,-1,1);

    let goal=idle;
    const join=state.phase==='watch'?ramp(.117,.56,speed)*ramp(-.05,.42,velocity.z):0;
    goal=angle(goal,view+.347,join);
    if(state.bearing!=null)goal=angle(goal,state.bearing,state.commit||0);
    if(reset){bodyYaw=hipYaw=goal;headingRate=0}
    const want=clamp(wrap(goal-bodyYaw)*(6.5+5.1*(state.commit||0)),-5.46,5.46);
    headingRate=damp(headingRate,want,state.commit?23.1:14.6,dtMove);
    bodyYaw+=headingRate*dtMove;
    hipYaw+=clamp(wrap(bodyYaw-hipYaw)*(1.-Math.exp(-(8.46+2.31*rushing)*dtMove)),-.29,.29);
    hipYaw=bodyYaw+clamp(wrap(hipYaw-bodyYaw),-.528,.528);
    const rearYaw=hipYaw+.073*oscillation+.029*sin(.84*t-.42);
    const frontYaw=bodyYaw-.021*oscillation;
    // Solve pitch and yaw at the neck joint. A world-space low-pass on
    // the muzzle loses a full turn when the animal crosses the -pi seam.
    // Work on one local branch. Head leads the chest, chest leads pelvis.
    const leaving=state.leaveLook||0;
    const chasing=state.commit?Math.max(leaving,state.trail?state.commit:0,clamp(active*1.08),ramp(.837,.304,rise),state.phase==='chase'?1:0):0;
    const preview=state.commit?state.steerAhead:goal;
    const anticipate=wrap(preview-frontYaw);
    const eyeTarget=wrap(target-frontYaw);
    const cap=1.279-.183*load;
    const chestLag=wrap(goal-frontYaw);
    const catchingUp=ramp(.29,1.32,abs(chestLag));
    const drive=clamp(max(chasing,catchingUp,join*.631));
    // A look back across the shoulder stays on the chosen side through
    // the turn. A loaded jaw has a smaller comfortable sweep.
    const preferred=mix(clamp(eyeTarget,-cap,cap),1.017*Math.tanh(.858*anticipate+.047*headingRate),drive);
    if(reset){neckYaw=preferred;neckRate=0;lastChest=frontYaw}
    if(dtMove>0){
      const spin=(frontYaw-lastChest)/dtMove;
      const intention=clamp(14.6*(preferred-neckYaw),-6.92,6.92);
      neckRate=damp(neckRate,intention,26.7,dtMove);
      // Limit absolute speed without letting the turn drag the head
      // through the shoulder. Both bounds include zero relative speed.
      const slope=clamp(neckRate,-7.31-spin,7.31-spin);
      const gap=preferred-neckYaw;
      const step=slope*dtMove;
      neckYaw+=(step*gap>=0&&abs(step)>abs(gap))?gap:step;
      if(neckYaw*neckRate>0)neckRate*=1.-.81*ramp(1.02,1.226,abs(neckYaw));
      lastChest=frontYaw;
    }
    const yaw=frontYaw+neckYaw;
    right.set(cos(frontYaw),0,-sin(frontYaw));
    forward.set(sin(frontYaw),0,cos(frontYaw));
    rearFront.set(sin(rearYaw),0,cos(rearYaw));
    rearRight.set(cos(rearYaw),0,-sin(rearYaw));
    const weightTransfer=clamp(-headingRate*.024,-.086,.086)*rushing;
    const brisk=ramp(.071,.815,speed+abs(headingRate)*.196);
    const pace=Math.sqrt(speed*speed+.041*headingRate*headingRate);
    const strideRate=2.19+.78*ramp(.04,.873,pace)+1.351*ramp(.443,2.977,pace);
    stepCycle+=dtMove*strideRate*clamp(3.37*pace,.018,1);
    const beat=TAU*stepCycle;
    const liftBeat=cos(beat*2+.391),canter=sin(beat-.6);
    const bounce=brisk*mix(.013*liftBeat,.034*canter,gallop);
    breath=.0048*sin(t*3.01)+.0021*sin(t*6.26);
    // Set the feet in world coordinates before balancing the pelvis.
    anchor.copy(feetCenter);
    burden=reset?load:damp(burden,load,5.12,dtMove);
    anchor.x-=.216-.144*burden-narrow*(.238-.189*burden);
    advance(anchor,frontYaw,0,0,.156);
    const lumbar=.413-.052*squat+.021*gallop*cos(beat+.314);
    const middle=angle(frontYaw,rearYaw,.73);
    const shift=.011*oscillation+.008*brisk*sin(beat);
    advance(hips.copy(anchor),middle,shift,0,-lumbar);
    if(renderPose)hips.y=ground(hips.x,hips.z);
    withers.copy(anchor);
    if(renderPose)withers.y=ground(anchor.x,anchor.z);
    let airborne=legs.reduce((n,l)=>n+Number(!l.grounded),0);
    for(const leg of legs){
      const front=leg.front,sgn=leg.sign,root=front?withers:hips;
      const limbYaw=front?frontYaw:rearYaw;
      const reach=front?.019+.128*squat+.018*call+(leg.i===0?.353:.038)*shy:-.077+.048*squat;
      advance(leg.rest.copy(root),limbYaw,sgn*((front?.084:.093)+squat*.039),0,reach+.025*sgn*(front?1:-1));
      clampHeight(leg.rest);
      if(reset){leg.rate.setScalar(0);leg.last.copy(leg.rest)}
      else if(advanceTime){
        offset.subVectors(leg.rest,leg.last);offset.y=0;
        offset.multiplyScalar(1/h).clampLength(0,4.21);
        const prior=leg.rate.length();
        const decel=prior-leg.rate.dot(offset)/max(.01,prior);
        leg.brake=damp(leg.brake,ramp(.031,.371,decel),27.74,h);
        leg.rate.lerp(offset,1-Math.exp(-23.5*h));
        leg.last.copy(leg.rest);
      }
      if(reset){
        leg.yaw=leg.goalYaw=limbYaw;
        leg.sole.copy(leg.rest);leg.grounded=true;
        leg.since=t-.907;leg.lift=0;leg.weight=1;
      }
      const moving=!leg.grounded;
      swing(leg,t,dtMove,speed,legs[leg.i^1],front?right:rearRight);
      if(moving&&leg.grounded)airborne--;
      const diagonal=front?(sgn<0?0:.5):(sgn>0?-.047:.453);
      const bound=front?(sgn<0?.104:-.061):(sgn<0?.642:.47);
      const phase=stepCycle+mix(diagonal,bound,gallop);
      const cycle=phase-Math.floor(phase);
      const lag=leg.sole.distanceTo(leg.rest);
      const stepSpeed=leg.rate.length();
      const rotating=abs(wrap(limbYaw-leg.yaw))>.394;
      const shuffle=pace<.27&&stepSpeed<.48;
      const wait=t-leg.since;
      // A fast pivot can put the rump in a canter while the shoulder
      // barely travels. Begin lifting the trailing foot before its mate
      // lands, instead of stretching a loaded thigh to bridge that gap.
      const trailing=temp.subVectors(leg.rest,leg.sole).dot(leg.rate);
      const leaving=clamp(trailing/max(.001,lag*stepSpeed));
      const surge=lag+stepSpeed*(dtMove+.014)*leaving*(1-.815*leg.brake);
      // The trot exchanges two diagonals. At higher speed the near and
      // far limbs pair up around a shorter airborne power stroke.
      const diagonalMate=legs[3-leg.i];
      // One diagonal anticipates the first bound. If all four reach the
      // rear limit together there is no planted foot left to push off.
      const change=stepSpeed>.61&&leaving>.37&&leg.brake<.49;
      const lead=cycle<.24&&change&&lag>.028;
      const pairOff=!diagonalMate.grounded&&t-diagonalMate.takeoff<.043&&change&&lag>.029;
      const timed=!shuffle&&wait>.055&&(lead||pairOff||cycle<.134&&lag>.076);
      const late=surge>(shuffle?.096:.152)||(rotating&&lag>.048)||abs(wrap(limbYaw-leg.yaw))>.768;
      const stagger=airborne<(shuffle?1:2);
      const atRisk=surge>.178||stepSpeed>1.1&&surge>.154&&leaving>.26;
      const sprint=pace>1.322||stepSpeed>1.43&&leaving>.43&&leg.brake<.54;
      const urgent=atRisk&&wait>.027&&(airborne<3||sprint&&surge>.191);
      // When a paw is on the muzzle the other three carry the weight.
      // Defer small stance corrections until it lands. Keep the safety
      // step for real displacement beyond the limb's comfortable reach.
      const plantedForReply=state.cover>0&&leg.i!==1;
      if(!reset&&advanceTime&&leg.grounded&&
        (!plantedForReply&&stagger&&(timed||late&&wait>.062)||urgent||(surge>.197&&wait>.019&&(airborne<3||sprint||surge>.239)))){
        leg.goalYaw=limbYaw+sgn*.054;
        launch(leg,t,stepSpeed,headingRate,shuffle,1/strideRate,gallop);
        airborne++;
      }
      leg.weight=damp(leg.weight,leg.grounded?1:0,31.,dtMove);
    }
    swingClearance(legs[0],legs[1],right);
    swingClearance(legs[2],legs[3],rearRight);
    // Body mass settles over the current support polygon. The two girdles
    // don't rise together and the forequarters yield beneath a wet load.
    const fore=legs[0].weight+legs[1].weight;
    const aft=legs[2].weight+legs[3].weight;
    // The supporting limbs flex after impact. Their load outlasts the
    // touch-down impulse. The back folds with the push of the hind foot.
    const arrest=clamp((speed-speedNow.length())*2.37,-.638,1);
    shoulderFall=damp(shoulderFall,((fore-1)*.021+arrest*.033)*brisk*(1.+.195*load),21.3,dtMove);
    croupFall=damp(croupFall,((aft-1)*.019-arrest*.012)*brisk,19.6,dtMove);
    const shoulderLoad=pair*(state.counterweight||0);
    const wipe=state.cover||0,bracePaw=state.bracePaw||0;
    const balance=-.038*bracePaw+(legs[1].weight-legs[0].weight)*.018+.028*rubSide-.038*shoulderLoad;
    slip=damp(slip,balance+.031*excite*sin(wag-.67)-weightTransfer,13.4,dtMove);
    // Substeps only advance locomotion. Skinning, toe planes and the tail are
    // evaluated once, at the final pose that can actually reach the screen.
    if(!renderPose)return;
    const floor=withers.y;
    withers.y+=.419-(.172+.037*bendToBird)*squat-.213*bracePaw-.124*dip+.022*(state.rebound||0)-.009*brace-loadScale*.118+bounce*.662+breath-shoulderFall-.022*abs(shoulderLoad);
    hips.y+=.413-(.113+.024*bendToBird)*squat-.165*bracePaw+.047*arch+.014*brisk*sin(beat*2+.513)+.019*gallop*cos(beat-.63)-croupFall;
    withers.addScaledVector(right,slip+.013*ripple);
    hips.addScaledVector(rearRight,.004*oscillation-.011*rubSide-.007*ripple+.011*shoulderLoad);
    const chestRoll=clamp(balance*2.87+.119*ripple+.105*sin(beat)*brisk+.44*weightTransfer,-.24,.24);
    const sag=loadScale*.137+.009*cos(t*2.91);
    head.copy(withers);
    advance(head,frontYaw,-.005,.219-.109*squat-.071*brace-sag+.014*call-.024*pet-.021*fear,.106+.066*squat+.043*brace);
    advance(head,yaw,0,0,.045+.019*pet);
    head.y+=.013*brisk*sin(beat*.98-1.611)+.014*load*found;
    head.y=max(head.y,ground(head.x,head.z)+.202+.189*load+.034*pair);
    if(jaws){
      const bodyTurn=yaw-face.rotation.y;
      mouth.copy(jaws.position).applyQuaternion(face.quaternion).add(face.position)
        .multiplyScalar(.001307).applyAxisAngle(up,bodyTurn);
      if(state.pickSite&&bendToBird>.001){
        const seed=state.pickSite;
        reachWorld.set(seed.x,seed.y+.011,seed.z).sub(mouth).sub(head);
        // Translate only the nape to close the last few centimetres.
        // The legs have already carried the mass to the landing.
        head.addScaledVector(reachWorld.clampLength(0,.219),bendToBird);
      }
      const h0=ground(head.x+mouth.x,head.z+mouth.z);
      head.y=max(head.y,h0-mouth.y+.071+load*(.106+.051*pair)*(1.-bendToBird));
      if(state.drop&&state.giveTo){
        const p=state.giveTo;
        reachWorld.set(p.x,p.y,p.z).sub(mouth).sub(head);
        head.addScaledVector(reachWorld.clampLength(0,.187),state.drop);
      }
      if(snuffling)head.y=mix(head.y,h0-mouth.y+.084+.013*sin(13.45*t),snuffling);
    }
    if(dip)advance(head,frontYaw,0,-.098*dip,.081*dip);
    if(bracePaw){
      advance(head,frontYaw,.009*bracePaw,-.014*wipe-.041*bracePaw,.023*bracePaw-.048*wipe);
    }
    if(wipe){
      planted.copy(legs[1].sole);wiping=true;
      muzzleQ.setFromAxisAngle(up,yaw-face.rotation.y).multiply(face.quaternion);
      snout.copy(nose.position).applyQuaternion(face.quaternion).add(face.position)
        .multiplyScalar(.001307).applyAxisAngle(up,yaw-face.rotation.y).add(head);
    }
    sculpt.position.copy(head).sub(pos).applyAxisAngle(up,-az);
    sculpt.rotation.y=wrap(yaw-az-face.rotation.y);
    for(let i=0;i<legs.length;i++){
      const l=legs[i];
      articulate(l,rig.legs[i],l.front?withers:hips,l.front?frontYaw:rearYaw,
        l.front?forward:rearFront,l.front?right:rearRight,squat,load,l.weight,i===1?wipe:0,snout,shy);
    }
    // Match the base of the skull after the inner facial animation.
    // The collar rides on the nape, well behind the jaw hinge.
    base.copy(withers).addScaledVector(forward,-.006);
    base.y-=.035;
    arc.copy(head);
    temp.copy(face.position).multiplyScalar(.001307).applyAxisAngle(up,az+sculpt.rotation.y);
    arc.add(temp);
    advance(arc,yaw,0,-.037,-.046);
    ruff[0].lerpVectors(base,arc,.49).addScaledVector(forward,.031);
    ruff[0].y+=.006-squat*.007;
    ruff[1].copy(arc);
    ruff[1].y-=squat*.007;
    // The vertebrae near the rump lead a white-tipped flag. Phase lag
    // increases along the tail. A damp tip yields to the heavier stems.
    tail[0].copy(hips).addScaledVector(rearFront,-.089);tail[0].y+=.064;
    let contact=0;
    for(let i=1;i<tail.length;i++){
      const k=i/(tail.length-1),u=(i-.5)/(tail.length-1);
      const drift=wag-(.096+.203*wet)*u-1.26*u*u;
      const sweep=swish*(.326+.712*sin(Math.PI*u*.811))*sin(drift)+.38*pulse*(1-.33*u);
      const response=.119*sin(.89*t+u*.831)+.107*brisk*cos(beat-u*.581);
      const a=sweep+response-.065*headingRate*u;
      const angleUp=flagHeight*(.26+1.05*sin(1.97*u))+.21*rise-.269*wet*u*u
        +.114*excite*cos(2*drift)*u-.169*squat+.028*sin(t*3.17+4.*k);
      const dy=sin(angleUp),step=.381/(tail.length-1);
      const px=tail[i-1].x,pz=tail[i-1].z;
      const high=tail[i-1].y;
      const margin=ramp(.231,.543,abs(px+.24));
      const brush=margin?ramp(.49,.119,high-ground(px,pz))*margin:0;
      contact=max(contact,brush);
      const bend=a-.294*brush*sweep;
      // Bend the raised tail through the lateral plane. A turn around the
      // vertical alone leaves an upright tip almost motionless.
      const limb=step*cos(bend);
      tail[i].copy(tail[i-1]).addScaledVector(rearRight,-step*sin(bend))
        .addScaledVector(rearFront,-limb*cos(angleUp));
      tail[i].y+=limb*dy;
    }
    align(rig.tail,tail,rearRight);
    rig.pelt.update(hips,withers,ruff,legs,frontYaw,rearYaw,chestRoll,.054*oscillation,breath);
    rig.climate.set(wet,state.weather?.overcast??0,state.weather?.sun??1,floor);
    Object.assign(probe,{shy,heading:frontYaw,rearYaw,yaw,excite,speed,swish,contact,squat,load,weight:legs[0].weight+legs[1].weight});
    return probe;
  }
  // Rendering at 24 Hz must not turn a short plant into a skipped
  // contact. Split the same world-space route before solving the legs.
  const old=v(),next=v(),input={},snapshot={};
  const controls=['shy','dip','arch','rebound','wagPulse','bracePaw','cover','rise','run','carry','pair','ownerCall','proud','counterweight','pet','joy','flinch','leaveLook','grip','drop','shelter','noseDown','reachX','reachZ'];
  let prevAngle=0;
  let nose;
  function solve(t,dt,state,sculpt,face,jaws,planum){
    nose=planum;
    const a=parent.rotation.y;
    next.copy(parent.position);
    const elapsed=t-lastTime;
    if(dt>0&&elapsed>.009&&elapsed<.121){
      const steps=Math.ceil(elapsed*100-1e-5);
      const step=elapsed/steps;
      Object.assign(input,state);
      for(let j=1;j<steps;j++){
        const u=j/steps;
        parent.position.lerpVectors(old,next,u);
        parent.rotation.y=angle(prevAngle,a,u);
        for(const k of controls)input[k]=mix(snapshot[k]||0,state[k]||0,u);
        if(snapshot.commit&&state.commit){
          input.bearing=angle(snapshot.bearing,state.bearing,u);
          input.steerAhead=angle(snapshot.steerAhead,state.steerAhead,u);
        }
        integrate(t-(steps-j)*step,step,input,sculpt,face,jaws,false);
      }
      parent.position.copy(next);parent.rotation.y=a;
      integrate(t,step,state,sculpt,face,jaws);
    }else integrate(t,dt,state,sculpt,face,jaws);
    prevAngle=a;old.copy(next);
    for(const k of controls)snapshot[k]=state[k];
    snapshot.commit=state.commit;
    snapshot.bearing=state.bearing;snapshot.steerAhead=state.steerAhead;
    return probe;
  }
  return {solve,probe};
}
