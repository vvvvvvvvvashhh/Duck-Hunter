import {clamp,mix,ramp,bell,damp} from './math.js';
import {hearingCall,callHeight} from './recall.js';

export function newRetriever(){
  return {
    x:0,z:-4.05,rise:1,vel:0,lookX:.218,lookY:.188,joy:.13,wind:.55,
    run:0,stride:0,fetch:0,carry:0,side:1,proud:0,curious:0,flinch:0,
    turn:0,pace:0,focusX:0,cine:0,phase:'watch',pan:0,shake:0,fluff:0,snort:-2,
    shakeOff:-1,ownerCall:0,petSide:1,hen:false,barkAt:-99,sniffAt:-99,alert:.81,tracking:1,stepAt:0,catchAt:-99
  };
}
export function retrieve(h,b){
  const d=h.dog;
  const lane=b.path.lane;
  // Bring each bird back, including both birds in a double. The second
  // circuit starts only once the first one is below the leaves.
  const weave=(b.index%2?1:-1)*(b.index%3===0?.091:.056);
  const side=lane>.13?-1:lane<-.13?1:b.index%2?-1:1;
  const show=clamp(lane*.38+weave,-.227,.227);
  h.retrievals.push({slot:b.index,lane,show,side,hen:b.hen,
    landed:h.time+b.path.time,start:-1,priorX:d.x,priorZ:d.z,priorRise:d.rise,
    mode:0,approach:0,showTime:0,hold:0,shake:0,back:0,previous:-1});
}
export const laneScale=aspect=>Math.min(1.95,aspect);
function route(h,job,dt){
  const d=h.dog,t=h.time,busy=h.active()||h.retrievals.length>1;
  if(job.start<0){
    job.start=t;
    job.priorX=d.x;
    job.priorZ=d.z;
    job.priorRise=d.rise;
    const length=Math.abs(job.lane-d.x)*laneScale(h.aspect);
    job.heading=job.lane>d.x?1:-1;
    // The cover must take the bird's weight before the dog's last bound.
    // There is no second wait if another retrieve has already taken place.
    job.catch=Math.max(t+.581+length*.337,job.landed+.258);
    // A heavy bird needs two bounds on the way back. Trade some of
    // the second and subsequent holds for the visible run out of cover.
    const reach=Math.abs(job.lane-job.show)*laneScale(h.aspect);
    const quick=job.slot%4===1;
    job.duration=(busy?.743:quick?.803:.859)+reach*.362;
    job.showTime=job.catch+job.duration;
    job.hold=busy?.603+(job.slot%2)*.068:job.slot===0?1.307:
      job.slot===11?1.218:[.82,.807,.958,.874][job.slot%4];
    job.upZ=-(3.756+.090*Math.cos(job.slot*2.3));
    job.short=job.landed<t;
    job.finished=job.showTime+job.hold+.351;
  }
  const sec=t-job.start;
  const take=t-job.catch;
  const present=t-job.showTime;
  // A brief thank-you stroke makes him wait until the hand lifts.
  if(!busy&&!job.thanked&&present>.094&&present<job.hold&&h.t-d.patAt<.175){
    job.thanked=true;
    job.hold+=.267;job.finished+=.267;
  }
  const retreat=present-job.hold;
  const chase=ramp(job.start+(job.short?.003:.091),job.catch-.038,t);
  const returnAge=take/job.duration;
  const back=ramp(.041,1.028,returnAge);
  const stride=d.stride;
  const run=ramp(.026,.178,sec)*(1-ramp(-.208,-.043,take))+
        ramp(.022,.158,take)*(1-ramp(-.241,.009,present));
  d.stride+=dt*(14.9+run*4.61);
  const bound=run*Math.cos(stride);
  const leap=bell(take,-.137,.075);
  // Turn on the shoulder as the grass opens. The head starts lowering
  // before the chest sinks, and continues forward during the last bound.
  const send=ramp(.018,.176,sec)*(1-ramp(.199,.489,sec))*(1-ramp(-.39,-.14,take));
  const dive=ramp(.033,job.short?.31:.395,sec);
  const lift=ramp(-.454,.022,present);
  const tuck=ramp(-.151,.115,retreat);
  const lower=ramp(-.031,.338,retreat);
  const leave=tuck*ramp(.346,.204,retreat);
  const arc=job.side*(.017*tuck+.024*lower);
  const cock=bell(present,.28,.18);
  const offer=bell(present,.683,.155);
  const shift=bell(present,.93,.104);
  const last=d.rise;
  const roll=ramp(-.53,-.365,take)*(1-ramp(-.226,-.082,take));
  const scuttle=bell(returnAge,.287,.112);
  const leapBack=bell(returnAge,.611,.126);
  const moving=bell(returnAge,.498,.349);
  const boundBack=.335*scuttle+.254*leapBack;
  const toward=Math.sign(job.show-job.lane);
  let rise=mix(job.priorRise,.125+.111*bound+.074*run+.282*leap+.264*roll+boundBack+.062*moving,dive);
  const cover=job.short?0:bell(t-job.landed,-.054,.133);
  rise=rise*(1-.559*cover)-.127*bell(take,.004,.071);
  rise=mix(rise,1.059+.097*bell(present,-.046,.114)-.053*bell(present,.145,.093)+
    .051*offer-.023*shift+.026*Math.sin(8.1*present),lift);
  d.rise=clamp(mix(rise,.065,lower),.018,1.16);
  d.vel=clamp((d.rise-last)/Math.max(.001,dt),-7,7);
  d.z=mix(mix(job.priorZ,-5.60,chase),job.upZ,back)+.057*bound+.072*offer
    +.039*send-.047*tuck-.354*lower+.092*scuttle-.061*leapBack;
  const high=mix(job.priorX,job.lane,chase)+
     job.heading*.032*Math.sin(Math.PI*chase)*(1-back);
  d.x=mix(high,job.show,back)+.008*bound+toward*(.029*scuttle-.017*leapBack)
    +.012*job.side*offer+.019*send*job.heading-arc;
  d.run=run;
  d.turn=job.heading*(1.285*roll+.46*leap-.244*scuttle+.481*send)
    +toward*(.182*leapBack+.353*Math.sin(Math.PI*back))-.31*job.side*leave;
  d.phase=take<-.118?'chase':take<.116?'take':present<-.264?'return':retreat>.012?'down':'offer';
  d.pan=clamp(d.x*2.1,-1,1);
  d.side=job.side;d.hen=job.hen;
  d.carry=ramp(-.016,.062,take)*(1-ramp(.291,.345,retreat));
  // A wet guard hair can catch a piece of down. He inhales, screws up
  // his nose and blows it clear. Save the instant across variable steps.
  const tufts=job.slot===0||job.slot===5||job.slot===11;
  d.fluff=tufts&&take>.073?(job.slot===5?-1:1):0;
  d.snort=present-(job.slot===5?.303:.476);
  if(d.fluff&&d.snort>=-.072&&!job.puffed){
    job.puffed=true;
    h.emit('snort',{pan:d.pan,power:.673});
  }
  d.fetch=ramp(.075,.26,sec)*(1-lower);
  d.proud=lift*(1-lower)*(.61+.39*offer);
  d.shake=(job.slot%3!==1?1:.36)*bell(present,.169,.113)*Math.sin(present*26.1);
  const nod=(job.slot%3===1?-1:1);
  const peek=bell(present,-.097,.235);
  const aside=bell(present,.682+.118*nod,.202);
  const grip=bell(present,.305,.092);
  d.curious=nod*(.81*cock-.51*aside+.19*shift)+.34*d.shake;
  const glance=job.heading*(.684*peek)-job.side*(.095+.481*aside)+.21*d.shake+nod*.11*grip;
  d.lookX=damp(d.lookX,mix(job.heading*.795,glance-.46*job.side*tuck,ramp(.06,.358,take)),17,dt);
  d.lookY=damp(d.lookY,mix(-.41,.046+.192*offer-.284*grip-.36*tuck-.16*lower,back),17,dt);
  d.joy=damp(d.joy,.38+.61*d.proud,12,dt);
  d.alert=run*.3+d.proud*.5;
  const second=h.retrievals[1];
  const canPan=!h.active();
  const view=job.slot%4;
  const low=ramp(.258,.716,sec);
  const tilt=ramp(-.061,.96,returnAge);
  const ret=ramp(-.196,.331,retreat);
  const close=view===1?.55:view===2?.81:view===3?.682:.99;
  const lead=second?.305:close;
  const follow=job.short?.24:low*(view===1?.296:.228);
  const speed=second?ramp(second.landed-.053,second.landed+.32,t):1;
  const strength=follow+(lead-follow)*tilt;
  d.cine=canPan?speed*mix(strength,second?.24:0,ret):0;
  const lane=mix(job.lane,job.show,ramp(.005,.856,returnAge));
  d.focusX=second?mix(lane,second.lane,ramp(-.029,.45,retreat)):lane;
  d.shoulder=job.heading*peek*.019-job.side*aside*.013;
  d.rush=job.heading*roll;
  if(run>.47&&d.stride>=d.stepAt){
    d.stepAt=d.stride+Math.PI*(.92+.13*Math.cos(stride));
    h.emit('runstep',{pan:d.pan,power:(.48+.38*run)*(.9+.1*Math.sin(t*23))});
  }
  if(job.mode===0&&take>=0){
    job.mode++;d.catchAt=h.t;h.emit('take',d);
  }
  if(job.mode===1&&present>=-.21){
    job.mode++;h.emit('emerge',d);
  }
  if(job.mode===2&&present>=-.071){
    job.mode++;h.emit('present',d);
  }
  if(job.mode===3&&present>=.152){
    job.mode++;
    if(job.slot%3!==1)h.emit('shake',d);
  }
  if(t>=job.finished){
    h.retrievals.shift();
    d.cine=second&&canPan?.24:0;
    d.carry=d.fetch=d.proud=d.run=d.shake=d.fluff=0;
    d.lookY=-.24;d.vel=0;
    h.dogWatch=0;
    h.lastOffer=t;
  }
}

