import {clamp, mix, ramp, TAU, random} from './math.js';
import {flightLine,fallAttitude} from './aerobatics.js';
import {newRetriever,animateRetriever,retrieve} from './retriever.js';
import {trajectory} from './fall.js';
import {createClimate} from './climate.js';
import {recall,dogBeats} from './recall.js';

const FLIGHTS=[1,1,1,2,1,2,2,2];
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
  constructor({emit=()=>{},best=0,seed=917}={}){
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
    this.observation=random(3719);
    this.birds=[bird(0),bird(1)];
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
    this.whistleAt=this.shakeAt=-16;
    Object.assign(this.dog,newRetriever(),{rise:this.mode==='demo'?this.dog.rise:1});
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
    this.paused=false;
  }
  intro(first){
    const b=this.birds[0];
    Object.assign(b,{state:'fly',index:0,intro:true,low:false,hen:false,call:false,startleAt:-100,callAt:-100,seed:0,age:first?0:-5.28,duration:3.65,dir:1,phase:1.52,fall:0});
    this.pose(b);
    this.introCycle=0;
  }
  // A click during the opening shot is a real shot at the exact bird on screen.
  start(carry=false,advance=false){
    const prev=this.birds[0],hot=carry&&this.mode==='demo'&&prev.state==='fly'&&prev.x>-.065&&prev.x<1.065&&prev.y<.631;
    this.round=advance?this.round+1:1;
    this.clear();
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
    this.interval=-1;
    this.waveHit=false;
    // Only the first walk through the meadow is choreographed. The
    // player's flight sequence retains a separate seed on each launch.
    const rand=demo&&this.t<60?this.observation:this.r;
    const sequence=demo?this.introCycle:this.wave;
    const n=demo?1:FLIGHTS[sequence];
    const offset=demo?0:FLIGHTS.slice(0,sequence).reduce((sum,x)=>sum+x,0);
    const direction=sequence%2===0?1:-1;
    this.dogAim=(rand()-.5)*.40;
    this.dogWatch=0;
    for(let i=0;i<2;i++){
      const b=this.birds[i];
      if(i>=n){b.state='out';continue}
      const j=offset+i;
      const dir=(i&&sequence!==5)?-direction:direction;
      const lead=i===0;
      const pattern=(j+this.round-1)%6;
      const low=pattern!==1&&pattern!==4;
      const riseX=low?.14+.24*rand():-.127;
      const exitY=.16+.26*rand();
      const baseY=.177+.137*rand()+(i?.070:0);
      const speed=(demo?.8:1+Math.min(.38,(this.round-1)*.085))*(1+.038*sequence);
      Object.assign(b,{
        state:'wait',index:j,dir,pattern,hen:demo?sequence===2:i===1&&(sequence+this.round)%3!==1,solo:n===1,intro:false,takeover:false,low,riseX,
        peak:baseY,exitY,delay:lead?.20:i*(.63+rand()*.35),
        duration:(low?4.14:3.57)/speed*(.97+.134*rand()),
        age:0,zNear:4.13+rand()*1.14+(.43*i),zFar:7.35+rand()*1.05,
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
    if(this.mode!=='play'||this.paused||this.ammo===SHOTS||this.reload>0)return false;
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
      b.phase+=dt*TAU*(4.18+.81*b.launch+.48*Math.cos(b.age*3.1+b.seed)+
         .49*Math.sin(this.t*1.79)+.96*b.alarm+.27*this.wind)*
         (1-.81*b.glide)*(cinematic?.76:1);
      this.pose(b);
      if(b.y<.53&&!b.call&&b.age>.13){b.call=true;b.callAt=this.t;this.emit('quack',b)}
      if(Math.floor((b.phase-1.2)/TAU)!==Math.floor((prev-1.2)/TAU)&&b.glide<.58)this.emit('flutter',b);
      if(b.age>=b.duration||b.x>1.19||b.x<-.19){
        b.state='out';
        if(!cinematic){this.streak=0;this.results[b.index]=-1;this.emit('flightMark')}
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
        if(this.mode==='play'&&this.ammo<SHOTS&&!this.reload)this.refillAt=Math.min(this.refillAt,this.time+.27);
      }
      if(this.interval>=0){
        this.interval=Math.max(0,this.interval-dt);
        if(!this.interval&&!this.reload&&!this.retrievals.length&&!this.birds.some(b=>b.state==='fall')){
          this.waiting=false;
          if(this.mode==='demo'){
            if(++this.introCycle===3){this.intro(false);this.interval=-1}
            else this.flush(true);
          }else if(++this.wave<FLIGHTS.length)this.flush();
          else{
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
