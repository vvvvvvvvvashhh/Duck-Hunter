import {bell,ramp,mix,damp} from './math.js';

// Timed from the departure of the last live bird, in game seconds.
// The short replies share the normal reload interval. A three-bird miss
// needs an extra beat for the dog to transfer his weight and lift a paw.
const poses=[null,['ask'],['tilt','bow','shake'],['cover','peek','prance']];
const durations={ask:1.61,tilt:1.94,bow:1.89,shake:1.92,cover:2.611,peek:2.773,prance:2.735};

export function lastBirdGone(h){
  const n=h.flights[h.wave];
  if(h.mode!=='play'||!poses[n]||h.waveHit||h.retrievals.length||h.birds.some(b=>b.state!=='out'))return;
  const choices=poses[n];
  const name=choices[h.emptyCounts[n]++%choices.length];
  h.emptyAt=h.time;
  h.emptyPose=name;
  h.interval=durations[name];
  h.whistleAt=h.shakeAt=-16;
  const d=h.dog;
  d.fromX=d.x;d.fromZ=d.z;d.fromRise=d.rise;d.fromTurn=d.turn;
  d.trail=null;d.noseDown=d.scentListen=d.ownerCall=d.resting=0;
  d.shakeOff=-1;d.sniffAt=-99;
  d.escape=h.lastExit;d.replyBeat=0;
  h.emit('empty',name);
}

export function emptyReturn(h,d,dt){
  const a=h.time-h.emptyAt,name=h.emptyPose,duration=durations[name];
  const paw=name==='cover'||name==='peek'||name==='prance';
  const single=name==='ask',tilt=name==='tilt',bow=name==='bow',shake=name==='shake';
  const peek=name==='peek',prance=name==='prance';
  const sign=d.escape;
  const approach=ramp(.025,paw?.482:.54,a);
  const fade=ramp(duration-.387,duration-.03,a);
  const watch=ramp(.055,.205,a)*ramp(.602,.316,a);
  const shakeHead=shake?ramp(.18,.351,a)*ramp(.709,.461,a)*Math.sin((a-.31)*17):0;
  const root=bow?ramp(.262,.666,a)*ramp(1.32,1.012,a):prance?bell(a,.392,.179):0;
  const duck=peek?bell(a,.408,.173):0;
  const bounce=bow?bell(a,1.387,.142):peek?bell(a,.716,.107):0;
  // The jaw closes before the questioning tilt. Keep the three-bird
  // bark on paw contact, then let the tilt follow the withdrawing paw.
  const liftAt=peek?.727:prance?.689:.565;
  const since=a-liftAt;
  const contact=.55;
  const barkTime=paw?liftAt+contact:single?.46:shake?.667:bow?.596:.558;
  const after=a-barkTime;
  const question=ramp(.137,.408,after)*ramp(duration-.052,duration-.48,a);
  const side=paw?1:sign*(bow||single&&h.emptyCounts[1]%2===0?-1:1);
  const cock=side*question*((single?.438:tilt?.484:.408)+.052*bell(after,.369,.103));
  const cover=paw?ramp(0,contact,since)*ramp(1.593,1.245,since):0;
  const glimpse=paw?ramp(-.249,.069,since)*ramp(1.61,1.412,since):0;
  const lower=paw?ramp(-.259,.16,since)*ramp(1.654,1.335,since):0;
  const back=tilt?bell(a,1.613,.129):0;
  const wiggle=bow?bell(a,.89,.49):prance?bell(a,2.164,.299):0;
  const wag=wiggle*Math.sin((a-.374)*14.65);
  d.handler=ramp(0,.268,a)*(1-fade);
  d.phase='empty';
  d.x=mix(d.fromX,paw?.043:.008,approach);
  d.z=mix(d.fromZ,paw?-3.844:bow?-3.981:-3.975,approach);
  d.pan=2*d.x;
  d.rise=mix(d.fromRise,1.,ramp(.045,.498,a));
  d.vel=0;
  d.run=.33*Math.sin(Math.PI*approach);
  d.stride+=dt*d.run*32;
  d.turn=d.fromTurn*(1-approach);
  d.bearing=paw?-.235:bow?.85:.483;
  d.steerAhead=.065;
  d.commit=ramp(.003,.356,a)*(1-fade);
  d.bracePaw=paw?ramp(-.365,-.027,since)*ramp(1.808,1.458,since):0;
  d.cover=cover;
  d.shy=paw?ramp(-.464,-.074,since)*ramp(1.921,1.523,since):0;
  d.portrait=paw?ramp(.001,.76,a)*ramp(duration-.012,duration-.781,a):0;
  d.dip=root+.76*duck;
  d.arch=root;
  d.rebound=bounce;
  d.wagPulse=wag;
  d.peek=glimpse;
  d.question=question;
  d.replyYaw=sign*(watch*(tilt?.91:shake?.48:peek?.18:.354)+back*.187)-.059*cock
    +.417*shakeHead+.163*lower+(prance?.233*bell(a,2.306,.156):0);
  d.replyPitch=-.056-watch*(tilt?.514:.236)+.481*lower-.032*glimpse+.361*duck+.212*root-.179*bounce
    +.103*shakeHead-.13*back+.069*question*(1-glimpse);
  d.replyRoll=cock*(1-.80*glimpse)-sign*(.162*watch+.152*back)
    -.212*shakeHead+.511*glimpse+.057*bell(since,.274,.158)*Number(paw);
  d.earDrop=.62*question+.35*root-.23*bounce+.35*shakeHead+.16*lower;
  d.lookX=damp(d.lookX,d.replyYaw,13,dt);
  d.lookY=damp(d.lookY,-d.replyPitch,12,dt);
  d.curious=d.replyRoll;
  d.joy=.075+.76*wiggle+.29*bounce+.27*bell(since,1.389,.275);
  d.alert=.68+.31*watch;
  d.focusX=d.x-(paw?.034:0);d.cine=.973*ramp(.03,.61,a)*ramp(duration-.014,duration-.497,a);
  if(after>=0&&!d.replyBeat){
    d.replyBeat=1;d.barkAt=h.t;h.emit('woof',d);
  }
  const breath=paw?.36:shake?.284:bow?.25:single?.128:.203;
  if(a>=breath&&a-dt<breath)h.emit('replyBreath',{pan:d.pan,shake,bow});
}

export function clearReply(d){
  d.replyBeat=d.question=d.portrait=d.shy=d.cover=d.bracePaw=d.handler=d.dip=d.arch=d.rebound=d.wagPulse=d.peek=0;
  d.replyPitch=d.replyRoll=d.replyYaw=d.earDrop=0;
}
