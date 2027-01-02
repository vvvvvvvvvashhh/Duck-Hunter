import {clamp,mix,ramp,bell,damp,fovSpan} from './math.js';
import {hearingCall,callHeight} from './recall.js';
import {prepareBed,give} from './delivery.js';
import {quarterField} from './hound-scent.js';
import {emptyReturn,clearReply} from './field-reply.js';

export function newRetriever(){
  return {
    giveTo:null,observe:0,holdPlan:null,offerRoll:0,question:0,replyBeat:0,portrait:0,shy:0,cover:0,bracePaw:0,handler:0,dip:0,arch:0,rebound:0,wagPulse:0,peek:0,replyPitch:0,replyRoll:0,replyYaw:0,earDrop:0,nextTrail:4.39,shelterAt:-32,shelter:0,patrol:0,resting:0,trail:null,noseDown:0,scentListen:0,x:0,z:-4.293,rise:1,vel:0,lookX:.218,lookY:.188,joy:.13,wind:.55,
    run:0,stride:0,fetch:0,carry:0,side:1,pair:0,count:0,kind:0,size:1,secondKind:0,secondSize:1,counterweight:0,proud:0,curious:0,flinch:0,
    turn:0,drop:0,unload:0,grip:0,pickSite:null,reachX:0,reachZ:0,find:null,find2:null,commit:0,bearing:1,steerAhead:0,leaveLook:0,pace:0,focusX:0,cine:0,phase:'watch',pan:0,shake:0,fluff:0,snort:-2,
    shakeOff:-1,ownerCall:0,petSide:1,hen:false,barkAt:-99,sniffAt:-99,alert:.81,tracking:1,stepAt:0,catchAt:-99
  };
}
export function retrieve(h,b){
  const d=h.dog;
  const lane=b.path.lane;
  const target={slot:b.index,lane,site:b.path.point,kind:b.kind,hen:b.hen,size:b.size,landed:h.time+b.path.time};
  const job=h.retrievals[0];
  // A third landing becomes its own trip after the double hand-off.
  if(job&&job.items.length<2){
    job.items.push(target);
    job.plan.spacing=clamp((target.lane-job.lane)*job.plan.first,-.65,.65);
    return;
  }
  const weave=(b.index%2?1:-1)*(b.index%3===0?.091:.056);
  const side=lane>.13?-1:lane<-.13?1:b.index%2?-1:1;
  const show=clamp(lane*.191+weave*.52,-.103,.091);
  // Pick the grip before the first bird is lifted. A later hit can add
  // the outside bird without reversing the one already in his teeth.
  const style=h.nextGrip;
  const shift=h.grips()<.74?1:3;
  h.nextGrip=(style+shift)%4;
  // Alternate parallel and crossed loads after two trips of like silhouette.
  if((style===0||style===3)===h.lastParallel){
    if((h.nextGrip===0||h.nextGrip===3)===h.lastParallel)h.nextGrip=(style+4-shift)%4;
  }
  h.lastParallel=style===0||style===3;
  const tilt=(style<2?1:-1)*(.067+.13*h.grips());
  let first=side*(style===1||style===2?-1:1);
  if(h.gripRun===2*first)first=-first;
  h.gripRun=h.gripRun*first>0?h.gripRun+first:first;
  const plan={style,tilt,first,
    offset:19+20*h.grips(),swivel:(h.grips()-.5)*.42+.18*lane,
    secondAhead:style===1||style===3&&lane<0,parallel:style===0||style===3};
  h.retrievals.push({...target,items:[target],show,side,plan,start:-1,leg:0,mode:0});
}
export const laneScale=aspect=>Math.min(1.95,aspect);
// A short acceleration, a travelling stride and a symmetrical brake.
// Unlike smoothstep this keeps peak speed under control on a long run.
function strideCurve(start,stop,time){
  const k=.286,u=clamp((time-start)/(stop-start));
  const v=u<.5?u:1-u;
  const s=(v<k?.5*v*v/k:v-.5*k)/(1-k);
  return u<.5?s:1.-s;
}
const steer=(a,b,u)=>a+u*Math.atan2(Math.sin(b-a),Math.cos(b-a));
function route(h,job,dt){
  const d=h.dog,t=h.time,busy=h.active();
  // Stay under the grass until the second flight resolves. A late shot
  // redirects the dog from his actual position, without a cut or teleport.
  if(!job.leg&&job.mode===1&&job.items.length===2&&t-job.catch>.202){
    job.priorYaw=job.departYaw;
    job.leg=1;
    job.mode=0;
    job.start=-1;
    job.lane=job.items[1].lane;
    job.landed=job.items[1].landed;
    job.show=clamp((job.lane+job.items[0].lane)*.085,-.089,.082);
  }
  if(job.start<0){
    job.start=t;
    job.priorX=d.x;
    job.priorZ=d.z;
    job.priorRise=d.rise;
    job.lastDX=d.reachX;job.lastDZ=d.reachZ;
    const unit=laneScale(h.aspect)*fovSpan;
    job.heading=job.lane>d.x?1:-1;
    job.depth=job.items[job.leg].site.z;
    job.upZ=-(4.118+.074*Math.cos(job.slot*2.3))+.179*job.leg;
    const targetX=-job.lane*unit*job.depth;
    const dx=targetX+d.x*unit*d.z,dz=job.depth-d.z;
    job.departYaw=Math.atan2(dx,dz);
    if(job.leg&&Math.abs(dx)<.82){
      // Two close falls can be gathered from the same side of the trail.
      job.departYaw=steer(job.priorYaw,job.departYaw,ramp(.194,.824,Math.abs(dx)));
    }
    job.items[job.leg].pose=job.departYaw;
    // At a double hand-off, plant beneath the chest and square it
    // toward the hunter before lowering two separate loads.
    job.presentYaw=job.side*(job.leg?.291:.574)-job.show*.93;
    const dx2=-job.show*unit*job.upZ-targetX;
    const dz2=job.upZ-job.depth;
    job.homeYaw=Math.atan2(dx2+.486*job.side,dz2);
    const turn=Math.abs(steer(d.bearing??.913,job.departYaw,1)-(d.bearing??.913));
    job.push=.12+turn*.083;
    // The cover must take the bird's weight before the dog's last bound.
    const length=Math.hypot(dx,dz);
    job.catch=Math.max(t+job.push+.303+length*.462,job.landed+.265);
    const swing=Math.abs(steer(job.departYaw,job.homeYaw,1)-job.departYaw);
    job.hitch=.133+.129*swing;
    job.duration=job.hitch+.48+.402*Math.hypot(dx2,dz2)+(job.leg?.123:.022);
    job.showTime=job.catch+job.duration;
    job.hold=job.leg?1.47:job.slot===0?1.307:
      job.slot===11?1.218:[.82,.807,.958,.874][job.slot%4];
    job.short=job.leg===1;
    job.departure=job.catch;
    job.finished=job.showTime+job.hold+1.513;
  }
  const reserve=busy||(!job.leg&&job.items.length===2);
  if(reserve&&t>=job.catch){
    job.departure=t;
    job.showTime=t+job.duration;
    job.finished=job.showTime+job.hold+1.513;
  }
  const sec=t-job.start;
  const take=t-job.departure;
  const present=t-job.showTime;
  // A brief thank-you stroke makes him wait until the hand lifts.
  if(!busy&&!job.thanked&&present>.094&&present<job.hold&&h.t-d.patAt<.175){
    job.thanked=true;
    job.hold+=.267;job.finished+=.267;
  }
  const handoff=present-job.hold;
  const chase=strideCurve(job.start+job.push,job.catch-.023,t);
  const returnAge=take/job.duration;
  const back=strideCurve(job.departure+job.hitch,job.showTime+.018,t);
  const stride=d.stride;
  const run=ramp(0,.318,sec)*(1-ramp(-.347,-.031,t-job.catch))+
         ramp(job.hitch-.124,job.hitch+.172,take)*(1-ramp(-.403,.017,present));
  d.stride+=dt*(11.2+run*4.1+Math.sin(3.1*t));
  const bound=run*Math.cos(stride);
  const send=ramp(.018,.176,sec)*(1-ramp(.199,.489,sec))*(1-ramp(-.39,-.14,take));
  const dive=ramp(.022,job.short?.31:.416,sec);
  const tuck=ramp(-.325,.251,handoff);
  const cock=bell(present,.302,.285);
  const offer=bell(present,.797,.28);
  const shift=bell(present,1.123,.189);
  // Let the return overshoot the first forepaw. The next step travels
  // across the handler before the head leads away into the field.
  const followThrough=job.leg?strideCurve(-.34,.582,present)*ramp(.32,-.21,handoff):0;
  const drift=job.leg?strideCurve(.118,1.112,present)*ramp(.403,.068,handoff):0;
  const quarter=job.leg?bell(present,.583,.343):0;
  const last=d.rise;
  const roll=ramp(-.53,-.365,take)*(1-ramp(-.226,-.082,take));
  // Reach the edge under cover. Plant the forefeet, roll the shoulders
  // through the stems and transfer weight forward in a single rising arc.
  const toward=Math.sign(job.show-job.lane)||job.side;
  const lift=ramp(.166,.932,back);
  const curve=Math.sin(Math.PI*back);
  const drive=ramp(.026,.47,returnAge);
  const nose=bell(returnAge,.545,.19);
  const brace=bell(present,-.127,.137);
  let rise=mix(job.priorRise,.047+.031*bound+.043*run+.02*roll,dive);
  const cover=job.short?0:bell(t-job.landed,-.054,.133);
  rise=rise*(1-.51*cover)-.079*bell(t-job.catch,.004,.082);
  if(reserve&&t>job.catch)rise+=.025*ramp(.02,.355,t-job.catch)*(.68+.32*Math.sin(stride*.347));
  rise+=.036*nose-.022*brace;
  rise=mix(rise,1.005+.021*bell(present,-.02,.176)-.027*bell(present,.233,.171)+
    .019*offer-.01*shift+.013*Math.sin(5.3*present),lift);
  d.rise=clamp(rise-.049*tuck,.018,1.065);
  d.vel=clamp((d.rise-last)/Math.max(.001,dt),-7,7);
  d.z=mix(mix(job.priorZ,job.depth,chase),job.upZ,back)+.027*offer
    +.014*tuck-.024*nose+.012*brace+.103*followThrough;
  const inArc=job.heading*(job.short?.009:.018);
  const high=mix(job.priorX,job.lane,chase)+inArc*Math.sin(Math.PI*chase)*(1-back);
  d.x=mix(high,job.show,back)+job.side*.022*curve*(1-1.89*back)+.005*job.side*offer+job.side*(.025*drift-.009*followThrough);
  // Orient to the tangent ahead of each planted foot, rather than to
  // instantaneous speed, which crosses zero twice at the pickup.
  const next=job.items[1];
  const toSecond=!job.leg&&next?Math.atan2((next.lane-job.lane)*laneScale(h.aspect)*4.17,-.162):job.homeYaw;
  const rollIn=ramp(.093,.364,t-job.catch);
  const ready=reserve&&(!next||job.leg);
  const noseTo=ready?steer(job.departYaw,job.homeYaw,.394):toSecond;
  const turnAhead=steer(job.departYaw,noseTo,rollIn);
  const through=steer(turnAhead,job.homeYaw,ramp(.081,.315,take)*(1-Number(reserve)));
  const settle=steer(through,job.presentYaw,ramp(.183,.836,back));
  d.bearing=settle-.266*job.side*quarter;
  const towardHome=steer(job.departYaw,noseTo,ramp(.041,.282,t-job.catch));
  const faceHome=steer(towardHome,job.homeYaw,ramp(.049,.226,take)*(1-Number(reserve)));
  const findLane=steer(faceHome,job.presentYaw,ramp(.095,.731,back));
  d.steerAhead=findLane;
  d.leaveLook=0;
  d.commit=1;
  const at=t-job.catch;
  if(next&&next.pose==null){
    const dx=(next.site.x-job.site.x),dz=next.site.z-job.site.z;
    next.pose=steer(job.departYaw,Math.atan2(dx,dz),ramp(.194,.824,Math.abs(dx)));
  }
  d.pickSite=job.items[job.leg].site;
  d.grip=ramp(-.243,-.034,at)*ramp(.221,.065,at);
  // The route describes the point reached by the jaws. Stop the
  // shoulders short of it with enough room to lower the head.
  const lean=.531;
  const swingX=.126-lean*Math.sin(job.departYaw);
  const swingZ=-lean*Math.cos(job.departYaw);
  const uncurl=ramp(.741,.084,at);
  // Keep the point under the breast travelling with the landing point.
  // A second easing would briefly reverse the centre at a short fall.
  const stalk=chase;
  d.reachX=mix(job.lastDX,swingX,stalk)*uncurl;
  d.reachZ=mix(job.lastDZ,swingZ,stalk)*uncurl;
  d.run=run;
  d.turn=job.heading*(.68*roll+.35*send)+toward*.31*curve
    +job.side*(.344*(1-drive)*back-.129*nose+.057*offer);
  d.phase=take<-.118?'chase':take<.116?'take':present<-.264?'return':handoff>.012?'down':'offer';
  d.pan=clamp(d.x*2.1,-1,1);
  d.side=job.side;d.hen=job.hen;d.holdPlan=job.plan;
  if(!job.leg)job.firstCatch=job.catch;
  d.drop=d.unload=0;
  d.carry=ramp(-.016,.062,t-job.firstCatch);
  d.pair=job.leg?ramp(-.016,.141,t-job.catch):0;
  d.find=t>=job.items[0].landed&&t<job.firstCatch+.125?job.items[0]:null;
  d.find2=next&&t>=next.landed&&(!job.leg||at<.168)?next:null;
  d.count=d.carry>.08?1+(d.pair>.08?1:0):0;
  d.kind=job.kind;d.size=job.size;
  d.secondKind=job.items[1]?.kind??0;
  d.secondSize=job.items[1]?.size??1;
  // A wet guard hair can catch a piece of down. He inhales, screws up
  // his nose and blows it clear. Save the instant across variable steps.
  const tufts=!job.leg&&job.items.some(b=>b.slot===0||b.slot===5||b.slot===11);
  d.fluff=tufts&&take>.073?(job.slot===5?-1:1):0;
  d.snort=d.fluff?present-(job.slot===5?.303:.476):-2;
  if(d.fluff&&d.snort>=-.072&&!job.puffed){
    job.puffed=true;
    h.emit('snort',{pan:d.pan,power:.673});
  }
  d.fetch=ramp(.075,.26,sec)*(1-tuck);
  d.proud=lift*(.718+.212*offer-.084*tuck);
  d.offerRoll=job.plan.tilt*d.proud*(.87+.32*quarter);
  d.shake=(job.leg?.065:.236)*bell(present,.183,.158)*Math.sin(present*15.3);
  const nod=(job.slot%3===1?-1:1);
  const peek=bell(present,-.097,.235);
  const aside=bell(present,.682+.118*nod,.202);
  const grip=bell(present,.305,.092);
  d.curious=nod*(.331*cock-.261*aside+.13*shift)+.34*d.shake;
  const glance=job.plan.swivel*d.proud*1.05+job.heading*((job.leg?.314:.403)*peek)-job.side*(job.leg?.084+.626*aside:.095+.481*aside)+.21*d.shake+nod*.11*grip;
  d.lookX=damp(d.lookX,mix(job.heading*.795,glance-.684*job.side*tuck,ramp(.06,.358,take)),17,dt);
  d.lookY=damp(d.lookY,mix(-.41,-.012+.15*offer-.154*quarter-.126*grip-.68*tuck-.072*tuck,back),14.1,dt);
  d.joy=damp(d.joy,.38+.61*d.proud,12,dt);
  d.alert=run*.3+d.proud*.5;
  const second=!job.leg?job.items[1]:null;
  const canPan=!h.active();
  const view=job.slot%4;
  const low=ramp(.258,.716,sec);
  const tilt=ramp(.29,1.13,returnAge);
  const ret=ramp(-.358,.789,handoff);
  const close=job.leg?.88:view===1?.55:view===2?.81:view===3?.682:.99;
  const lead=second?.305:close;
  const follow=job.short?.24:low*(view===1?.296:.228);
  const speed=second?ramp(second.landed-.053,second.landed+.32,t):1;
  const strength=follow+(lead-follow)*tilt;
  d.cine=canPan?speed*mix(strength,second?.24:0,ret):0;
  const lane=mix(job.lane,job.show,ramp(.005,.856,returnAge));
  d.focusX=second?mix(lane,second.lane,ramp(-.029,.45,handoff)):lane;
  // Settle onto the forepaw below the outside bird, take up the slack
  // in the jaw, then shift back across before pushing off to turn.
  const plant=ramp(-.374,.058,present)*ramp(.367,-.119,handoff);
  const change=.68+.451*bell(present,.276,.187)-.44*bell(present,.61,.184)
    +.29*bell(present,1.033,.221)-.77*tuck;
  d.counterweight=job.side*d.pair*plant*change;
  d.shoulder=job.heading*peek*.019-job.side*(aside*.013+.025*tuck);
  d.rush=job.heading*roll;
  if(handoff>-.34&&!reserve){
    job.bank??=prepareBed(h,job);
    give(h,job,handoff);
  }
  if(d.run>.47&&d.stride>=d.stepAt){
    d.stepAt=d.stride+Math.PI*(.92+.13*Math.cos(stride));
    h.emit('runstep',{pan:d.pan,power:(.48+.38*run)*(.9+.1*Math.sin(t*23))});
  }
  if(job.mode===0&&t>=job.catch){
    job.mode++;d.catchAt=h.t;d.picked=job.items[job.leg].slot;h.emit('take',d);
  }
  if(job.mode===1&&present>=-.463){
    job.mode++;h.emit('emerge',d);
  }
  if(job.mode===2&&present>=-.071){
    job.mode++;h.emit('present',d);
  }
  if(job.mode===3&&present>=.152){
    job.mode++;
    if(!job.leg&&job.slot%3!==1)h.emit('shake',d);
  }
  if(t>=job.finished){
    h.retrievals.shift();
    d.cine=second&&canPan?.24:0;
    d.count=d.pair=d.carry=d.fetch=d.proud=d.run=d.shake=d.fluff=0;
    d.lookY=-.24;d.vel=0;
    h.dogWatch=0;
    h.lastOffer=t;
    d.restX=d.x;d.restZ=d.z;d.restYaw=d.bearing;d.restSide=-1;
  }
}