export function animateRetriever(h,dt){
  const d=h.dog;
  const demo=h.mode==='demo';
  const follow=h.birds.find(b=>b.state==='fly'&&b.y<.626);
  const shot=h.time-h.lastShot;
  const end=h.time-h.lastEnd;
  const opener=demo&&h.birds[0].intro&&h.birds[0].state==='fly';
  d.wind=h.wind;
  d.flinch=ramp(.005,.051,shot)*(1-ramp(.085,.319,shot));
  d.tracking=follow?1:0;
  if(h.retrievals.length){
    route(h,h.retrievals[0],dt);
    return;
  }
  d.phase='watch';
  d.run=d.proud=d.carry=d.fetch=d.shake=d.turn=d.cine=d.rush=d.shoulder=d.fluff=0;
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
  else if(follow)rise=.28+.562*ramp(.04,.512,follow.age)+.087*Math.sin(h.t*3.72)-.29*scent;
  if(miss)rise*=1-.964*ramp(.025,.19,shot)*(1-ramp(.295,.747,shot));
  if(wait)rise=.036;
  const arrival=h.t-h.whistleAt;
  const answer=hearingCall(arrival)*(demo?1:.82);
  rise=mix(rise,callHeight(arrival),answer);
  const k=rise>d.rise?16.9:20.45;
  d.vel+=(rise-d.rise)*k*k*dt;
  d.vel=clamp(d.vel*Math.exp(-1.18*k*dt),-3.917,3.674);
  d.rise=clamp(d.rise+dt*d.vel,0,1.13);
  const hidden=ramp(.69,.24,d.rise);
  const stride=(.031+hidden*1.83)/Math.max(.72,h.aspect);
  const wantX=opener?0:follow?h.dogAim*.78+clamp(follow.x-.5,-.42,.42)*.14:h.dogAim*.82;
  d.x+=clamp((wantX-d.x)*dt*(.41+6.32*hidden),-stride*dt,stride*dt);
  const depth=opener?-4.03:-4.061-.194*hidden+.127*inspect;
  d.z=damp(d.z,mix(depth,-3.79-.061*bell(arrival,.261,.121),answer),5.2+2.9*answer,dt);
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
  if(d.rise>.56&&!h.dogWatch&&!opener){
    h.emit('emerge',d);
    h.dogWatch=1;
  }
  if(d.rise<.23)h.dogWatch=0;
  if((baffled&&end>.468&&end-dt<=.468)||(opener&&start>.945&&d.barkAt<h.t-8&&start<1.033)){
    d.barkAt=h.t;h.emit('happy',d);
  }
  if(h.time>h.nextSniff&&d.rise>.66){
    h.nextSniff=h.time+3.74+2.74*(.5+.5*Math.sin(h.t*5.22));
    d.sniffAt=h.t;
    h.emit('sniff',d);
  }
}
