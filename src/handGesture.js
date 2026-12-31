import {clamp,damp,mix,TAU} from './math.js';

// Reads one hand as a gun: the index knuckle aims and the thumb is the
// hammer. Landmark numbers follow the MediaPipe hand model.
const WRIST=0,THUMB_TIP=4,KNUCKLE=5,INDEX_PIP=6,MIDDLE_KNUCKLE=9,MIDDLE_PIP=10,PINKY_KNUCKLE=17;
const FINGERS=[[10,12],[14,16],[18,20]];
const span=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Part of the camera frame that spans the whole screen, and the screen
// point under a hand that has just settled. Ducks fly in the upper half.
export const REACH={w:.36,h:.38,margin:.03,homeX:.5,homeY:.42};
const FORGET=1.5;

// Distance from p to the segment ab.
function beside(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y;
  const k=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1));
  return Math.hypot(p.x-a.x-dx*k,p.y-a.y-dy*k);
}
// image: landmarks as fractions of the frame, whose width/height is ratio.
// world: the same landmarks in metres. The index finger is not checked,
// because pointing at the lens hides most of it.
export function readPose(image,world,ratio=16/9){
  const palm=span(world[WRIST],world[MIDDLE_KNUCKLE])||1;
  const curled=FINGERS.filter(([pip,tip])=>
    span(world[tip],world[WRIST])<span(world[pip],world[WRIST])*1.06).length;
  // The picture shows a folded thumb better than the estimated depth does,
  // while depth still sees a thumb that points at the camera. Use both.
  const flat=[WRIST,THUMB_TIP,KNUCKLE,INDEX_PIP,MIDDLE_KNUCKLE,PINKY_KNUCKLE]
    .map(i=>({x:image[i].x*ratio,y:image[i].y,z:0}));
  const [wrist,thumb,knuckle,pip,middle,pinky]=flat;
  const size=Math.max(span(wrist,middle),span(wrist,knuckle),span(knuckle,pinky)*1.4)||1;
  const lift=.3*beside(thumb,knuckle,pip)/size+.55*span(world[THUMB_TIP],world[MIDDLE_PIP])/palm;
  return {gun:curled>1,lift};
}

// One Euro filter: steady when the hand rests, quick when it swings.
function axis(){
  const smooth=(cutoff,dt)=>1-Math.exp(-TAU*cutoff*dt);
  return {
    x:0,v:0,raw:0,
    set(x){this.x=this.raw=x;this.v=0},
    shift(d){this.x+=d;this.raw+=d},
    push(x,dt){
      this.v=mix(this.v,(x-this.raw)/dt,smooth(3.2,dt));
      this.raw=x;
      this.x=mix(this.x,x,smooth(1.7+12*Math.abs(this.v),dt));
    }
  };
}

// Compare the thumb with its own recent height, not with a fixed angle.
export function createTrigger(){
  let rest=0,armed=false;
  return {
    reset(){rest=0;armed=false},
    // Returns 'up', 'falling' or 'shot'.
    push({gun,lift},dt){
      rest=Math.max(.45,damp(rest,lift,lift>rest?14:.25,dt));
      if(!gun)armed=false;
      else if(lift>rest*.82)armed=true;
      else if(armed&&lift<rest*.62){armed=false;return 'shot'}
      return armed&&lift<rest*.88?'falling':'up';
    }
  };
}

export function createAimer(){
  const x=axis(),y=axis(),trigger=createTrigger();
  const box={x:.5,y:.5};
  const aim={x:REACH.homeX,y:REACH.homeY};
  let last=-Infinity,began=0,settled=null,hold=null,gun=false,gunAt=-Infinity;

  const inFrame=(v,size)=>clamp(v,size/2+REACH.margin,1-size/2-REACH.margin);
  // A hand that leaves the box drags it along, so no corner of the screen
  // needs an exact seating position.
  function drag(px,py){
    box.x=inFrame(clamp(box.x,px-REACH.w/2,px+REACH.w/2),REACH.w);
    box.y=inFrame(clamp(box.y,py-REACH.h/2,py+REACH.h/2),REACH.h);
  }
  const centred=(px,py)=>({x:inFrame(px-(REACH.homeX-.5)*REACH.w,REACH.w),
    y:inFrame(py-(REACH.homeY-.5)*REACH.h,REACH.h)});
  const mapX=px=>clamp((px-box.x)/REACH.w+.5),mapY=py=>clamp((py-box.y)/REACH.h+.5);

  // One camera result. Returns the aim point if the thumb has fired.
  function sample(image,world,now,ratio){
    const gap=now-last;
    if(gap<=0)return null;
    const px=1-image[KNUCKLE].x,py=image[KNUCKLE].y;
    const pose=readPose(image,world,ratio),fresh=gap>FORGET;
    if(fresh){began=now;settled=null;trigger.reset();hold=null;Object.assign(box,centred(px,py))}
    // Centre the box once on a hand that has come to rest, without a jump.
    if(settled&&now<settled.until){
      const {x:bx,y:by}=box;
      box.x=damp(bx,settled.x,5,gap);box.y=damp(by,settled.y,5,gap);
      // The box moved, not the hand, so keep this out of the speed.
      x.shift((bx-box.x)/REACH.w);y.shift((by-box.y)/REACH.h);
    }
    drag(px,py);
    if(fresh||gap>.25){x.set(mapX(px));y.set(mapY(py))}
    else{x.push(mapX(px),gap);y.push(mapY(py),gap)}
    last=now;
    // One misread frame must not take the gun out of the player's hand.
    if(pose.gun)gunAt=now;
    gun=pose.gun=now-gunAt<.3;
    if(!settled&&gun&&now-began>.3&&Math.hypot(x.v,y.v)<.5)settled={...centred(px,py),until:now+.8};
    const state=trigger.push(pose,Math.min(gap,.1));
    // Coast on the motion from before the thumb fell. A falling thumb
    // nudges the knuckle, but the hand may still be following a duck.
    if(state==='up')hold=null;
    else if(!hold)hold={x:x.x,y:y.x,vx:x.v,vy:y.v,at:now};
    if(state!=='shot')return null;
    const {x:sx,y:sy}=place(now);
    hold=null;
    return {x:sx,y:sy};
  }
  function place(now){
    if(hold&&now-hold.at<.24){
      const t=now-hold.at;
      aim.x=clamp(hold.x+hold.vx*t);aim.y=clamp(hold.y+hold.vy*t);
    }else{
      // Cover part of the camera delay without overshooting a stop.
      const lead=clamp(now-last+.02,0,.05);
      aim.x=clamp(x.x+x.v*lead);aim.y=clamp(y.x+y.v*lead);
    }
    return aim;
  }
  return {
    sample,place,box,
    get gun(){return gun},
    seen:now=>now-last<.35,
    reset(){last=-Infinity;settled=null;hold=null;gun=false;gunAt=-Infinity;trigger.reset()}
  };
}
