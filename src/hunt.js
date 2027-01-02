import {clamp, mix, ramp, TAU, random} from './math.js';
import {flightLine,fallAttitude} from './aerobatics.js';
import {newRetriever,animateRetriever,retrieve} from './retriever.js';
import {species,newFlightDeck,planLine} from './flyway.js';
import {trajectory} from './fall.js';
import {createClimate} from './climate.js';
import {recall,dogBeats} from './recall.js';
import {lastBirdGone} from './field-reply.js';

const FLIGHTS=[1,1,1,2,2,2,3];
const TRIOS=[3,3,3,3];
const DUETS=[2,2,2,2,2,2];
export const BIRDS_PER_ROUND=FLIGHTS.reduce((n,v)=>n+v,0);
export const SHOTS=3;

function bird(slot){
  return {
    slot, index:-1, state:'out', age:0, duration:0, delay:0, pattern:0,
    dir:1, x:.5,y:.28,z:5, phase:0, glide:0,fall:0,
    roll:0, yaw:0, pitch:0, intro:false, pan:0, hitAt:0
  };
}

export class Hunt {
  constructor({emit=()=>{},best=0,seed=917,pairs=false,trios=false}={}){
    this.flights=trios?TRIOS:pairs?DUETS:FLIGHTS;
    this.emit=emit;
    this.rumbleAt=this.gustAt=-8;
    this.climate=createClimate((name,payload)=>{
      if(name==='thunder'){
        this.rumbleAt=this.t;
        for(const b of this.birds)if(b.state==='fly'){
          b.startleAt=this.t+.044;
          b.startleDir=payload.pan>0?-1:1;
        }
      }
      this.emit(name,payload);
    });
    this.weather=this.climate.state;
    this.whistleAt=this.shakeAt=this.shookLast=-16;
    this.r=random(seed);
    this.paths=random(seed^0x3a3bd71);
    // Presentation must never consume the next flight or evasion seed.
    this.grips=random(seed^0x654bc13);
    this.nextGrip=Math.floor(4*this.grips());
    this.evade=random(seed^0x14b3884);
    this.observation=random(3719);
    this.birds=[bird(0),bird(1),bird(2)];
    this.dog=newRetriever();
    this.results=new Int8Array(BIRDS_PER_ROUND);
    this.t=0;
    this.time=0;
    this.aspect=.8;
    this.wind=.55;
    this.best=best;
    this.paused=false;
    this.round=1;
    this.clear();
    this.mode='demo';
    this.intro(true);
  }
  clear(){
    this.results.fill(0);
    this.retrievals=[];this.lastOffer=-100;
    this.bag=[];this.bankX=0;this.bedCrown=0;
    this.whistleAt=this.shakeAt=-16;
    const d=this.dog;
    // Leave the paws exactly where they were on the frame that was
    // clicked, including a stationary dog just after a patrol.
    const handoff=this.mode==='demo'?{x:d.x,z:d.z,bearing:d.bearing,steerAhead:d.steerAhead,
      commit:d.commit,trail:d.trail,noseDown:d.noseDown,resting:d.resting,turn:d.turn}:null;
    Object.assign(d,newRetriever(),{rise:this.mode==='demo'?d.rise:1},handoff);
    for(const b of this.birds)b.state='out';
    this.time=this.wave=0;
    this.ammo=SHOTS;
    this.hitCount=this.shots=this.score=this.streak=this.longest=0;
    this.reload=0;
    this.refillAt=Infinity;
    this.cooldown=0;
    this.interval=-1;
    this.dogAim=0;
    this.dogWatch=0;
    this.lastShot=-5;
    this.lastHit=-5;
    this.lastEnd=-5;
    this.waveHit=false;
    this.waiting=false;
    this.lastPoints=0;this.nextSniff=3.35;
    this.finishedAt=0;
    this.emptyAt=-1;
    this.emptyCounts=[0,0,0,0];this.emptyPose=null;this.lastExit=1;
    this.paused=false;
  }
  intro(first){
    const b=this.birds[0];
    Object.assign(b,{state:'fly',index:0,intro:true,low:false,hen:false,turnLead:0,rudder:0,press:0,kind:0,size:1,tempo:1,takeover:false,solo:true,dx:0,call:false,startleAt:-100,callAt:-100,seed:0,age:first?0:-5.28,duration:3.65,dir:1,phase:1.52,fall:0});
    this.pose(b);
    this.introCycle=0;
  }
  // A click during the opening shot is a real shot at the exact bird on screen.
  start(carry=false,advance=false){
    const prev=this.birds[0],hot=this.flights===FLIGHTS&&carry&&this.mode==='demo'&&prev.state==='fly'&&prev.x>-.065&&prev.x<1.065&&prev.y<.631;
    this.round=advance?this.round+1:1;
    this.clear();
    this.deck=newFlightDeck(this.paths,this.round);
    this.mode='play';
    this.emit('start',{round:this.round});
    if(hot){
      prev.index=0;
      prev.state='fly';
      prev.solo=true;
      prev.takeover=true;
      this.results[0]=1;
    }else this.flush();
    return hot;
  }
  pause(flag){
    this.paused=flag;
    this.emit('pause',flag);
  }
  setAspect(aspect){
    this.aspect=aspect;
    for(const b of this.birds) if(b.state==='fly') this.pose(b);
  }
  flush(demo=false){
    this.emptyAt=-1;this.emptyPose=null;
    this.interval=-1;
    this.waveHit=false;
    // Only the first walk through the meadow is choreographed. The
    // player's flight sequence retains a separate seed on each launch.
    const rand=demo?this.observation:this.paths;
    const sequence=demo?this.introCycle:this.wave;
    const n=demo?1:this.flights[sequence];
    const offset=demo?0:this.flights.slice(0,sequence).reduce((sum,x)=>sum+x,0);
    const direction=rand()<.5?1:-1;
    const pair=n===2&&rand()<.27;
    this.dogAim=(rand()-.5)*.40;
    this.dogWatch=0;
    const highSide=n===3&&rand()<.5;
    for(let i=0;i<this.birds.length;i++){
      const b=this.birds[i];
      if(i>=n){b.state='out';continue}
      const j=offset+i;
      const dir=i===1&&!pair?-direction:direction;
      const pattern=demo?(sequence===1?4:7):this.deck.routes[j];
      const kind=demo?(sequence===1?2:3):this.deck.kinds[j];
      planLine(b,rand,pattern,dir,kind);
      const lead=i===0;
      if(n===3){
        // Split the first two birds above/below the crossing. The third
        // comes through the break, at a different range and speed.
        b.lane=i===2?.31:(i===0)===highSide?.197:.434;
        b.knots.forEach((k,j)=>{
          k[2]+=i===2?.74:i===1?.25:-.15;
          // Use the launch delay and range to stagger the third bird.
          // Pulling two x controls backwards caused unintended reversals.
        });
      }
      const speed=(demo?.8:1+Math.min(.38,(this.round-1)*.085))*(1+.038*sequence);
      Object.assign(b,{
        state:'wait',index:j,solo:n===1,intro:false,takeover:false,
        delay:lead?.145+rand()*.146:n===3?.16+i*.236+rand()*.151:.42+rand()*.572,
        duration:((n===3?4.54:4.02)+(.57*(pattern===4||pattern===6||pattern===9)))/speed*(.945+.182*rand())/species[kind].speed,
        age:0,
        bank:rand()*.24-.545,phase:rand()*TAU,cycle:0,
        glideStart:.26+.26*rand(),glideSpan:.23+rand()*.17,
        seed:rand()*TAU,fall:0,call:false,startleAt:-100,callAt:-100
      });
      this.pose(b);
    }
  }
  pose(b){flightLine(b,this.aspect,this.wind,this.t)}
  active(){
    return this.birds.some(b=>b.state==='wait'||b.state==='fly');
  }
  requestReload(){
    if(this.mode!=='play'||this.paused||this.emptyAt>=0&&this.time<this.refillAt||this.ammo===SHOTS||this.reload>0)return false;
    this.refillAt=Infinity;
    this.reload=.0001;
    this.refillCount=SHOTS-this.ammo;
    this.reloadTime=.51+.24*this.refillCount;
    this.emit('open');
    return true;
  }
  tickReload(dt){
    if(this.reload===0&&this.time>=this.refillAt)this.requestReload();
    if(this.reload<=0)return;
    this.reload+=dt/this.reloadTime;
    const putIn=Math.min(this.refillCount,Math.floor(Math.max(0,this.reload*this.reloadTime-.08)/.24));
    const filled=SHOTS-this.refillCount+putIn;
    while(this.ammo<filled){this.ammo++;this.emit('shell',this.ammo)}
    if(this.reload>=1){this.ammo=SHOTS;this.reload=0;this.emit('close')}
  }
  fire(slot=-1){
    if(this.paused||this.mode!=='play'||this.cooldown>0||this.reload||!this.active())return false;
    if(this.ammo<=0){this.requestReload();return false}
    this.lastShot=this.time;
    this.shots++;
    this.ammo--;
    this.cooldown=.231;
    this.emit('shot');
    const b=this.birds[slot];
    if(b&&b.state==='fly'&&b.y<=.636){
      this.hitCount++;
      this.streak++;
      this.longest=Math.max(this.longest,this.streak);
      this.waveHit=true;
      this.results[b.index]=2;
      this.lastHit=this.time;
      this.lastPoints=300+Math.round(8*clamp((b.z-3.1)/5))*10+
        50*Math.min(5,this.streak-1)+this.ammo*30;
      this.score+=this.lastPoints;
      this.best=Math.max(this.best,this.score);
      this.dogAim=clamp((b.x-.5)*.68,-.263,.26);
      Object.assign(b,{state:'fall',hitAt:this.time,fall:0,spin:this.r()*1.33+1.5});
      b.path=trajectory(b,this.aspect,this.wind);
      retrieve(this,b);
      this.emit('hit',b);
    }else{
      this.streak=0;
      this.emit('miss');
    }
    for(const a of this.birds){
      if(a.state==='fly'){
        a.startleAt=this.t;
        a.startleDir=a.x>.5?-1:1;
        if(!a.intro){
          const r=this.evade;
          const up=a.y<.215?1:a.y>.385?-1:r()<.55?-1:1;
          a.escapes.push({age:a.age,dx:(.013+.045*r())*(r()<.62?a.dir:-a.dir),
            dy:up*(.048+.069*r()),dz:.18+.63*r()});
        }
      }
    }
    if(!this.ammo)this.refillAt=this.time+.303;
    return true;
  }
  advanceBird(b,dt){
    if(b.state==='wait'){
      b.delay-=dt;
      if(b.delay>0)return;
      b.state='fly';
      if(this.mode==='play'){this.results[b.index]=1;this.emit('flightMark')}
      if(b.low)this.emit('flush',b);
    }
    if(b.state==='fly'){
      const cinematic=this.mode==='demo';
      const speed=b.intro&&cinematic?mix(.551,1.05,ramp(.622,1.55,Math.abs(b.age))):1;
      b.age+=dt*speed;
      const prev=b.phase;
      b.phase+=dt*TAU*b.tempo*(4.18+.81*b.launch+.48*Math.cos(b.age*3.1+b.seed)+
         .49*Math.sin(this.t*1.79)+.96*b.alarm+.27*this.wind)*
         (1-.81*b.glide)*(cinematic?.76:1);
      this.pose(b);
      if(b.y<.53&&!b.call&&b.age>.13){b.call=true;b.callAt=this.t;this.emit('quack',b)}
      if(Math.floor((b.phase-1.2)/TAU)!==Math.floor((prev-1.2)/TAU)&&b.glide<.58)this.emit('flutter',b);
      if(b.age>=b.duration||(b.age>.48&&(b.x>1.17||b.x<-.17))){
        b.state='out';
        if(!cinematic){this.lastExit=b.x>.5?1:-1;this.streak=0;this.results[b.index]=-1;this.emit('flightMark')}
      }
    }else if(b.state==='fall'){
      const q=this.time-b.hitAt;
      fallAttitude(b,q);
      if(q>=b.path.time)this.landed(b);
    }
  }
  landed(b){
    if(b.state!=='fall')return;
    b.state='out';
    this.emit('land',b);
  }
  whistle(){return recall(this)}
  sweep(){
    if(this.paused||this.mode==='end'||this.t-this.gustAt<1.81)return false;
    this.gustAt=this.t;
    this.climate.sweep(this.t);
    this.emit('gust',{pan:-.81,power:1});
    return true;
  }
  setWeather(mode,instant=false){
    this.climate.set(mode,this.t,instant);
    this.wind=this.weather.wind;
  }
  tickDog(dt){animateRetriever(this,dt);dogBeats(this,dt)}
  tick(dt){
    if(this.paused)return;
    this.t+=dt;
    this.time+=dt;
    this.wind=this.climate.update(this.t).wind;
    if(this.mode==='demo'&&this.observing&&this.weather.mode===0){
      const clock=this.weather.clock;
      if(clock>=33.137&&clock-dt<33.137&&this.t-this.gustAt>6.6&&this.t-this.whistleAt>2.9)this.sweep();
      if(clock>=43.034&&clock-dt<43.034&&this.t-this.whistleAt>8&&this.t-this.gustAt>2.6)this.whistle();
    }
    this.cooldown=Math.max(0,this.cooldown-dt);
    if(this.mode==='play')this.tickReload(dt);
    if(this.mode!=='end'){
      for(const b of this.birds)this.advanceBird(b,dt);
      const noTargets=!this.active();
      if(noTargets&&this.interval<0){
        this.waiting=true;
        this.lastEnd=this.time;
        this.interval=this.waveHit?1.33:1.263;
        lastBirdGone(this);
        if(this.mode==='play'&&this.ammo<SHOTS&&!this.reload)this.refillAt=Math.min(this.refillAt,this.time+.27);
      }
      if(this.interval>=0){
        this.interval=Math.max(0,this.interval-dt);
        if(!this.interval&&!this.reload&&!this.retrievals.length&&!this.birds.some(b=>b.state==='fall')){
          this.waiting=false;
          if(this.mode==='demo'){
            if(++this.introCycle===3){this.intro(false);this.interval=-1}
            else this.flush(true);
          }else if(++this.wave<this.flights.length)this.flush();
          else{
            this.emptyAt=-1;this.emptyPose=null;
            this.mode='end';
            this.finishedAt=this.time;
            this.emit('end');
          }
        }
      }
    }
    this.tickDog(dt);
  }
}
