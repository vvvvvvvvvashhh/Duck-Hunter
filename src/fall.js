import {clamp,pointAtUV,fovSpan} from './math.js';

// A duck, the dog's route, and the impact in the reeds all refer to this
// single trajectory, even across a resize or a skipped display frame.
export function trajectory(b,aspect,wind){
  const origin={set(x,y,z){this.x=x;this.y=y;this.z=z}};
  pointAtUV(b.x,b.y,b.z,aspect,origin);
  const edge=clamp((b.dir*(b.x-.5)-.29)/.21);
  const vx=b.dir*(b.intro?.79:.93+.16*b.slot)*(1-.82*edge)+.08*wind;
  const vy=.37+clamp(b.pitch*1.02,-.62,.75);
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
  return path;
}
export function location(path,t,out){
  const f=-Math.expm1(-1.38*t)/1.38;
  const q=-Math.expm1(-.88*t)/.88;
  out.set(path.x+path.vx*f+.205*path.wind*(t-f),
    path.y+path.vy*q-9.81/.88*(t-q),path.z+path.vz*f);
}
