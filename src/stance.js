import {ramp,clamp,damp} from './math.js';

// Second-order critically damped motion, integrated analytically. The
// observer can lean out from cover without rotating the whole world at
// the same rate. Aiming and walking never change the coordinates of a hit.
export function observer(hunt,optics,hand){
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  const pose={x:0,y:0,z:0,dx:0,dy:0,dz:0,lean:0,side:0,weight:0,comp:0,stick:0,update};
  function settle(key,rate,goal,dt){
    const vel='d'+key;
    const error=pose[key]-goal,loss=Math.exp(-rate*dt);
    const a=(pose[vel]+rate*error)*dt;
    pose[key]=goal+loss*(error+a);
    pose[vel]=(pose[vel]-rate*a)*loss;
  }
  function update(t,dt){
    if(dt<=0)return pose;
    const {aspect:a,mode,weather:w,birds}=hunt;
    const attending=optics.follow&&!quiet.matches;
    const track=mode==='demo',o=optics;
    const contact=ramp(.06,.82,hand.pet);
    const wide=ramp(.59,1.58,a);
    const level=1-ramp(1.3,3.2,o.k);
    const manual=clamp(o.lean||0,-1,1);
    const turn=Math.abs(manual);
    const seek=attending&&!o.zoom?1:0;
    const age=t-hand.at;
    // The eye settles above the sight. Don't chase the pointer across a
    // bird, and avoid a jolt when a pointer crosses the canvas boundary.
    const look=(1.-ramp(.38,2.15,age))*(1-contact);
    const pan=clamp((hand.x-.5)*2.35,-1,1)*look;
    const up=clamp((.46-hand.y)*2.31,-1,1)*look;
    const follow=ramp(.04,.92,o.track),recall=ramp(.017,.783,o.cine);
    const inShot=1.-(1.-recall)*(1.-follow);
    pose.weight=damp(pose.weight,seek,5.6,dt);
    pose.lean=damp(pose.lean,turn,14,dt);
    pose.stick=damp(pose.stick,manual,13.6,dt);
    // A brief raised view over the moving grass, then a crouch to
    // greet the returning animal. Motion is stronger between shots.
    const hold=track?1:.29,subject=birds[0];
    const see=subject.state==='fly'?clamp((subject.x-.5)*2,-1,1):0;
    const sway=(.086*Math.sin(.814*t-.82)+.04*Math.sin(.411*t-.23)+
      .018*Math.sin(1.67*t+.87))*ramp(.23,1.98,t);
    const brace=.043*w.gust-.034*w.squall;
    const shift=(hold*sway+(track?.091:.056)*pan+brace)*(1-inShot*.87);
    const shoulder=recall*(-.054*Math.sin(t*.91)-.073*clamp(hunt.dog.x*3,-1,1))+
      follow*.061*see;
    const bob=.035*Math.sin(.912*t+.31)+.022*Math.sin(.514*t-.19);
    const rise=hold*bob*ramp(.27,1.32,t)+up*.029+brace*.42;
    const enter=(track?.069:.022)*Math.sin(.603*t+.614)*ramp(.27,1.45,t);
    const scale=.66+.34*wide;
    const passive=(1.-pose.lean)*pose.weight;
    const x=((shift+shoulder)*passive+pose.stick*(.246-.073*inShot))*scale;
    const y=((rise*(1-inShot)-.089*recall+.029*follow-.024*contact)*passive+
      pose.lean*.051)*(.87+.13*wide);
    const z=(enter*(1-inShot)-.068*contact)*passive-.079*pose.lean;
    const rate=pose.lean>0.012?10.1:inShot>.07?8.:6.25;
    settle('x',rate,x,dt);
    settle('y',rate+.36,y,dt);
    settle('z',rate-.54,z,dt);
    // Converge near the subject instead of at infinity, so the camera
    // reveals the edges of nearby leaves against the receding treeline.
    const plane=1/(5.34+(track?3.4:1.07)*level);
    pose.comp=damp(pose.comp,plane,10,dt);
    return pose;
  }
  return pose;
}
