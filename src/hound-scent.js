import {clamp,ramp,mix,fovSpan,bell} from './math.js';

// Footprints on a narrow game trail. Metres relative to the near bank,
// with separate tangents for each side of a bend. The halt at the stalk
// is long enough to transfer the load before the inside forepaw pivots.
const trail=[
  // time   x    z      dx    dz    heading (unwrapped)
  [0,       0,    0,      0,    0,      .89],
  [.48,    .088, .032,   .52,  .14,    1.344],
  [1.09,   .642, .004,   .91, -.34,    1.949],
  [1.66,   .997,-.274,   .18, -.223,   2.377],
  [2.32,  1.03, -.329,   .041,-.028,   2.47],
  [2.81,  1.07, -.456,   .038,-.579,   3.142],
  [3.51,   .71, -.994,  -.961,-.466,   4.39],
  [4.43,  -.164,-1.129, -.845, .014,   4.759],
  [5.25,  -.633,-1.052, -.073, .077,   4.925],
  [6.23,  -.687,-.964,  -.11,  .162,   5.353],
  [6.91,  -.743,-.631,   .102, .756,   6.597],
  [7.53,  -.533,-.231,   .631, .47,    7.346],
  [8.27,  -.188,-.091,   .095, .027,   7.489],
  [8.88,  -.164,-.082,   0,    0,      7.541]
];
// As the first heavy drops reach the bank, back across the run and
// turn under the tall edge. Wait there, ears down, then come part-way
// back out to brace and shake. This route also runs in manual weather.
const shelter=[
  [0,       0,     0,      0,     0,    .96],
  [.52,    .064,  .106,   .058,  .23,  .29],
  [1.12,  -.053,  .19,   -.46,  -.038,-.789],
  [1.87,  -.59,   .059,  -.78,  -.38, -1.94],
  [2.57, -1.007, -.283,  -.18,  -.139,-2.14],
  [3.31, -1.026, -.317,   .036, -.028,-1.68],
  [4.11,  -.949, -.281,   .162,  .086,-.44],
  [4.69,  -.743, -.169,   .54,   .28,  .636],
  [5.46,  -.461,  .038,   .037,  .047, .997],
  [6.49,  -.434,  .07,    .019,  .017, .806],
  [7.63,  -.391,  .081,   .039, -.023, .629],
  [8.42,  -.19,  -.014,   .38,  -.12, 1.249],
  [9.19,   .018, -.099,   .069, -.028,1.667],
  [10.54,  .069, -.124,   .024,  .043,1.309],
  [11.32,  .107, -.045,   .015,  .058, .837]
];
// A shorter casting pass, looking back into the low light. The near
// diagonal brings the rump and flag into the frame before he stops.
const crossing=[
  [0,      0,    0,       0,      0,   .93],
  [.92,   .27,   .079,   .593,  -.07, 1.73],
  [1.52,  .48,  -.114,   .067,  -.32, 2.64],
  [2.14,  .372, -.321,  -.38,   -.233,3.62],
  [2.86, -.111, -.388,  -.743,  -.038,4.79],
  [3.79, -.738, -.286,  -.472,   .258,5.29],
  [4.53, -.844, -.166,  -.057,   .062,5.63],
  [5.81, -.887, -.114,   .017,   .114,5.84],
  [6.64, -.782,  .074,   .254,   .294,6.72],
  [7.36, -.539,  .188,   .192,  -.062,7.48],
  [8.69, -.469,  .107,   .054,  -.042,7.65],
  [9.94, -.269, -.043,   .162,  -.066,7.89],
  [10.69,-.211, -.084,   .029,  -.015,7.64]
];
// Cast into the wind along the near lip. Two short inspections of a
// scent trail are separated by a pause with the muzzle just off the grass.
const scent=[
  [0,      0,     0,     0,    0,   .88],
  [.69,  -.025, .172,  -.32,  .24, -.75],
  [1.47, -.469, .307,  -.61,  .085,-1.38],
  [2.28, -.841, .298,  -.16, -.057,-1.82],
  [2.94, -.916, .238,  -.055,-.163,-2.31],
  [3.89, -.984,-.019,   .063,-.154,-3.24],
  [4.58, -.932,-.073,   .103, .019,-4.39],
  [5.07, -.809,-.009,   .404, .16, -4.98],
  [5.84, -.647, .093,   .084, .027,-5.45],
  [7.24, -.596, .132,   .008, .015,-5.61],
  [8.05, -.538, .169,   .23, -.036,-5.02],
  [9.12, -.243, .084,   .046,-.039,-4.85],
  [10.61,-.212, .067,   .021,-.017,-5.37]
];
// On a different pass he waits upwind with his back to the handler.
// The shoulder stops moving before the ears and eyes fix on a new bird.
const point=[
  [0,      0,     0,    0,    0,    .91],
  [.64,   .143,-.048,  .491,-.26,  2.12],
  [1.36,  .486,-.468,  .284,-.689, 2.81],
  [2.24,  .512,-.761, -.046,-.039, 3.37],
  [3.62,  .481,-.814, -.016,-.017, 3.618],
  [5.67,  .473,-.831,  .032, .028, 2.81],
  [6.41,  .594,-.711,  .206, .391, .739],
  [7.23,  .668,-.273, -.131, .416,-.414],
  [8.05,  .44,  .093, -.473, .268,-1.05],
  [8.72,  .142, .185, -.296,-.081,-1.32],
  [9.47,  .021, .168, -.012,-.014,-.138],
  [10.35, .034, .154,  .021,-.01,  .706]
];
const routes=[trail,crossing,scent,point];
const control=(a,b,c,d,t)=>mix(a,b,t*t*(3-2*t))+t*(1-t)*((1-t)*c-t*d);
function trailAt(t,out,trail){
  let j=1;
  while(j<trail.length-1&&t>trail[j][0])j++;
  const a=trail[j-1],b=trail[j],span=b[0]-a[0],u=clamp((t-a[0])/span);
  out.x=control(a[1],b[1],a[3]*span,b[3]*span,u);
  out.z=control(a[2],b[2],a[4]*span,b[4]*span,u);
  return mix(a[5],b[5],u*(.73+.27*u*(3-2*u)));
}
const here={},preview={};
const turn=(a,b,u)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*u;

