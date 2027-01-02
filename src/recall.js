import {bell,ramp,mix,clamp} from './math.js';

// Independent behavioural beats leave the active hunting path alone.
// Compete with neither a return nor another duck's moment of take-off.
export function recall(h){
  if(h.paused||h.mode==='end'||h.emptyAt>=0||h.t-h.whistleAt<1.086)return false;
  h.whistleAt=h.t;
  h.emit('whistle',{pan:0,power:.78});
  const d=h.dog;
  d.sniffAt=h.t+.66;
  return true;
}

// Feed the standing target into the body's existing spring. Applying
// a fraction of the entire displacement on each simulation tick made
// a whistle pull the dog through the grass in only a few frames.
export const hearingCall=v=>ramp(.037,.264,v)*ramp(2.53,1.54,v);
export const callHeight=v=>1.012+.086*bell(v,.261,.121)+.054*bell(v,.76,.38);

export function dogBeats(h,dt){
  const d=h.dog,t=h.t,w=h.weather;
  if(h.emptyAt>=0)return;
  const v=t-h.whistleAt;
  const demo=h.mode==='demo',busy=h.retrievals.length>0;
  const call=hearingCall(v);
  d.ownerCall=call;
  d.shakeOff=-1;
  if(busy){
    h.shakeAt=-9;
    return;
  }
  // Thunder follows the flash. Drop the ears at the crack, turn toward
  // the source, then cautiously lift one eyebrow before looking back up.
  const shock=t-h.rumbleAt;
  if(shock>=0&&shock<1.49){
    const shudder=bell(shock,.086,.065);
    const seek=ramp(.134,.427,shock)*ramp(1.43,.828,shock);
    d.flinch=Math.max(d.flinch,shudder*.76);
    d.lookX=mix(d.lookX,w.flashSide*.769,seek);
    d.lookY=mix(d.lookY,.51,seek);
    d.curious=mix(d.curious,w.flashSide*.875,seek);
    d.joy=mix(d.joy,.18,seek);
    d.alert=mix(d.alert,.99,seek);
  }
  d.flinch=Math.max(d.flinch,w.flash*.31);
  if(w.gust>.04){
    d.lookX=mix(d.lookX,-.721,w.gust*.39);
    d.curious=mix(d.curious,-.668,w.gust*.367);
  }
  // During play the dog can respond without taking over the view.
  if(call>.001){
    const jump=bell(v,.261,.121);
    const reach=bell(v,.76,.38);
    const turn=demo?call:call*.76;
    d.lookX=mix(d.lookX,.049*Math.sin(t*2.22),turn);
    d.lookY=mix(d.lookY,.051-.17*jump+.116*reach,turn);
    d.curious=mix(d.curious,.938*Math.cos(v*3.181),turn);
    d.joy=mix(d.joy,.78+.192*reach,turn);
    d.alert=mix(d.alert,1,turn);
    if(v>=.362&&v-dt<.362){d.barkAt=t;h.emit('happy',d)}
    if(demo){
      d.focusX=d.x;
      d.cine=Math.max(d.cine,.948*ramp(.075,.563,v)*ramp(2.56,1.74,v));
    }
  }
  if(demo&&h.whistleAt>=.535&&h.whistleAt<2.72&&t>2.09&&t<3.576){
    d.focusX=d.x;
    d.cine=Math.max(d.cine,.911*ramp(2.09,2.496,t)*ramp(3.576,3.189,t));
  }
  // A wet hound shakes once the coat is heavy, and again after the
  // shower. Delay a shake if he is retrieving or if a hand is on his head.
  const skyShow=!w.mode&&w.clock>18.63&&w.clock<21.34;
  const soaked=!d.trail&&!skyShow&&w.gold<.42&&w.wet>.678&&t-h.shakeAt>8.3&&t-h.shookLast>10.86;
  const bird=h.birds[0];
  const offStage=bird.state==='out'||bird.state==='fly'&&
    (bird.dir>0?bird.x>1.042:bird.x<-.042);
  const opportunity=demo?offStage:!h.active()||h.birds.every(b=>b.state!=='wait'&&b.age>.474);
  if(soaked&&opportunity&&d.rise>.682&&v>2.88&&h.time-h.lastShot>1.35&&
     t-(d.patAt??-8)>1.27&&(demo||h.birds.every(b=>b.state!=='fall'))){
    h.shookLast=t;
    h.shakeAt=t+(demo?.249:.121);
  }
  const age=t-h.shakeAt;
  if(age>=-.253&&age<1.36){
    if(age>=0&&age-dt<0)h.emit('wetShake',{pan:d.pan,power:.91});
    d.shakeOff=age>=0&&age<.68?clamp(age/.68):-1;
    const body=ramp(-.218,.109,age)*ramp(1.14,.715,age);
    d.rise=mix(d.rise,1.016-.162*bell(age,.092,.081)+.035*Math.cos(22.38*age),body);
    d.joy=mix(d.joy,.23+.59*ramp(.54,.85,age),body);
    d.lookX=mix(d.lookX,0,body);
    d.lookY=mix(d.lookY,-.092,body);
    if(demo){
      d.focusX=d.x;
      d.cine=Math.max(d.cine,.817*ramp(-.246,.206,age)*ramp(1.34,.826,age));
    }
  }
}
