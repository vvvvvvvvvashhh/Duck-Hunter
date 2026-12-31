import * as T from 'three';
import {clamp,random,ramp,TAU} from './math.js';
import {createSilk} from './wildflowerSilk.js';

const {sin,cos,exp,abs}=Math;
const up=new T.Vector3(0,1,0);
const vec=()=>new T.Vector3(),quat=()=>new T.Quaternion();

// The very same circular arc as the stem shader, evaluated at the few
// sockets that need world positions. At release we inherit its pose and
// velocity, then integrate the free body independently of the flower.
function socketsAtTips(plants,roots,motion,attachments){
  const parents=new Map(),swing=vec(),tmp=quat();
  for(const a of attachments){
    const s=plants[a.id];
    if(!parents.has(a.id))parents.set(a.id,{p:vec(),q:quat(),s});
    a.socket=parents.get(a.id);
    a.offset=a.base.clone();a.offset.y-=s.h;
    a.frame=quat().setFromUnitVectors(up,a.axis);
    a.p=vec();a.v=vec();a.q=quat();
  }
  return ()=>{
    for(const [id,f] of parents){
      const i=id*4;
      const ax=motion[i],az=motion[i+1],twist=motion[i+2];
      const mag=Math.sqrt(ax*ax+az*az),h=f.s.h;
      if(mag<.00001){f.p.set(0,h,0);f.q.identity()}
      else{
        const foot=.33*ramp(.47,1.76,mag*mag)*mag,arc=mag-foot;
        swing.set(az/mag,0,-ax/mag);
        const advance=h*(1-cos(arc))/arc/mag;
        f.p.set(advance*ax,h*sin(arc)/arc,advance*az);
        f.p.applyQuaternion(tmp.setFromAxisAngle(swing,foot));
        f.q.setFromAxisAngle(swing,mag);
      }
      f.q.multiply(tmp.setFromAxisAngle(up,-twist));
      f.p.x+=roots[i];f.p.z+=roots[i+1];
    }
  };
}

function socketPosition(a,p){
  p.copy(a.offset).applyQuaternion(a.socket.q).add(a.socket.p);
}
function attach(a){
  socketPosition(a,a.p);
  a.q.copy(a.socket.q);
}
function touchStrength(hits,head,pluck=false){
  let force=0;
  for(const hit of hits){
    if(hit.age>.09||hit.z>-.1)continue;
    // A pointer stroke is placed on the grass, just behind the flower.
    const dx=head.x-hit.x*head.z/hit.z,dz=(pluck?.269:.315)*(head.z-hit.z);
    const r=pluck?.157+hit.power*.184:.29+hit.power*.561;
    force=Math.max(force,hit.power*ramp(r,.105,Math.sqrt(dx*dx+dz*dz)));
  }
  return force;
}
function advance(p,dt,x,y,z,rate){
  const a=1-exp(-rate*dt);
  const v=p.v;
  v.x+=a*(x-v.x);v.y+=a*(y-v.y);v.z+=a*(z-v.z);
  p.p.addScaledVector(v,dt);
}