export function quarterField(h,d,dt,join){
  const axis=Math.min(1.95,h.aspect)*fovSpan;
  const available=h.mode==='demo'&&h.t-h.whistleAt>5.24&&h.t-(d.patAt??-10)>2.71;
  const drops=h.weather.rain;
  const storm=drops>.22&&h.weather.overcast>.49&&h.t-(d.shelterAt??-28)>21;
  if(available&&(storm||(!d.trail&&h.t>=d.nextTrail))){
    const path=storm?shelter:routes[d.patrol%routes.length];
    const duration=path.at(-1)[0];
    const span=.263+.737*ramp(.407,1.283,h.aspect);
    const interrupted=d.trail&&!d.trail.abort;
    const fromX=-d.x*axis*d.z,fromZ=d.z+4.315;
    d.trail={start:h.t,span,pull:0,path,duration,fromX,fromZ,
      heading:interrupted?d.bearing:.917,interrupted:!!interrupted};
    if(storm){
      d.shelterAt=h.t;
      d.nextTrail=h.t+duration+9.43;
    }else{
      d.patrol++;
      d.nextTrail=h.t+duration+10.13+3.24*Math.cos(h.t*1.643);
    }
  }
  const w=d.trail;
  if(!w)return;
  const u=h.t-w.start;
  if(!available&&w.abort==null){
    w.abort=h.t;
    w.head=d.noseDown;w.hear=d.scentListen;w.brace=w.pressure||0;
    w.fromX=-d.x*axis*d.z;
    w.fromZ=d.z;
    w.fromYaw=d.bearing;
    w.heading=Math.atan2(-w.fromX,-3.964-w.fromZ);
    w.duration=.571+.624*Math.hypot(w.fromX,w.fromZ+3.964);
    w.turn=.096+.11*Math.abs(turn(w.fromYaw,w.heading,1)-w.fromYaw);
  }
  if(w.abort!=null){
    const time=h.t-w.abort;
    const v=ramp(w.turn,w.duration+w.turn,time);
    // Leave the handler on the inside of a tight turn. Look back
    // toward the hand while the trailing shoulder is still coming round.
    const home=.792-.417*ramp(.813,.429,h.aspect);
    const tangent=t=>turn(turn(w.fromYaw,w.heading,ramp(.01,w.turn+.211,t)),home,ramp(w.duration*.718,w.duration+w.turn,t));
    const weight=ramp(w.duration+w.turn+.239,w.duration+w.turn-.048,time);
    d.z=mix(w.fromZ,mix(-4.327,-3.812,join),v);
    d.x=-w.fromX*(1-v)/(axis*d.z);
    d.commit=weight;
    d.bearing=tangent(time);
    d.steerAhead=tangent(time+.141);
    d.noseDown=w.head*ramp(.231,0,time);
    d.shelter=w.brace*ramp(.42,0,time);
    d.scentListen=w.hear*ramp(.304,0,time);
    if(!weight)d.trail=null;
    return;
  }
  const pace=1-.061*h.weather.wet;
  w.pull+=dt*pace;
  const s=w.pull;
  const path=w.path,cover=path===shelter,late=path===crossing;
  let yaw=trailAt(s,here,path),look=trailAt(s+.22,preview,path);
  if(path===trail){
    // Thread the nearer green stand on the way out. The chest brushes
    // its outer stems, then bends uphill before the hind feet follow.
    const arc=ramp(.544,1.391,h.aspect);
    const bend=t=>arc*(ramp(.069,1.038,t)-ramp(1.193,2.79,t));
    const tangent=t=>arc*(-.46*bell(t,.608,.434)+.334*bell(t,1.749,.559));
    here.z+=.451*bend(s);
    yaw+=tangent(s);look+=tangent(s+.22);
  }
  const track=(w.interrupted?1:ramp(0,.413,s))*ramp(w.duration,w.duration-.768,s);
  if(w.interrupted){
    yaw=turn(w.heading,yaw,ramp(0,.847,s));
    look=turn(w.heading,look,ramp(-.194,.652,s));
  }
  const wind=h.weather.wind;
  const sniffing=path===scent,onPoint=path===point;
  const nose=sniffing?clamp(.88*bell(s,2.03,.877)+.971*bell(s,3.51,.735)+.56*bell(s,5.69,.414)):
    onPoint?.312*bell(s,1.329,.497):cover?0:late?ramp(3.73,4.52,s)*ramp(6.15,5.67,s):
    ramp(.346,1.342,s)*ramp(2.766,2.248,s);
  const twig=bell(s,2.167,.138);
  const alert=onPoint?ramp(1.452,2.617,s)*ramp(6.087,5.318,s):0;
  const listen=sniffing?.461*bell(s,7.437,.515):onPoint?alert:cover?.57*bell(s,9.237,.721):late?ramp(6.34,7.28,s)*ramp(9.27,8.353,s):ramp(4.15,4.849,s)*ramp(6.084,5.637,s);
  const stalking=cover||onPoint||sniffing?0:late?.61*bell(s,2.59,.56):ramp(2.69,3.512,s)*ramp(4.57,4.272,s);
  const merge=ramp(0,w.interrupted?3.08:1.24,s);
  d.z=-4.315+here.z+w.fromZ*(1-merge);
  const inward=(1-w.span)*.108*track*Math.sin(yaw);
  const bend=path===trail?.166*ramp(.799,.438,h.aspect)*ramp(0,1.04,here.x):0;
  d.x=-(here.x*w.span-bend-inward+w.fromX*(1-merge))/(axis*d.z);
  d.bearing=yaw;
  const query=onPoint?-.68*d.lookX+.108*Math.sin(1.76*u):.314*Math.sin(4.66*u);
  d.steerAhead=look+listen*query+.153*nose*Math.sin(7.39*s);
  d.commit=track;
  d.noseDown=.969*nose+.422*stalking;
  d.lookY=mix(d.lookY,-.618+.059*Math.sin(11*u),nose);
  d.lookY=mix(d.lookY,.636+.07*wind,listen);
  d.lookX=mix(d.lookX,-.18+twig*.234,track*(1-alert));
  d.rise=mix(d.rise,.913-.53*nose-.326*stalking+.082*listen,track);
  d.curious=mix(d.curious,.79*listen-.53*twig,track);
  d.alert=mix(d.alert,.587+.382*listen,track);
  d.scentListen=listen;
  d.resting=cover?0:w.span*ramp(w.duration-1.11,w.duration-.244,s);
  if(sniffing){
    d.joy*=1-.63*nose;
    d.curious-=.37*nose*Math.cos(5.5*s);
  }
  if(onPoint){
    d.tracking=mix(d.tracking,1,alert);
    d.joy*=1-.61*alert;
    d.alert+=.19*alert;
  }
  if(cover){
    const crouch=track*clamp(ramp(.027,.54,s)*ramp(5.24,4.13,s)+.64*bell(s,8.21,.74));
    d.shelter=w.pressure=crouch;
    d.rise-=crouch*(.35+.114*drops);
    d.lookY=mix(d.lookY,-.318+.12*Math.sin(s*4.19),crouch);
    d.steerAhead-=.477*bell(s,2.91,.496)+.388*bell(s,5.868,.66);
    d.curious-=.36*crouch;
    d.alert+=.24*bell(s,3.29,.29);
    d.tracking=0;
    if(s>6.27&&!w.shaken){
      w.shaken=true;
      if(h.weather.wet>.489&&h.t-h.shookLast>4.38){
        h.shookLast=h.t;
        h.shakeAt=h.t+.211;
      }
    }
  }
  if(s>=w.duration)d.trail=null;
}
