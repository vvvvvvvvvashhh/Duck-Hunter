import {clamp, mix, ramp, bell, TAU, fovSpan, pitch} from './math.js';

// The long dimension of the smallest bird is 70% of the largest at equal range.
// The hen's fine scaling is already applied by the skin shader.
export const species=[
  {name:'mallard',    size:1,    bpm:1,   speed:1},
  {name:'hen',        size:.946, bpm:1.04,speed:1.02},
  {name:'teal',       size:.70,  bpm:1.33,speed:1.15},
  {name:'pintail',    size:.97,  bpm:.97, speed:1.08},
  {name:'goldeneye',  size:.83,  bpm:1.22,speed:1.10},
  {name:'redhead',    size:.89,  bpm:1.09,speed:1.04}
];

// Key stations are (horizontal progress, height below the skyline, range).
// Turns pass through the depth axis and have a separate bank into the bend.
const lines=[
  [[.18,.718,7],[.26,.375,6],[.41,.213,4.8],[.62,.169,4],[.83,.294,4.5],[1.19,.16,6]], // flush
  [[-.16,.43,8],[.10,.31,7],[.39,.23,5],[.55,.42,4.5],[.76,.34,5],[1.19,.21,7]], // stoop
  [[.29,.728,7],[.44,.42,5.8],[.59,.228,4.5],[.8,.30,4.1],[.91,.22,4.9],[1.19,.19,6]], // stair
  [[-.16,.19,7],[.12,.20,6],[.40,.369,5.3],[.68,.466,5.6],[.86,.302,6.3],[1.19,.38,7]], // low pass
  [[.17,.724,7],[.32,.43,6.8],[.57,.287,6.1],[.745,.236,4.7],[.50,.333,3.6],[-.19,.219,4.5]], // hook
  [[-.16,.35,7],[.19,.224,6.4],[.49,.35,5.3],[.58,.197,4.6],[.94,.34,4.5],[1.19,.42,6]], // double break
  [[.34,.725,6],[.47,.263,5.3],[.69,.169,4.4],[.68,.36,3.55],[.35,.29,4.6],[-.19,.18,6.9]], // roll out
  [[-.16,.185,4.65],[.17,.245,3.8],[.37,.42,4.4],[.69,.319,6.3],[.91,.23,7.4],[1.19,.31,8.2]], // retreat
  [[.17,.73,7],[.27,.427,6.9],[.48,.334,5.2],[.64,.41,4.45],[.74,.197,4.1],[1.19,.175,4.5]], // climb
  [[-.16,.255,8],[.17,.393,7],[.47,.266,5.7],[.70,.171,4.16],[.51,.358,3.6],[-.19,.42,5.6]], // crossing return
  [[.32,.73,7],[.431,.365,5.76],[.555,.213,4.82],[.63,.378,3.82],[.948,.243,5],[1.19,.292,6]], // dogleg
  [[-.16,.388,6.9],[.165,.174,5.8],[.40,.24,4.5],[.69,.416,3.55],[.875,.283,4.6],[1.19,.168,6.8]] // close dive
];