export function createFlowerFlights(scene,plants,{seeds,petals,tufts},uniforms){
  const poses=socketsAtTips(plants,uniforms.roots.value,uniforms.motion.value,[...seeds,...petals]);
  const crown=vec(),poppy=vec(),headOffset=vec().copy(uniforms.clockCentre.value);
  const clock=seeds[0].socket;
  headOffset.y-=clock.s.h;
  const {centres,turns,canopies}=createSilk(scene,seeds.length,tufts,uniforms);
  const anchor=seeds.length*4;
  centres[anchor+3]=1/uniforms.clockCentre.value.w;
  canopies[anchor+2]=1;canopies[anchor+3]=.69;
  const origins=new Float32Array(petals.length*4);
  const petalsAt=new Float32Array(origins.length),spins=new Float32Array(origins.length),folds=new Float32Array(origins.length);
  const recovery=new Float32Array(petals.length);
  uniforms.recovery={value:recovery};
  uniforms.origins={value:origins};uniforms.petalsAt={value:petalsAt};
  uniforms.spins={value:spins};uniforms.folds={value:folds};
  for(let i=0;i<petals.length;i++){
    const a=petals[i];
    a.base.toArray(origins,4*i);origins[4*i+3]=a.size;
    a.axis.toArray(folds,4*i);
    petalsAt[4*i+3]=-1;
  }
  const axis=vec(),pivot=vec(),target=quat(),spin=quat(),rotation=new T.Euler();
  let last=-1,nextBurst=0,nextFall=0,burstTime=-8,fallTime=-8,nextSeed=0,nextPetal=0,puff=-8,pounce=-8;
  let r=random(98991);
  function reset(t){
    r=random(98991);
    nextBurst=t+.86;nextFall=t+4.47;
    burstTime=fallTime=puff=pounce=t-8;
    nextSeed=nextPetal=0;
    for(const a of seeds){
      a.at=Infinity;a.restore=-8;a.loose=false;a.attachedPhase=r()*TAU;
    }
    for(const a of petals){
      a.at=Infinity;a.loose=false;a.phase=r()*TAU;
    }
  }
  function burst(t,count,force){
    let j=0,at=t+.021;
    for(let i=0;i<seeds.length&&j<count;i++){
      const a=seeds[nextSeed];
      nextSeed=(nextSeed+1)%seeds.length;
      if(a.at!==Infinity||t<a.restore+1.28)continue;
      a.at=at;
      at+=.072+.037*r();
      a.loft=.102*r()+.059*force+(j===0?.104:0);
      a.fan=(r()-.5)*.169;
      a.travel=.19*r()+(j===0?.149:0);
      a.phase=r()*TAU;
      j++;
    }
    if(j){
      burstTime=t;nextBurst=t+4.78+2.57*r();
    }
  }
  function update(t,dt,wind,aspect,dx,dz,rise,carry,run,hits,front=0){
    const advanced=t!==last;
    if(last<0||t<last||t-last>.43)reset(t);
    last=t;
    poses();
    crown.copy(headOffset).applyQuaternion(clock.q).add(clock.p);
    socketPosition(petals[0],poppy);
    crown.toArray(centres,anchor);
    clock.q.toArray(turns,anchor);
    const {z:wet,w:rain}=uniforms.climate.value;
    const {y:sunbreak,w:squall}=uniforms.skyLight.value;
    const narrow=ramp(1.37,.48,aspect);
    const damp=clamp(.77*rain+.45*wet-.17*sunbreak);
    const angle=dx/dz,head=.676-(1-rise)*.57;
    // At the catch, the forepaws plant and the stride briefly pauses.
    // Preserve the dog's wake through that instant and the first bound.
    if(run>.1)pounce=t;
    const pursuit=(carry>.06||t-pounce<.34)&&angle>-.047;
    const brush=touchStrength(hits,crown);
    const gust=wind+.21*squall+.31*sunbreak;
    // A close, light touch can reach the clock just after brushing a
    // neighbouring poppy. A broader wake from the dog needs more spacing.
    let nearTouch=false,direct=false;
    for(const hit of hits){
      if(hit.age<.094&&hit.z>-4.17&&hit.power<.81)nearTouch=true;
      if(hit.crown&&!hit.taken){
        direct=hit.taken=true;
        puff=t;
        if(petals[nextPetal].at!==Infinity)nextPetal=(nextPetal+1)%petals.length;
      }
    }
    const touched=brush>.135&&(nearTouch?t-burstTime>1.28:t-burstTime>2.77&&t-fallTime>1.18);
    // Let the moving front reach this patch before opening a new wave.
    const natural=front<.035&&t>nextBurst&&t-fallTime>1.51&&(gust>.619||t>nextBurst+1.29);
    if(direct||(advanced&&(touched||natural)&&(rain<.585||brush>.636)&&crown.y>.306)){
      const count=direct?Math.round(7-3.5*damp):Math.round((3.24+1.69*r()+1.62*brush)*(1-.65*damp));
      let live=0,drifting=0,available=0;
      for(const s of seeds)if(s.at!==Infinity){
        live++;
        if(t-s.at>1.18)drifting++;
      }else if(t>=s.restore+1.28)available++;
      // A second gust can free more achenes while the leading group
      // is already high overhead, without crowding the point of release.
      const cap=direct?Math.min(10,8+drifting):5;
      const batch=direct?Math.max(2,Math.floor(available*.58)):count;
      if(live<cap)burst(t,Math.min(cap-live,batch,Math.max(1,count)),brush);
    }
    for(let i=0;i<seeds.length;i++){
      const s=seeds[i],k=i*4,u=t-s.at;
      if(!s.loose){
        attach(s);s.q.multiply(s.frame);
        if(u>=0){
          const stem=s.socket.s;
          s.loose=true;
          // The hook pulls out along the beak. Seeds on opposite sides of
          // the globe have different initial headings before drag wins.
          axis.copy(up).applyQuaternion(s.q);
          s.v.set(.148+.18*wind+clamp(.19*stem.vx,-.38,.56)+.271*axis.x,
            .516+.226*r()+.151*axis.y-.21*damp,
            .591+s.travel+.087*wind+clamp(.19*stem.vz,-.18,.39)+.153*axis.z);
        }
      }
      let open=.727,flutter=.026*sin(s.attachedPhase+t*7.1);
      let fade=ramp(0,1.28,t-s.restore),light=.84;
      if(s.loose){
        const phi=u*(3.37+s.travel)+s.phase;
        const lift=(1-ramp(.448+s.loft,1.31+s.loft,u))*(.928+s.loft+.097*wind);
        const fan=(.146+.352*wind+s.fan+.091*sin(phi))*(1-.505*narrow);
        const vx=fan+.065*cos(phi*1.23);
        const vy=lift-.246-.22*damp+.094*cos(phi)+s.loft*.252;
        const vz=.375+.348*wind+s.travel+.126*narrow+.097*sin(phi*.653);
        advance(s,Math.min(dt,u),vx,vy,vz,6.87);
        // Aerodynamic drag opens the disc. The heavier achene swings
        // below its hub on a stem, then settles towards the airflow.
        const nod=exp(-1.72*u)*sin(u*8.5+s.phase);
        axis.set(.19*wind+.273*sin(phi)+.43*nod,1,
          .16+.387*cos(phi*1.46)-.41*nod+.171*sin(phi*.618)).normalize();
        target.setFromUnitVectors(up,axis).multiply(spin.setFromAxisAngle(up,s.phase+.83*u));
        s.q.slerp(target,1-exp(-dt*(5.45+4*ramp(.03,.27,u))));
        open+=.584*ramp(.026,.234,u)+.054*sin(phi*2.7);
        flutter+=.192*sin(phi+.18)+.143*nod;
        fade*=ramp(4.21,3.32,u);
        light=1.15+.193*sin(phi*.67);
        // Keep the very closest, out-of-focus highlights off the eyes.
        if(s.p.z<-.25){
          const scale=(dz+.14)/s.p.z;
          const x=(s.p.x-angle*s.p.z)*scale,y=1.12+(s.p.y-1.12)*scale-head;
          const tuft=s.size*scale;
          const eyes=(x/(.202+.48*tuft))**2+((y-.02+.43*tuft)/(.17+.52*tuft))**2;
          const bird=(x/(.344+.57*tuft))**2+((y+.143+.43*tuft)/(.143+.56*tuft))**2;
          const room=Math.max(ramp(1.69,.68,eyes),carry*ramp(1.84,.8,bird));
          fade*=1-.97*ramp(.11,.53,rise)*room;
        }
        if(u>=4.21||s.p.z>-.264||s.p.y<.06){
          s.loose=false;s.at=Infinity;s.restore=t+.49+1.19*r();fade=0;
        }
      }
      s.p.toArray(centres,k);centres[k+3]=s.size;
      s.q.toArray(turns,k);
      canopies[k]=open*(1-.49*damp);
      canopies[k+1]=flutter;
      canopies[k+2]=fade;
      canopies[k+3]=light;
    }
    for(let i=0;i<petals.length;i++){
      const p=petals[i],k=i*4;
      const unfurl=.139,openAt=6.36;
      if(t-p.at>=unfurl+openAt)p.at=Infinity;
      if(!p.loose)attach(p);
      const touch=touchStrength(hits,p.p,true);
      const pluck=touch>.318&&t-fallTime>3.41;
      const breeze=front<.035&&t>nextFall&&i===nextPetal&&(gust>.43||t>nextFall+1.61);
      const driven=t-puff>.157&&t-puff<1.07&&i===nextPetal&&t-fallTime>.943;
      const room=!pursuit&&(abs(p.p.x-angle*p.p.z)>.253+.121*carry||rise<.47);
      if((advanced||direct)&&p.at===Infinity&&(pluck||breeze||driven)&&room&&p.p.y>.419){
        p.at=fallTime=t;
        puff=t-8;
        nextFall=t+7.8+5.64*r();
        nextPetal=(i+1)%petals.length;
        p.phase=TAU*r();
      }
      const age=t-p.at;
      if(age<0){petalsAt[k+3]=-1;recovery[i]=0;continue}
      const u=age-unfurl;
      let fold=.603*ramp(0,unfurl,age),size=1;
      // First rotate at the base. After separation the centre of mass
      // follows the ballistic path while both edges swing freely around it.
      if(u>=0&&!p.loose&&u<2.31){
        const stem=p.socket.s;
        p.p.add(axis.copy(p.arm).applyQuaternion(p.q));
        p.loose=true;
        p.v.set(.212+wind*.201+clamp(stem.vx*.15,-.15,.23),.309+.13*wind-.167*wet,.27+.116*r());
      }
      if(p.loose){
        const step=Math.min(u,dt),phi=6.72*u+p.phase;
        const side=(p.p.x-angle*p.p.z);
        const near=ramp(.5,.194,abs(side))*ramp(.22,.81,rise);
        const gust=(.184+.367*wind+.102*sin(phi))*(1-.676*narrow);
        const wake=run*ramp(1.171,.131,abs(side));
        const updraft=.519*ramp(.585,.01,u)-.379-.277*wet-.347*near-.783*wake;
        advance(p,step,gust*(1-.91*near),updraft+.123*sin(phi+.61),.331+.19*wind+.081*cos(phi),5.47);
        rotation.set((1.21+3.56*sin(phi))*step,(-2.1+2.23*cos(phi*.63))*step,
          (-2.63-.77*wind+.819*sin(phi*.81))*step);
        p.q.premultiply(spin.setFromEuler(rotation)).normalize();
        fold=.31+.293*cos(u*9.1)+.204*sin(phi)*ramp(0,.17,u);
        if(p.p.y<.045||u>2.31){
          p.loose=false;
          p.at=t-2.47;
          size=0;
        }
      }else if(u>=2.31){
        // The next folded petal opens slowly from underneath its neighbour.
        size=ramp(2.61,openAt,u);
        fold=-.91*(1-size);
      }
      // Negative during the separation, then positive while neighbouring
      // petals relax into the opening and a folded petal takes its place.
      recovery[i]=u<0?-ramp(unfurl,0,age):ramp(.147,.83,u)*(1-ramp(4.14,openAt,u));
      pivot.copy(p.p);
      if(p.loose)pivot.sub(axis.copy(p.arm).applyQuaternion(p.q));
      pivot.toArray(petalsAt,k);petalsAt[k+3]=size;
      p.q.toArray(spins,k);
      folds[k+3]=fold;
    }
  }
  return {update,crown,poppy};
}
