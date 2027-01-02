import {upland} from './fieldSlope.js';
import {clamp,pointAtUV,fovSpan,ramp} from './math.js';

// A duck, the dog's route, and the impact in the reeds all refer to this
// single trajectory, even across a resize or a skipped display frame.
export function trajectory(b,aspect,wind){
  const origin={set(x,y,z){this.x=x;this.y=y;this.z=z}};
  pointAtUV(b.x,b.y,b.z,aspect,origin);
  const edge=clamp((b.dir*(b.x-.5)-.29)/.21);
  const speed=b.intro?.79:clamp(Math.abs(b.dx)*aspect*b.z*fovSpan*.67,.29,1.92);
  const lateral=b.intro?b.dir*speed:clamp(b.velocityX,-2.48,2.48);
  const vx=lateral*(1-.73*edge)+.08*wind;
  const vy=.253+clamp(b.intro?b.pitch*1.02:b.velocityY,-.91,.94);
  const vz=clamp((-5.67-origin.z)*1.86,-4.8,3.05);
  const path={x:origin.x,y:origin.y,z:origin.z,vx,vy,vz,wind,
    roll:b.roll,pitch:b.pitch,yaw:b.yaw,phase:b.phase,glide:b.glide,launch:b.launch,alarm:b.alarm,dive:b.dive,open:b.open};
  const hit={set(x,y,z){this.x=x;this.y=y;this.z=z}};
  let hi=1.45,lo=.02;
  for(let i=0;i<15;i++){
    const sec=(hi+lo)*.5;
    location(path,sec,hit);
    if(hit.y>.258)lo=sec;
    else hi=sec;
  }
  location(path,hi,hit);
  path.time=hi;
  path.point=hit;
  // Guide the retriever to the same track through the rear rank of reeds.
  path.lane=clamp(hit.x/(-hit.z*fovSpan*aspect),-.475,.475);
  // Finish in the surveyed bed. The final position is the folded bird's
  // shoulder, shared with the hound and with the displaced vegetation.
  const d=5.754+.16*Math.sin(53.1*path.lane+1.93*b.index);
  const x=path.lane*fovSpan*Math.min(aspect,1.95)*d;
  const y=upland(x,d)+.067*b.size;
  path.settle={x:x-hit.x,y:y-hit.y,z:-d-hit.z};
  path.point={x,y,z:-d};
  return path;
}
export function location(path,t,out){
  const f=-Math.expm1(-1.38*t)/1.38;
  const q=-Math.expm1(-.88*t)/.88;
  const rest=path.settle;
  const k=rest?ramp(.066,1,t/path.time):0;
  out.set(path.x+path.vx*f+.205*path.wind*(t-f)+(rest?rest.x*k:0),
    path.y+path.vy*q-9.81/.88*(t-q)+(rest?rest.y*k:0),path.z+path.vz*f+(rest?rest.z*k:0));
}
