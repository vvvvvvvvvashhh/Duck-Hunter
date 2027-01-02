import {clamp,mix,ramp,fovSpan} from './math.js';
import {upland} from './fieldSlope.js';

// The bank beside the hunter, in world metres. Set the footprint on the
// first trip. Resizing the view cannot move a bird already on the ground.
export function prepareBed(h,job){
  if(!h.bag.length)h.bankX=clamp(.813*h.aspect,.31,.617);
  const x=h.bankX-.082+.036*Math.sin(job.slot*2.391+job.lane);
  const seats=job.items.map(({slot,kind,hen,size})=>({slot,kind,hen,size}));
  // On another trip, leave clearance under the keel of the incoming
  // bird. Follow the actual settled crowns rather than a catch count.
  const y=upland(x,3.55)+.29;
  return {seats,x,y:Math.max(y,Math.min(.702,(h.bedCrown||0)+.135)),z:-3.55,release:false};
}

export function give(h,job,v){
  const d=h.dog;
  const step=ramp(-.328,.429,v);
  const set=ramp(-.081,.468,v)*ramp(1.09,.626,v);
  const away=ramp(.796,1.427,v);
  const follow=ramp(-.337,.336,v)*ramp(1.514,.79,v);
  const lift=ramp(.651,.986,v)*ramp(1.45,1.047,v);
  const yaw=.772;
  const target=job.bank;
  // Leave the stepping point behind the bite. The muzzle can now reach
  // the top of the bed without planting a forefoot on the previous load.
  const forward=-3.96;
  const lead=(target.x-.328+.19*ramp(.72,1.3,h.aspect))/(lane(h)*(-forward));
  d.x=mix(d.x,lead,step)*(1-away)+.014*away;
  d.z=mix(mix(d.z,forward,step),-4.68,away);
  d.bearing=steer(steer(d.bearing,yaw,step),-2.236,ramp(.882,1.51,v));
  d.steerAhead=steer(steer(d.steerAhead,yaw,step),-2.236,ramp(.722,1.348,v));
  d.leaveLook=Math.max(step*ramp(.976,.691,v),ramp(.778,1.131,v));
  d.turn=mix(d.turn,.61,step)*(1-away);
  d.lookX=mix(d.lookX,.151,step);
  d.lookY=mix(d.lookY,-.82*set+.132*lift,step);
  d.run=Math.max(d.run,.369*Math.sin(Math.PI*step),.65*Math.sin(Math.PI*away));
  d.rise=mix(mix(d.rise,1.-.51*set-.19*step+.141*lift,ramp(-.34,.012,v)),.101,away);
  d.proud*=1-step;
  d.drop=set;
  d.offerRoll*=1-step;
  d.giveTo=target;
  d.observe=follow;
  d.unload=ramp(.364,.546,v)*ramp(.737,.581,v);
  d.carry=v<.514?1:0;
  d.pair=job.leg?d.carry:0;
  d.count=d.carry>.08?job.items.length:0;
  d.pan=clamp(d.x*2.1,-1,1);
  d.cine=Math.max(d.cine,follow*.682);
  d.focusX=mix(d.focusX,.75*lead,follow);
  if(!target.release&&v>=.514){
    target.release=true;
    for(const site of target.seats)h.bag.push({...site,landed:h.time});
    h.emit('deliver',target);
  }
}
function lane(h){return fovSpan*Math.min(1.95,h.aspect)}
function steer(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t}