function shuffle(list,r){
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(r()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}

export function newFlightDeck(r,round){
  const routes=shuffle(lines.map((_,i)=>i),r);
  const kinds=shuffle(species.map((_,i)=>i),r);
  const more=shuffle(species.map((_,i)=>i),r);
  // Preserve a close, readable opener, then vary entry side independently.
  if(round===1){
    const k=routes.findIndex(n=>n===0||n===2||n===8);
    [routes[0],routes[k]]=[routes[k],routes[0]];
    const m=kinds.indexOf(0);
    [kinds[0],kinds[m]]=[kinds[m],kinds[0]];
  }
  if(kinds[5]===more[0])[more[0],more[1]]=[more[1],more[0]];
  return {routes,kinds:kinds.concat(more)};
}

export function planLine(b,r,pattern,dir,kind){
  const preset=lines[pattern],low=preset[0][1]>.65;
  const height=(r()-.5)*.114, drift=(r()-.5)*.205, depth=(r()-.5)*1.05;
  const knots=preset.map(([x,y,z],i)=>{
    const edge=i===0||i===5;
    const u=clamp(x+(edge&&!i&&low?drift:edge?0:drift*.54+(r()-.5)*.094),-.19,1.19);
    const v=i===0&&low?y:clamp(y+height+(r()-.5)*.089,.139,.495);
    return [dir===1?u:1-u,v,z+depth+(r()-.5)*.47];
  });
  Object.assign(b,{knots,low,pattern,lane:null,dir,launchDir:dir,kind,hen:kind===1,
    size:species[kind].size,tempo:species[kind].bpm,rateSkew:.22*(r()-.5),
    breakAt:.26+.39*r(),breakY:(r()<.5?-1:1)*(.038+.061*r()),
    slip:(r()-.5)*.074,escapes:[],samples:Array.from({length:4},()=>new Float64Array(6)),
    attitude:null,arc:null,hairpin:pattern===4||pattern===6||pattern===9});
}

const cs=Math.cos(pitch),sn=Math.sin(pitch);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Distance along a straight traverse joined tangentially to a rounded
// end. The normalised angle spans a half-circle across the turn.
function run(x,half){
  const a=Math.min(1,Math.abs(x)/half)*Math.PI*.5;
  return Math.max(0,Math.abs(x)-half)+half*2/Math.PI*(1-Math.cos(a));
}

// Evaluate the centre of gravity first. The view-space controls set framing,
// but the turn radius, apparent speed and attitude refer to the actual xyz
// path. A C2 spline avoids accelerations changing sign at a station.
function sample(b,u,aspect,out){
  const q=clamp(u+b.rateSkew*Math.sin(TAU*u)*.31)*5;
  const k=Math.min(4,Math.floor(q)),p=q-k,r=1-p;
  const a=b.knots[Math.max(k-1,0)],c=b.knots[k],d=b.knots[k+1],e=b.knots[Math.min(k+2,5)];
  const wa=r*r*r/6,we=p*p*p/6,wc=(4-6*p*p+3*p*p*p)/6,wd=1-wa-wc-we;
  for(let i=0;i<3;i++){
    const left=k===0?2*c[i]-d[i]:a[i],right=k===4?2*d[i]-c[i]:e[i];
    out[i]=wa*left+wc*c[i]+wd*d[i]+we*right;
  }
  const feint=bell(u,b.breakAt,.127), recover=bell(u,b.breakAt+.186,.158);
  out[1]+=b.breakY*(feint-.58*recover);
  const wide=ramp(.59,1.84,aspect);
  const flock=b.lane===null?0:1;
  const lane=flock*(b.slot===2?.312:b.slot===1?.08:0);
  const range=Math.max(.0,out[2]-3.38);
  // Every species has a close pass. A small teal can still take a distant
  // line but crosses the shooting window at a readable range.
  const approach=ramp(.015,.315,u)*ramp(.971,.655,u);
  const distance=2.73+.438*(1-wide)+lane+.333*range+.046*range*range*(1-approach);
  out[2]=distance+.163*(feint-recover)+.095*Math.sin(5.21*u+b.seed);
  if(b.hairpin){
    // Carry forward momentum through the whole change of heading. The
    // duck travels ~2 m towards the blind while reversing laterally, so
    // both its scale and its elevation change even at the apex.
    const start=b.knots[0][0],end=b.knots[5][0];
    const center=(b.pattern===6?.502:.536)+b.rateSkew*.34;
    const half=clamp(1.02/b.duration,.177,.241);
    const turn=u-center;
    const outer=b.launchDir>0?Math.max(b.knots[2][0],b.knots[3][0]):Math.min(b.knots[2][0],b.knots[3][0]);
    const apex=clamp(outer,.228,.772);
    const lead=run(center,half),exit=run(1-center,half);
    const crossing=turn<0?(apex-start)/lead:(apex-end)/exit;
    out[0]=apex-crossing*run(turn,half);
    const arc=clamp(turn/half,-1,1)*Math.PI*.5;
    const radius=.727+.267*wide+.109*Math.sin(b.seed);
    const near=2.54+.34*(1-wide)+lane+.073*Math.cos(b.seed);
    out[2]=near+radius*(1-Math.sin(arc))+
      .376*ramp(center-half,0,u)+.992*ramp(center+half,1,u);
    out[1]+=.043*Math.cos(arc)-.038*ramp(center,center+half,u);
  }else{
    out[0]+=.716*b.slip*(feint-.53*recover);
    if(b.pattern===10)out[2]+=.61*bell(u,.273,.122)-.31*bell(u,.602,.195);
  }
  if(b.lane!==null){
    const open=ramp(.105,.272,u)*(1.-ramp(.668,.892,u));
    out[1]+=open*(b.lane-.31-.68*(out[1]-.31));
  }
  // Wait for the report, tuck and correct the exit. Short disturbances
  // are distributed over a stroke and do not reset the incoming tangent.
  for(const ev of b.escapes){
    const elapsed=u*b.duration-ev.age;
    if(elapsed<.04)continue;
    const reaction=ramp(.028,.209,b.age-ev.age);
    const dodge=ramp(.043,.617,elapsed)*reaction,away=ramp(.476,1.21,elapsed)*reaction;
    out[0]+=.73*ev.dx*(dodge-.68*away);
    out[1]+=ev.dy*(dodge-.64*away);
    out[2]+=.433*ev.dz*ramp(.13,1.04,elapsed)*reaction;
  }
  const entry=b.low?ramp(.219,0,u):0;
  const floor=.054+.365*b.size/(fovSpan*out[2]);
  const ceiling=.519+.238*entry;
  if(out[1]<floor+.055)out[1]=floor+.055*Math.exp((out[1]-floor-.055)/.055);
  if(out[1]>ceiling-.047)out[1]=ceiling-.047*Math.exp((ceiling-.047-out[1])/.047);
  const slope=fovSpan*(.5-out[1]),s=out[2]/(cs-slope*sn);
  out[3]=(out[0]-.5)*fovSpan*aspect*s;
  out[4]=1.12+(sn+slope*cs)*s;
  out[5]=-out[2];
}

// Reparametrise in metres. Head-on passes cover space at a comparable
// rate to broadside crossings even while x is changing slowly.
const sectors=96;
function pathClock(b,aspect){
  const steps=new Float64Array(sectors+1);
  const curve=new Float64Array(6);
  let x,y,z;
  for(let i=0;i<=sectors;i++){
    sample(b,i/sectors,aspect,curve);
    if(i)steps[i]=steps[i-1]+Math.hypot(curve[3]-x,curve[4]-y,curve[5]-z);
    x=curve[3];y=curve[4];z=curve[5];
  }
  const total=Math.max(.001,steps[sectors]);
  const equal=b.hairpin?.32:.697;
  for(let i=1;i<=sectors;i++)steps[i]=mix(i/sectors,steps[i]/total,equal);
  return {steps,aspect};
}
function timeSample(b,u,aspect,out){
  const steps=b.arc.steps;
  let a=0,c=sectors;
  while(c-a>1){
    const k=(a+c)>>1;
    if(steps[k]<u)a=k;else c=k;
  }
  const q=(a+clamp((u-steps[a])/(steps[c]-steps[a])))/sectors;
  sample(b,q,aspect,out);
}
export function fly(b,aspect,wind,t){
  const u=clamp(b.age/b.duration),s=b.seed;
  const [prev,pos,next,ahead]=b.samples;
  const h=.132/b.duration;
  if(!b.arc||aspect!==b.arc.aspect)b.arc=pathClock(b,aspect);
  timeSample(b,u,aspect,pos);
  timeSample(b,u-h,aspect,prev);
  timeSample(b,u+h,aspect,next);
  timeSample(b,u+2.36*h,aspect,ahead);
  const dx=next[3]-prev[3],dy=next[4]-prev[4],dz=next[5]-prev[5];
  const dist=Math.hypot(dx,dz),speed=dist/.264;
  const tangent=Math.atan2(-dz,dx);
  const future=Math.atan2(next[5]-ahead[5],ahead[3]-next[3]);
  const advance=u>.966?0:wrap(future-tangent);
  const omega=clamp(advance/.224,-3.66,3.66);
  const load=Math.atan(-omega*speed*.347);
  const gust=Math.sin(s+3.21*t)*wind+Math.sin(5.39*t+s*.45)*.47;
  const launch=b.low?1-ramp(.047,.212,u):0;
  const lift=Math.atan2(dy,Math.max(.094,dist));
  const glide=ramp(b.glideStart-.092,b.glideStart+.055,u)*ramp(b.glideStart+b.glideSpan+.082,b.glideStart+b.glideSpan-.041,u);
  b.glide=glide*(1-.32*Math.abs(load))*(1-.58*launch);
  const drive=(1-b.glide)*(1+.43*launch);
  b.x=pos[0]+.00265*gust;
  b.y=pos[1]+.0036*drive*Math.cos(b.phase-.65)+.0042*gust;
  b.z=pos[2]+.041*gust;
  const intent=tangent+clamp(.57*advance,-.32,.32)+.022*gust;
  const bank=clamp(load+.19*b.launchDir*Math.sin(8.67*u+s)+.096*b.launchDir*b.bank+.036*gust,-1.134,1.134);
  const tilt=.111+.766*Math.tanh(lift*(1+.27*launch))+.021*Math.sin(4.73*t+s);
  // Substepped at simulation rate. Attitude has angular inertia separate
  // from the eyes, outer wing and tail. Never wrap an Euler angle at pi.
  if(!b.attitude||b.age<b.attitude.at){
    b.attitude={at:b.age,heading:intent,bank,tilt,yawRate:0,rollRate:0,pitchRate:0,trail:0,surprise:0,response:0,lead:0};
  }
  const a=b.attitude;
  const dt=clamp(b.age-a.at,0,.045);
  if(dt>0){
    const yawGoal=clamp(10.84*wrap(intent-a.heading),-2.83,2.83);
    a.yawRate+=clamp((yawGoal-a.yawRate)*(1-Math.exp(-16*dt)),-13*dt,13*dt);
    a.heading+=dt*a.yawRate;
    const target=clamp((bank-a.bank)*9.6,-2.63,2.63);
    a.rollRate+=(target-a.rollRate)*(1-Math.exp(-13.9*dt));
    a.bank+=a.rollRate*dt;
    a.pitchRate+=(clamp((tilt-a.tilt)*11.3,-1.86,1.86)-a.pitchRate)*(1-Math.exp(-14*dt));
    a.tilt+=a.pitchRate*dt;
    a.trail+=(a.yawRate-a.trail)*(1-Math.exp(-6.6*dt));
    a.lead+=(clamp(.081*omega+.033*a.yawRate,-.328,.328)-a.lead)*(1-Math.exp(-13.1*dt));
    const elapsed=t-(b.startleAt??-100);
    const urge=ramp(.032,.156,elapsed)*(1-ramp(.298,.772,elapsed));
    a.surprise+=(urge-a.surprise)*(1-Math.exp(-16.7*dt));
    a.response+=clamp((urge*(b.startleDir||1)-a.response)*(1-Math.exp(-14.3*dt)),-6.7*dt,6.7*dt);
    a.at=b.age;
  }
  b.yaw=a.heading;
  b.pitch=a.tilt+.016*Math.sin(b.phase-.236)*drive;
  b.roll=a.bank+.017*Math.sin(b.phase+.81)*drive;
  b.turnLead=a.lead;
  b.rudder=clamp(-.077*a.trail,-.229,.229);
  b.press=clamp(bank-a.bank,-.42,.42);
  b.launch=launch;
  b.dive=clamp(-b.pitch*1.38,-.72,1);
  b.dir=Math.cos(b.yaw)<0?-1:1;
  b.dx=(next[0]-prev[0])/.264;
  b.velocityX=dx/.264;
  b.velocityY=dy/.264;
  b.velocityZ=dz/.264;
}
