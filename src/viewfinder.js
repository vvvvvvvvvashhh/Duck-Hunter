import {clamp,damp,ramp,mix} from './math.js';
import {laneScale} from './retriever.js';

// A view is described by the rectangle of the unzoomed film that it sees.
// Animating that rectangle lets a manual look take over any camera move
// without teleporting the image under the cursor.
export function createViewfinder(hunt){
  const o={x:.5,y:.5,focus:5.4,k:1,zoom:false,cx:.5,cy:.5,cine:0,
    follow:true,lean:0,subject:.5,track:0,pan:0,dolly:0,roll:0,leadX:.5,leadY:.32,nature:0};
  let manual=0,gain=1.52,goal=1.52;
  function focus(value,x=.5,y=.5){
    o.zoom=value;
    if(!value)return;
    gain=goal=1.52;
    o.probe=null;
    const u=1/o.k;
    o.cx=clamp((1-u)*o.x+u*x);
    o.cy=clamp((1-u)*o.y+u*y);
  }
  // Preserve the selected point under the wheel as the lens extends.
  function magnify(x,y,delta){
    if(!o.zoom)return false;
    const u=1-1/o.k;
    const target=clamp((1+goal)*Math.exp(-clamp(delta,-420,420)*.00157),1.31,6.15);
    const newU=1-1/target;
    const px=u*o.x+x*(1-u),py=u*o.y+y*(1-u);
    o.cx=clamp((px-x/target)/newU);
    o.cy=clamp((py-y/target)/newU);
    o.probe={x:px,y:py};
    goal=target-1;
    return true;
  }
  function update(dt,hand){
    const {dog:d,aspect:a,t}=hunt;
    const player=hunt.mode==='play',demo=hunt.mode==='demo';
    const b=hunt.birds[0];
    const photo=o.follow&&demo&&!o.zoom;
    const inv=laneScale(a)/a;
    const wide=ramp(.88,1.71,a),portrait=ramp(.83,.46,a);
    const choice=photo&&b.state==='fly'&&!b.intro&&t-hunt.whistleAt>2.432;
    const p=choice?b.age/b.duration:0;
    // Acknowledging a stroke must not crop the first duck into the
    // toolbar. Give back focal length as it climbs towards the top.
    const greet=b.state==='fly'?mix(.012,.164,ramp(.165,.407,b.y)):.164;
    const reward=demo&&hand&&hand.pet>.025?greet*ramp(.0,.529,hand.pet)*ramp(1.15,.491,t-hand.touch):0;
    const cinematic=o.follow&&!o.zoom?Math.max(d.cine,reward):0;
    o.cine=damp(o.cine,cinematic,18.57,dt);
    if(o.cine<.0007)o.cine=0;
    const dog=o.cine;
    const framing=1.48+.52*portrait+.156*(1-dog);
    const sx=.50+clamp((reward>d.cine?d.x:d.focusX)*inv,-.308,.308)*framing+(d.shoulder||0);
    o.subject=damp(o.subject,sx,11.02,dt);
    if(dog<.007)o.subject=sx;
    const reach=dog*(.476+.302*ramp(.45,.86,a)+.432*wide)*(1-.67*o.track);
    const anchorY=demo?.935:1.041+.047*portrait-.056*ramp(.68,1.23,reach);

    // Give the bird time to enter before moving, and let go early
    // enough that the landscape is settled again as it leaves.
    const flight=choice?ramp(.154,.425,p)*ramp(.878,.625,p):0;
    const intent=flight*(b.low?.862:1)*(1-ramp(0,.441,dog));
    const tilt=clamp((b.x-.5)*a,-.57,.57);
    o.track=damp(o.track,intent,8.58,dt);
    if(o.track<.0004)o.track=0;
    if(choice){
      const rate=flight<.1?36:9.41;
      o.leadX=damp(o.leadX,b.x+b.dir*(.082+.053*wide),rate,dt);
      o.leadY=damp(o.leadY,b.y-.004,rate,dt);
    }
    // Favour the direction of flight. No automatic focal-length change
    // while either target can still be fired on during actual play.
    const playBias=player&&o.follow&&!o.zoom&&b.state==='fly'&&hunt.birds[1].state!=='fly'?tilt:0;
    o.pan=damp(o.pan,playBias,3.26,dt);
    const runway=o.track*(.396+.211*wide+.077*(1-portrait));
    // The upper wing describes a wider arc than the head. Leave room
    // for the entire stroke instead of panning with each moving tip.
    const tx=clamp(o.leadX*1.68-.34,-.014,1.014),ty=clamp(o.leadY*1.55-.345,.001,.574);
    const power=reach+runway;
    manual=damp(manual,o.zoom?1:0,19,dt);
    if(manual<.0004)manual=0;
    if(manual>.9996)manual=1;
    gain=damp(gain,goal,18.39,dt);
    const scale=(1-manual)*power+manual*gain;
    const offsetX=mix((o.subject-.5)*reach+(tx-.5)*runway,(o.cx-.5)*gain,manual);
    const offsetY=mix((anchorY-.5)*reach+(ty-.5)*runway,(o.cy-.5)*gain,manual);
    o.k=1+scale;
    if(scale>0){
      o.x=.5+offsetX/scale;
      o.y=.5+offsetY/scale;
    }else{o.x=o.y=.5}
    o.roll=(o.pan*.0062+o.track*.0087*b.dir+dog*.0055*Math.sin(4.61*t))*(1-manual);
    o.dolly=(.107*o.track+.151*dog+.019*Math.sin(.863*t))*Number(o.follow);
    o.nature=Math.max(.74*o.track,.86*dog);
  }
  return {optics:o,focus,magnify,update};
}