export function animateRetriever(h,dt){
  const d=h.dog;
  const demo=h.mode==='demo';
  const follow=h.birds.find(b=>b.state==='fly'&&b.y<.626);
  const shot=h.time-h.lastShot;
  const end=h.time-h.lastEnd;
  const opener=demo&&h.birds[0].intro&&h.birds[0].state==='fly';
  d.wind=h.wind;d.shelter=0;d.giveTo=null;d.observe=0;
  d.flinch=ramp(.005,.051,shot)*(1-ramp(.085,.319,shot));
  d.tracking=follow?1:0;
  if(h.retrievals.length){
    d.resting=0;d.trail=null;d.noseDown=d.scentListen=0;
    route(h,h.retrievals[0],dt);
    return;
  }
  d.phase='watch';d.offerRoll=0;
  d.commit=0;d.grip=d.reachX=d.reachZ=d.drop=0;d.leaveLook=0;
  d.unload=0;
  d.pickSite=d.find=d.find2=null;
  d.count=d.pair=d.run=d.proud=d.carry=d.fetch=d.shake=d.cine=d.rush=d.shoulder=d.counterweight=d.fluff=0;
  if(h.emptyAt>=0&&h.mode==='play'){
    emptyReturn(h,d,dt);
    return;
  }
  clearReply(d);
  const standby=h.mode==='end'||h.waiting;
  const miss=!demo&&shot<.93;
  const wait=h.birds.some(b=>b.state==='wait')&&!follow;
  const cycle=h.t%11.41;
  const start=opener?h.birds[0].age:0;
  const baffled=standby&&!h.waveHit;
  const inspect=opener?bell(start,.445,.238):baffled?bell(end,.585,.337):0;
  const scent=bell(cycle,4.14,.62)+bell(cycle,8.96,.61);
  const glance=opener?ramp(.159,.353,start)*ramp(.692,.51,start):0;
  let rise=.42+.14*Math.sin(.88*h.t);
  if(opener)rise=.993+.008*Math.cos(h.t*3.45)-.037*glance+.029*bell(start,.861,.222);
  else if(standby)rise=.984+.053*Math.cos(h.t*4.3)+.095*bell(end,.43,.156);
  else if(follow)rise=.35+.494*ramp(.081,.827,follow.age)+.037*Math.sin(h.t*2.81)+.024*Math.sin(h.t*1.18)-.21*scent;
  if(miss)rise*=1-.964*ramp(.025,.19,shot)*(1-ramp(.295,.747,shot));
  if(demo&&!opener){
    const settle=.833+.029*Math.sin(h.t*2.11)-.152*scent;
    rise=follow?mix(settle,rise,ramp(.111,.987,follow.age)):settle;
  }else if(wait)rise=.036;
  const arrival=h.t-h.whistleAt;
  const answer=hearingCall(arrival)*(demo?1:.82);
  rise=mix(rise,callHeight(arrival),answer);
  const k=miss||answer>.05?17.8:rise>d.rise?9.65:11.2;
  d.vel+=(rise-d.rise)*k*k*dt;
  d.vel=clamp(d.vel*Math.exp(-1.18*k*dt),-3.917,3.674);
  d.rise=clamp(d.rise+dt*d.vel,0,1.13);
  const hidden=ramp(.69,.24,d.rise);
  // Once planted, the chest can only shift by the width of a shoulder.
  // Let the eyes and neck follow a new flight, not the whole dog.
  const axis=laneScale(h.aspect);
  const stride=(demo?.016:.022+.319*hidden*hidden)/Math.max(.53,axis);
  const lean=follow?clamp(follow.x-.5,-.42,.42)*.076:0;
  d.resting=damp(d.resting,0,arrival<3?2.39:.312,dt);
  const wantX=(opener?0:demo?lean*.44:h.dogAim*.384+lean)-.049*d.resting;
  d.x+=clamp((wantX-d.x)*dt*(.47+2.3*hidden),-stride*dt,stride*dt);
  d.turn=damp(d.turn,clamp((wantX-d.x)*axis*1.06,-.162,.162),4.28,dt);
  const depth=opener?-4.293:-4.33-.139*hidden+.054*inspect;
  const rubbing=ramp(1.16,.252,h.t-(d.patAt??-3));
  const join=Math.max(ramp(.073,.833,arrival)*ramp(3.36,1.92,arrival),rubbing*clamp(1-(h.t-h.whistleAt-3)*.116,.26,1));
  // Take up the last hand's breadth of space as contact is made.
  const nuzzle=rubbing*ramp(.04,.88,join)*ramp(.49,1.3,h.aspect);
  d.z=damp(d.z,mix(depth,-3.813,join)+.113*nuzzle,5.45+1.61*join,dt);
  const rest=h.time-h.lastOffer;
  if(rest>=0&&rest<1.423&&d.restZ!==undefined){
    // Clear the hand-off under the tall edge of the run. The nose
    // checks back before the planted hind foot starts the next stride.
    d.drop=0;
    const settle=strideCurve(.298,1.328,rest);
    const spot=d.restSide*.016;
    const across=(d.restSide*.019*(1-settle)-.029*settle)*Math.sin(Math.PI*settle);
    d.x=mix(d.restX,spot,settle)+across;
    d.z=mix(d.restZ,depth,settle);
    d.rise=mix(.087+.031*Math.sin(8.3*rest),d.rise,ramp(.267,1.061,rest));
    const tangent=Math.atan2((spot*(-depth)+d.restX*d.restZ)*axis*fovSpan,depth-d.restZ);
    const look=d.restSide*.22;
    const guide=phase=>steer(steer(steer(d.restYaw,look,ramp(-.125,.558,phase)),tangent,ramp(.317,.701,phase)),.639,ramp(.597,1.147,phase));
    d.bearing=guide(rest);d.steerAhead=guide(rest+.178);
    d.commit=ramp(1.423,1.023,rest);
    d.run=ramp(.274,.62,rest)*ramp(1.303,.937,rest)*.41;
    d.stride+=dt*15.8;
  }
  d.pan=clamp(2*d.x,-1,1);
  const eye=follow&&follow.x>-.073&&follow.x<1.078;
  if(demo&&h.t>2.62&&h.t<4.37){
    const come=ramp(2.62,2.825,h.t)*ramp(4.37,4.076,h.t);
    d.rise=mix(d.rise,1.036+.022*Math.cos(5.76*h.t),come);
    d.cine=.897*ramp(2.62,3.14,h.t)*ramp(4.429,3.858,h.t);
    d.focusX=d.x;
  }
  // Notice the drake over the wheat. Check the handler for a moment,
  // then turn the muzzle into the direction of flight, eyes leading.
  const commit=opener?ramp(.59,1.17,start)+ramp(-.13,-.82,start):1;
  const sideways=mix(.92,2.74,commit)*(1-.975*glance);
  const up=mix(.447,.93,commit)*(1-.887*glance);
  const gaze=eye?clamp((follow.x-.5-d.x)*sideways,-1,1):.057*Math.sin(h.t*1.83);
  const bobble=.057*Math.sin(h.t*2.61)*scent;
  d.lookX=damp(d.lookX,gaze+bobble,10.82,dt);
  d.lookY=damp(d.lookY,eye?clamp((.70-1.16*follow.y)*up,-.19,.63):.014+.065*Math.sin(h.t*1.38)-.18*scent,9.6,dt);
  d.alert=damp(d.alert,eye?.89-.48*glance:.19+.42*inspect,8,dt);
  d.curious=damp(d.curious,(opener?-1:h.wave%2?1:-1)*((opener?.61:.88)*inspect+.19*scent)+.27*miss,11,dt);
  const pleasure=h.mode==='end'&&h.hitCount>0?.95:opener?.127+.31*glance:
      eye?.24+.30*bell(follow.age,.53,.27):baffled?.05:.43;
  d.joy=damp(d.joy,pleasure,6.4,dt);
  if(demo||d.trail)quarterField(h,d,dt,join);
  if(d.rise>.56&&!h.dogWatch&&!opener){
    h.emit('emerge',d);
    h.dogWatch=1;
  }
  if(d.rise<.23)h.dogWatch=0;
  if(opener&&start>.945&&d.barkAt<h.t-8&&start<1.033){
    d.barkAt=h.t;h.emit('happy',d);
  }
  if(h.time>h.nextSniff&&d.rise>.66){
    h.nextSniff=h.time+3.74+2.74*(.5+.5*Math.sin(h.t*5.22));
    d.sniffAt=h.t;
    h.emit('sniff',d);
  }
}
