import {clamp,mix,ramp,bell,PI,TAU,pitch,fovSpan} from './math.js';

import {fly} from './flyway.js';

// The next drake dives through the gap past the olive, climbs through
// the turn and glides past the hide. Use the tangent of the actual path
// through space, measured on either side of the shutter, for the body.
const incoming=Array.from({length:4},()=>new Float64Array(6));
const cs=Math.cos(pitch),sn=Math.sin(pitch);
function approach(p,u,a,width){
  const q=Math.max(0,u);
  const x=.692+.16*u+.072*(Math.tanh((u+4.19)*2.33)-1)+.034*Math.max(0,q-1.57)**2;
  const y=.267-.078*Math.tanh(u*3.11)+.114*bell(u,-4.71,.531)-
    .064*bell(u,-2.83,.722)+.137*bell(u,1.12,.654)+.097*ramp(1.2,2.06,q);
  const z=4.61*width-.479*Math.tanh(u*1.27)+1.343*ramp(-1.42,-5.19,u)+1.463*ramp(.124,2.47,q);
  const slope=fovSpan*(.5-y),s=z/(cs-slope*sn);
  p[0]=x;p[1]=y;p[2]=z;p[3]=(x-.5)*fovSpan*a*s;
  p[4]=1.12+(sn+slope*cs)*s;p[5]=-z;
}
function lead(b,aspect,width){
  const [l,p,r,f]=incoming,u=b.age;
  approach(l,u-.127,aspect,width);approach(p,u,aspect,width);
  approach(r,u+.127,aspect,width);approach(f,u+.427,aspect,width);
  const dx=r[3]-l[3],dz=r[5]-l[5],span=Math.hypot(dx,dz);
  const dir=Math.atan2(-dz,dx),yaw=Math.atan2(r[5]-f[5],f[3]-r[3]);
  const anticipation=clamp(yaw-dir,-.41,.41);
  const bank=bell(u,.89,.526);
  const glide=ramp(-3.68,-2.81,u)*(1-ramp(.312,.654,u));
  // Passing the high point, roll into the descending line. The drake
  // catches the air with a short stroke before making the deeper ones
  // that take him out over the field. Preserve an open-wing entry.
  const catchAir=bell(u,.304,.111);
  b.glide=clamp(.922*glide*(1-.77*bell(u,-1.231,.361)-.83*catchAir)+.239*bank);
  const drive=1.-b.glide;
  b.x=p[0];b.y=p[1]+drive*.0068*Math.sin(b.phase-1.08);b.z=p[2];
  b.yaw=dir+.29*anticipation;
  b.pitch=.119+.676*Math.atan2(r[4]-l[4],span)+.031*drive*Math.sin(b.phase-.43);
  b.roll=clamp(-1.13*anticipation-.193*bell(u,-.152,.616)
    -.207*bell(u,-4.31,.479)+.171*Math.sin(u*2.31)-.059*bank,-.89,.89);
  b.turnLead=.46*anticipation;
  b.press=clamp(Math.abs(b.roll)*.53+.069);
  b.rudder=-.51*anticipation;
  b.launch=0;b.dive=bank;
}

// A climbing pair take different lines through a shared column of air.
// Body attitude anticipates a change of direction. The hand feathers and
// the feet follow it in the rig instead of following the path rigidly.
export function flightLine(b,aspect,wind,t){
  const wide=clamp((aspect-.8)/1.04);
  const adjust=clamp(Math.sqrt(.8/aspect),.715,1.19);
  if(b.intro){
    lead(b,aspect,adjust);
  }else{
    fly(b,aspect,wind,t);
  }
  // A bird skirting the crown banks away from the twigs. Roll before
  // crossing the dense leaves, with a little green reflected skylight.
  const treeWidth=mix(.277,.148,wide);
  const branch=ramp(treeWidth+.116,treeWidth-.051,b.x)*ramp(-.117,.018,b.x);
  const thicket=ramp(.694,.811,b.x)*ramp(.333,.568,b.y)*ramp(1.073,.948,b.x);
  b.crossing=Math.max(branch,thicket);
  if(!b.intro){
    const lean=bell(b.x,treeWidth-.017,.132)*ramp(.692,.352,b.y);
    b.roll+=b.launchDir*.135*lean;
    b.pitch+=.078*lean;
    b.yaw-=b.launchDir*.039*lean;
  }
  const flee=t-(b.startleAt??-100);
  b.alarm=b.intro?ramp(.041,.249,flee)*(1-ramp(.293,.812,flee)):b.attitude.surprise;
  if(b.alarm>0){
    const deflect=b.startleDir||1;
    const v=b.alarm;
    if(b.intro){b.x+=deflect*.024*v;b.y-=Math.min(.078,b.y*.31)*v}
    const kick=b.intro?deflect*v:b.attitude.response;
    b.roll+=.273*kick;
    b.yaw-=.051*kick;
    b.pitch+=v*.134*ramp(.9,.33,b.pitch);
    b.glide*=1-v;
  }
  const call=t-(b.callAt??-100);
  b.open=bell(call,.067,.051)+.527*bell(call,.214,.042);
  b.pan=clamp(1.68*(b.x-.5),-1,1);
}

export function fallAttitude(b,elapsed){
  const p=b.path;
  const t=elapsed;
  const follow=ramp(.041,.522,t);
  b.fall=follow;
  const twist=1-Math.exp(-3.51*t);
  const kick=bell(t,.128,.078);
  b.phase=p.phase+(.119-.119*Math.exp(-t/.119))*25+.83*ramp(.16,.41,t);
  b.roll=p.roll+b.dir*(b.spin*.54*twist+.322*kick+.875*t);
  b.pitch=p.pitch+.12*kick-(.517+p.pitch*.43)*twist-.528*t;
  b.yaw=p.yaw+b.dir*(.368*twist+.711*t*t);
  const settle=ramp(0,.129,t);
  b.open=p.open*(1-settle);b.launch=p.launch*(1-settle);
  b.alarm=p.alarm*(1-settle);b.dive=mix(p.dive,1,settle);
  b.glide=p.glide*(1-ramp(.016,.112,t));
}
