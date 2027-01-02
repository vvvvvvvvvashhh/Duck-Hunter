import * as THREE from 'three';

const TAU=Math.PI*2;
const {sin,cos,abs,max,min,exp}=Math;
const clamp=x=>max(0,min(1,x));
const limit=(x,r=1)=>max(-r,min(r,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const pulse=(x,w)=>exp(-((x/w)**2));

// The elbow and wrist lead the recovery stroke. The outer hand follows the
// pressure change later, with a different path during the power stroke.
const joints=[[24,44,33],[-9,45,150],[54,44,258],[51,40,339]];
const amplitude=[.984,1.098,1.186,1.258];
const lag=[-.143,.094,.412,.743];
const offset=[.125,.138,.043,-.058];
const sweep=[.266,-.234,.527,.712];
const soar=[.108,.068,-.091,-.168];
const tuck=[.53,.26,.79,1.16];
const droop=[.68,.99,.62,.26];
const chord=[[-27,46,58],[-16,49,149],[5,44,254],[4,41,345],[15,33,451]];
const weights=chord.map(([x,,z])=>{
  const e=smooth(109,190,z),w=smooth(221,295,z),d=smooth(300,384,z);
  const drag=smooth(268,463,z),free=smooth(274,451,z);
  return [1-e,e-w,w-d,d,drag,drag*drag*.52+free*(.49+drag*.58)*(.53-.0026*x)];
});

// Populate the same mean-chord points used by the game's broad phase. Work
// in millimetres until applying the hit-test conversion to local metres.
function sampleWing(points,rig,base,s,scratch,flow) {
  for(let j=0;j<points.length;j++) {
    const [x,y,z]=chord[j];
    const px=x+flow.y*weights[j][4]*(x-6),py=y+flow.x*weights[j][5];
    const point=points[j].set(0,0,0);
    for(let i=0;i<4;i++) {
      const w=weights[j][i];
      if(w) point.addScaledVector(scratch.set(px,py,s*z).applyMatrix4(rig[base+i]),w*.001);
    }
  }
}

function poseWing(rig,base,s,flow,m) {
  const outer=-(m.bank+.94*m.press)*s;
  const inside=max(0,-outer),outboard=max(0,outer);
  const breeze=m.wind*(.021*sin(7.37*m.t+m.seed+s*.57)+.016*sin(4.46*m.t+s*2));
  const asym=outer*.111+(.033+.054*m.alarm)*s*sin(m.t*5.8+m.seed)+breeze;
  const phase=m.phase+asym;
  const recovery=smooth(-.23,.948,-sin(phase+.238));
  const pressure=sin(phase-.391)+.137*sin(2*phase-.55);
  const fatigue=sin(m.t*3.71+m.seed+s*.22);
  const drive=1-m.glide;
  const strength=1+outer*.057+.032*fatigue+.123*m.launch+.058*m.alarm-.162*m.dive+
    .024*m.hen-.023*m.wet;
  const first=s===m.lead;
  const lost=first?smooth(.0,.84,m.fall):smooth(.094,1.,m.fall);
  const trail=sin(m.fall*Math.PI);
  const roll=first?-.19:.22;
  let lift=0;
  for(let i=0;i<4;i++) {
    const [x,y,r]=joints[i],z=r*s,f=i/3;
    // Unequal downstroke and recovery speeds, modulated by load. At the
    // reversal the wrist keeps moving after the elbow has already stopped.
    // A loaded outer wing holds its span, while the inner wrist retracts.
    // Moving the lower reversal a little earlier leaves room to fold the
    // hand on the way up, with continuous velocity through the turnaround.
    const delay=lag[i]*(1+.198*recovery+.132*m.launch+.061*inside+.069*m.wet-.046*m.hen);
    const q=phase-delay;
    const time=q+.124*(1-cos(q))+.076*sin(q)-.042*sin(2*q);
    const stroke=offset[i]+amplitude[i]*strength*cos(time)+m.launch*.053+
      recovery*(.126-.214*f)+outer*(.023+.048*f);
    // Lift migrates outwards when a gust unloads the wrist. On the
    // fixed-wing part of a pass the hand still trims the bank.
    const trim=.089*sin(7.8*m.t+.91*s+m.seed-1.53*f)+.064*sin(12.16*m.t+2.6*s-.94*f);
    const glide=soar[i]+breeze*(.52+f)+outer*(.034+.089*f)+(.056*fatigue+trim)*f-.052*m.wet*f+
      m.alarm*(.129-.071*f)-.097*m.dive*f;
    const flutter=(.082+.079*f)*sin(m.t*(first?13.4:16.3)+m.seed+s-f*1.81);
    const tipped=droop[i]+roll+flutter+trail*(first?-.33:.37)*(1-f*.27);
    const angle=limit(mix(mix(stroke,glide,m.glide),tipped,lost),1.475);
    const fold=drive*(sweep[i]*recovery-.098*sin(q))*(1+.118*m.launch+.14*inside);
    const reach=m.dive*(.127+.322*f)-.091*m.launch*(1-drive*recovery)+
      inside*(.063+.214*f)-outboard*(.037+.061*f);
    const back=mix(fold+reach,tuck[i]+.052*flutter+.145*trail,lost);
    const pitch=drive*(-(.075+.286*f)*sin(q-.167)+recovery*.086*f)+
      breeze*.73-.136*m.launch*f+.103*m.dive-.074*outer;
    const twist=mix(pitch,-.161+.67*flutter-.179*trail,lost);
    if(!i)lift=sin(angle);
    // Three independent orthogonal rotations. Matching the translations at
    // each hinge keeps the span constant even when the hand is swept back.
    const sa=sin(angle),ca=cos(angle),sb=sin(back),cb=cos(back),st=sin(twist),ct=cos(twist);
    const ax=cb*ct,ay=sa*sb*ct+ca*st,az=s*(ca*sb*ct-sa*st);
    const bx=-cb*st,by=ca*ct-sa*sb*st,bz=s*(-sa*ct-ca*sb*st);
    const cx=-s*sb,cy=s*sa*cb,cz=ca*cb;
    let px=x,py=y,pz=z;
    if(i) {
      const prev=rig[base+i-1].elements;
      px=prev[0]*x+prev[4]*y+prev[8]*z+prev[12];
      py=prev[1]*x+prev[5]*y+prev[9]*z+prev[13];
      pz=prev[2]*x+prev[6]*y+prev[10]*z+prev[14];
    }
    rig[base+i].set(ax,bx,cx,px-ax*x-bx*y-cx*z,ay,by,cy,py-ay*x-by*y-cy*z,
      az,bz,cz,pz-az*x-bz*y-cz*z,0,0,0,1);
  }
  const gust=sin(m.t*(first?19.4:22.1)+s+m.seed);
  const load=drive*pressure*(1+.21*outboard+.18*m.launch);
  flow.set(
    12.2*load+15.3*breeze+.52*m.wind*gust+7.7*lost*gust+2.11*m.glide,
    .108*m.launch+.077*m.alarm-.126*m.dive-.089*drive*recovery+.12*trail-.052*m.wet+.064*outer,
    (.312*load+.077*m.launch+.037*m.wind*gust+.21*lost*gust)*(1-.17*m.wet),
    (gust*(1.68*m.wind+5.8*lost)+6.4*drive*sin(phase-.88)+
      m.glide*(3.57+2.6*fatigue+2.44*outer))*(1-.21*m.wet)
  );
  return lift;
}

function poseLeg(vector,s,m) {
  const beat=.5+.5*sin(m.phase-.57+s*1.44);
  const lift=m.launch*(.67+.43*beat);
  const trail=sin(m.fall*Math.PI);
  // In a glide the tarsus clears the flank, with one web trailing a little
  // below the other. The feet tuck again as the bird accelerates into a dive.
  const relaxed=(1-m.launch)*(1-m.fall)*(1-.74*max(0,m.dive));
  const slack=relaxed*(.08+.069*m.glide+.037*s-.061*m.bank*s);
  const kick=lift+slack+.16*m.alarm*(.62+.35*beat)+m.fall*(.64+.177*s)+
    trail*.13*cos(8.2*m.t+s)+.029*sin(m.t*5.3+s+m.seed)-.067*m.dive+.056*m.bank*s;
  const web=lift*(.71+.29*beat)+m.fall*.54+.59*slack;
  const tilt=.142+.73*slack+.26*lift-.101*m.dive+trail*.19+.036*sin(m.t*5.4+s);
  vector.set(cos(kick),sin(kick),web,s*tilt+.16*m.bank*(1-m.fall));
}

export function flightPose(seed) {
  const rig=Array.from({length:8},()=>new THREE.Matrix4());
  const flex=new THREE.Vector3(),wingLift=new THREE.Vector2(),localSun=new THREE.Vector3();
  const neckFrame=new THREE.Matrix4(),headFrame=new THREE.Matrix4(),tailFrame=new THREE.Matrix4();
  const motion=new THREE.Vector3(),thorax=new THREE.Vector3(),face=new THREE.Vector4(),mouth=new THREE.Vector4();
  const legs=[new THREE.Vector4(),new THREE.Vector4()];
  const flow=[new THREE.Vector4(),new THREE.Vector4()];
  const wings=[-1,1].map(()=>chord.map(()=>new THREE.Vector3()));
  const scratch=new THREE.Vector3(),inverse=new THREE.Quaternion(),up=new THREE.Vector3();
  const euler=new THREE.Euler(),origin=new THREE.Vector3();
  const m={t:0,seed,lead:sin(seed)>0?1:-1,phase:0,glide:0,fall:0,wind:0,bank:0,
    launch:0,call:0,alarm:0,dive:0,hen:0,wet:0};
  const uniforms={};
  for(const [key,value] of Object.entries({rig,flex,wingLift,localSun,neckFrame,headFrame,
    tailFrame,motion,thorax,face,mouth,legs,flow})) uniforms[key]={value};

  function at(frame,parent,x,y,roll,yaw,pitch) {
    scratch.set(x,y,0); origin.copy(scratch);
    if(parent) origin.applyMatrix4(parent);
    frame.makeRotationFromEuler(euler.set(roll,yaw,pitch,'YZX'));
    frame.setPosition(origin.sub(scratch.applyMatrix4(frame)));
  }

  function update(group,t,dt,state,sun,measure) {
    // A shutter can ask for several samples inside one time step. All key
    // poses are functions of time, without timers advanced by the renderer.
    const reuse=dt===0&&abs(m.t-t)<.025;
    m.t=t;
    m.phase=state.phase??t*TAU*5.45;
    m.glide=clamp(state.glide??0);
    m.fall=clamp(state.fall??0);
    m.wind=state.wind??.55;
    m.hen=state.hen?1:0;
    m.wet=state.weather?.wet??0;
    const rain=state.weather?.rain??0;
    up.set(0,1,0).applyQuaternion(inverse.copy(group.quaternion).invert());
    localSun.copy(sun).applyQuaternion(inverse);
    const bank=Math.atan2(up.z,max(.12,up.y));
    m.bank=limit(state.bank??-bank);
    m.press=(state.press??0)*(1-m.fall);
    m.launch=clamp(state.launch??(reuse?m.launch:0));
    m.call=clamp(state.call??(reuse?m.call:0));
    m.alarm=clamp(state.alarm??(reuse?m.alarm:0));
    m.dive=limit(state.dive??(reuse?m.dive:0));
    const {phase,glide,fall,dive,launch,alarm,call}=m;
    const flying=1-fall,drive=(1-glide)*flying;
    const stroke=drive*sin(phase-.48);
    const slip=sin(3.27*t+seed)+.44*sin(5.37*t+2.1*seed);
    const impact=sin(fall*Math.PI);
    wingLift.x=poseWing(rig,0,-1,flow[0],m);
    wingLift.y=poseWing(rig,4,1,flow[1],m);
    if(measure){
      sampleWing(wings[0],rig,0,-1,scratch,flow[0]);
      sampleWing(wings[1],rig,4,1,scratch,flow[1]);
      if(state.hen)for(const row of wings)for(const point of row)point.multiplyScalar(.946);
    }
    poseLeg(legs[0],-1,m);
    poseLeg(legs[1],1,m);

    // A short head movement precedes the bill opening. The gular feathers
    // lift slightly and the upper neck straightens while air is expelled.
    const note=call*flying;
    const gape=clamp(note*(.98+.08*sin(33*t))+alarm*.154*flying);
    const angle=-(.326+.038*m.hen)*gape;
    mouth.set(cos(angle),sin(angle),gape,note*3.2+.41*sin(4.2*t+seed));
    const beat=drive*cos(phase-.36);
    const scan=sin(2.03*t+.35*seed)*(.27+.73*Math.pow(max(0.,cos(.98*t+seed)),5));
    const peek=sin(3.82*t+seed+.83)*(.3*alarm+.03);
    const weatherEye=(t+.751*seed)%2.961;
    const flick=rain*pulse(weatherEye-1.744,.119);
    const shield=rain*(.066+.019*sin(t*6.1+seed));
    // A turn redirects the gaze first. The neck follows only partway, and
    // the bill remains near the horizon when the shoulders bank steeply.
    const yaw=.078*scan-.061*m.bank+(state.turnLead??0)*.58+peek+.035*m.hen*sin(3.17*t+seed)+.083*flick;
    const brace=.104*note+.148*alarm+.077*launch-.114*dive-.021*beat+.017*m.hen-.54*shield;
    const climbing=Math.asin(Math.min(1,Math.max(-1,up.x)));
    const neck=brace+.016*slip-.012*stroke-.21*climbing*flying;
    const drooping=-.38*up.y-.082*up.x;
    const collapse=.28*impact*m.lead;
    at(neckFrame,null,126,21,.38*bank*flying,
      yaw*.47*flying+.29*up.z*fall+collapse,mix(neck,drooping,fall));
    at(headFrame,neckFrame,227,36,
      (.999*Math.tanh(1.19*bank)+.053*scan)*flying+.24*up.z*fall,
      yaw*flying+.48*up.z*fall+collapse*.6,
      mix(-.262*up.x-.026*beat+.13*note+.108*alarm-.086*dive+.03*slip-shield+.11*flick,
        1.57*drooping+.105*sin(t*13.8+seed),fall));
    const cycle=(t+seed*.375)%4.723;
    const closing=max(pulse(cycle-1.807,.064),.86*pulse(cycle-3.664,.05),
      .27*pulse(cycle-3.801,.046),.89*rain*pulse(weatherEye-1.692,.044),smooth(.17,.49,fall));
    const eye=.092*Math.tanh(3.6*sin(t*2.59+seed));
    face.set(closing,eye+peek*.34,.058*sin(t*3.99+seed)-alarm*.067,alarm);
    // The keel moves much less than the wrists. These deformations fade
    // out before the collar so the tracked eye and the sight still agree.
    thorax.set(1.49*stroke+.64*beat-.41*note,
      .011*drive*cos(phase-.91)+.014*note+.003*sin(t*4.2+seed),
      .012*stroke*m.bank+.0045*slip);
    at(tailFrame,null,-119,-6,
      .32*bank*flying+.046*slip,((state.rudder??0)-.032*m.bank)*flying+.034*slip,
      -.074*drive*sin(phase-.78)+.151*launch-.14*dive+.114*alarm+.095*fall*sin(13*t+seed)+.031*m.wet);
    flex.set(1.92*stroke+1.67*slip,2.44*m.wind*sin(t*22+seed),1.67*sin(t*6+seed));
    motion.set(1.54*sin(t*12+seed),limit(-.118*drive+.209*launch+.164*alarm-.203*dive+.14*fall-.076*m.wet-.053*m.hen+.147*abs(m.bank)*flying,.33),
      .038*sin(t*7+seed)+.05*impact+.036*m.bank*flying);
  }
  return {wings,uniforms,update};
}
