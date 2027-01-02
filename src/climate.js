import {cinema} from './edition.js';
import {bell,clamp,ramp,mix,windAt} from './math.js';

export const fronts=['天气流转','晴日','风雨','太阳雨','金色夕照'];
const keys=['overcast','rain','wet','squall','rainbow','gold','sunbreak'];
const band=(a,b,x,y,t)=>ramp(a,b,t)*ramp(y,x,t);
const presets=[
  null,
  [0,0,0,0,0,0,0],
  [1,.95,1,.95,0,0,.02],
  [.31,.44,1,.27,1,.135,.98],
  [.091,0,.34,.126,0,1,.34]
];
// The weather is a continuous curve of independent state variables.
// The rain shadow leads the drops, the ground dries much more slowly
// than the air, and thunder travels at its own speed.
// Ease through the formation of the lower deck. Once the valley has
// fallen into shadow the leading gust runs ahead of rain. The final
// colour change occupies more than half a minute. Match both value
// and derivative at each boundary, including the end of the cycle.
const weatherSpan=114;
const afternoon=[
  [8.5,8.5,1],[11.57,10.69,.486],[16.63,13.19,.509],
  [20.91,16.54,1.006],[25.04,20.71,.96],[29.62,24.19,.491],
  [34.15,26.37,.355],[38.06,27.94,.465],
  [44.9,32.66,.648],[56.3,40.45,.497],[63,43.26,.398],[79.12,50.47,.309],
  [99,55.22,.217],[108,57.44,.278],[weatherSpan,60,1]
];
function phase(elapsed){
  if(elapsed<=8.5)return elapsed;
  let i=1;
  while(i+1<afternoon.length&&afternoon[i][0]<elapsed)i++;
  const a=afternoon[i-1],b=afternoon[i],d=b[0]-a[0];
  const f=clamp((elapsed-a[0])/d);
  return mix(a[1],b[1],f*f*(3-2*f))+f*(1-f)*d*((1-f)*a[2]-f*b[2]);
}

export function createClimate(emit){
  const state={mode:0,overcast:0,rain:0,wet:0,squall:0,flash:0,flashSide:-1,
    rainbow:0,gold:0,sunbreak:0,sun:1,wind:windAt(0),gust:0,clock:0,
    cloudTime:0,skyTime:0,curtain:0,trailing:0,flashId:0,flashAge:12,sunX:-0.6729897,sunY:0.6822088,sunZ:-0.2857902};
  const base={...state},goal={...state};
  let gustAt=-5,shift=0,changed=-12,last=-1,lightning=-12,thunder=0,next=-1,frontsSeen=0;
  function set(mode,now,instant=false){
    const id=clamp(mode|0,0,4);
    if(id===state.mode&&!instant)return;
    Object.assign(base,state);
    state.mode=id;
    changed=instant?now-12:now;
    next=id===2?now+(instant?2.72:5.41):-1;
    if(instant){last=now;thunder=0;lightning=-12;update(now)}
  }
  function update(t,preview=0){
    // Preview advances the weather alone. A paused bird, a spent shell
    // and the clock of the current hunt keep their exact positions.
    changed-=preview;
    shift+=preview;
    state.skyTime=t+shift;
    const elapsed=t%weatherSpan,cycle=phase(elapsed),mode=state.mode,age=t-changed;
    if(!mode){
      goal.overcast=.93*band(9.59,18.36,23.49,31.6,cycle)+.168*band(23.55,28.51,34.1,45.75,cycle);
      goal.squall=clamp(.79*band(9.1,14.6,21.8,29.6,cycle)+.32*bell(cycle,16.16,2.21)+.19*bell(cycle,24.52,1.85));
      goal.rain=band(15.02,18.93,24.89,34.67,cycle)*(.811+.161*Math.sin(cycle*1.431)+.054*Math.sin(cycle*2.91));
      goal.wet=band(15.54,21.83,31.7,52.01,cycle);
      goal.rainbow=band(25.08,29.09,34.83,40.81,cycle);
      goal.gold=band(31.08,42.21,50.17,59.097,cycle);
      goal.sunbreak=clamp(.14*bell(cycle,4.09,1.87)+.954*bell(cycle,28.92,3.48)+
        .37*band(28.83,33.62,46.95,56.89,cycle));
    }else{
      const preset=presets[mode];
      for(let i=0;i<keys.length;i++)goal[keys[i]]=preset[i];
      const s=state.skyTime;
      goal.rain*=.91+.067*Math.cos(1.72*s)+.023*Math.cos(.496*s+.88);
      goal.squall*=.837+.121*Math.cos(.881*s)+.041*Math.sin(.276*s);
      goal.sunbreak*=.858+.11*Math.sin(.71*s)+.031*Math.sin(1.07*s);
      // A clear forecast still has intermittent cloud shadows. Scudding
      // fragments change the balance between direct and scattered light.
      if(mode===1)goal.sunbreak=.23*ramp(.16,.84,.64*Math.sin(s*.351-.87)+.36*Math.sin(s*.84));
    }
    // Wind changes first, then the shadow and the distant curtain.
    // Close rain starts after the leading edge and stops well before
    // rainwater has drained off the plants.
    for(let i=0;i<keys.length;i++){
      const k=keys[i],rising=goal[k]>base[k];
      let u;
      if(k==='overcast')u=rising?ramp(.012,6.86,age):ramp(.02,7.39,age);
      else if(k==='squall')u=rising?ramp(0,2.56,age):ramp(.63,4.26,age);
      else if(k==='wet')u=rising?ramp(1.05,5.26,age):ramp(1.62,8.92,age);
      else if(k==='rain')u=rising?ramp(2.21,5.71,age):ramp(.82,3.79,age);
      else if(k==='rainbow')u=rising?ramp(2.63,6.51,age):ramp(.09,2.23,age);
      else if(k==='gold')u=ramp(.05,5.76,age);
      else u=ramp(.17,3.74,age);
      state[k]=clamp(mix(base[k],goal[k],u));
    }
    if(age<6.2){
      const lift=Math.max(0,base.overcast-goal.overcast);
      const stage=band(.49,2.49,3.41,6.19,age);
      state.sunbreak=clamp(state.sunbreak+lift*stage*.694);
      state.squall=clamp(state.squall+.22*Math.max(0,goal.overcast-base.overcast)*band(.02,1.13,1.54,3.72,age));
    }
    // A sunshower selected in clear weather brings the squall across
    // the observer before the low sunlight shines through the far rain.
    if(mode===3&&age<5.81){
      const veil=band(.11,2.57,2.73,5.81,age)*(1-base.overcast)*(1-base.rainbow);
      state.overcast=clamp(state.overcast+.317*veil);
      state.rain=clamp(state.rain+.119*veil);
    }
    // Track the leading/trailing side separately from the light through
    // the cloud. Sun peeping out in clear weather cannot reverse a front.
    // A manual change begins with the bank already on screen, including
    // a switch made midway through another transition.
    const underCloud=base.overcast>.21||base.rainbow>.24;
    if(!mode){
      const side=band(21.63,25.63,38.37,44.51,cycle);
      state.trailing=mix(base.trailing,side,ramp(.07,3.82,age));
    }else if(mode===2){
      const u=underCloud?ramp(2.99,4.67,age):ramp(0,.91,age);
      state.trailing=base.trailing*(1-u);
    }else if(mode===3||base.overcast>.62){
      // While the shower is still overhead, let its western edge
      // separate before the bright valley is revealed from that side.
      state.trailing=mix(base.trailing,1,ramp(.005,underCloud?1.74:.95,age));
    }else state.trailing=base.trailing;
    const auto=t-elapsed+24.42;
    const event=mode===2?next:mode===0?auto:-1;
    if(last>=0&&last<event&&t>=event&&event-lightning>7.5&&state.overcast>.65){
      lightning=event;
      state.flashSide=(frontsSeen++&1)?-1:1;
      thunder=event+1.85;
      next=event+12.73+1.917*Math.cos(event);
    }
    if(thunder>0&&t>=thunder){
      emit('thunder',{pan:state.flashSide*.414,power:.931});
      thunder=0;
    }
    const dt=t-lightning;
    state.flash=dt<0||dt>1.28?0:ramp(0,.048,dt)*Math.exp(-5.46*Math.max(0,dt-.047));
    state.flashAge=dt;
    state.flashId=frontsSeen;
    state.clock=cycle;
    // The distant curtain reaches the hills before the first drop lands.
    // It then recedes more slowly than the weather over the observer.
    const farRain=mode?Math.max(.73*goal.rain+.49*goal.overcast,.78*goal.rainbow)
      : .97*band(10.8,17.26,24.9,36.24,cycle)+.18*band(26.3,30.6,33.2,42.8,cycle);
    state.curtain=clamp(mix(base.curtain,Math.min(1,farRain),farRain>base.curtain?ramp(.46,3.31,age):ramp(.12,4.96,age)));
    // World light vector, shared by the solar maps, the cloud gaps,
    // the droplets, the illuminated faces and the antisolar bow.
    // Preserve the sun's bearing when the cloud cover alone changes.
    // The clear and the rainy forecast share one solar position. During
    // the dark interval the compressed day turns towards the rainbow.
    // Interpolate the shadow length logarithmically so a low sun cannot
    // throw a tree shadow several metres in the last few frames.
    const bow=mode?Number(mode===3):band(20.89,27.53,34.08,42.79,cycle);
    const late=mode?Number(mode===4):band(33.48,43.19,49.7,59.67,cycle);
    const sunset=late*(1.-bow);
    // The low sun crosses the crown before it reaches the reeds.
    // All solar receivers and shadow projections share this same vector.
    // During the compressed evening turn the sun first crosses high
    // overhead. Its long, grazing path only begins after the shower.
    // Moving both at full speed would cast the same cloud twice.
    const clockwise=mode?sunset:band(32.7,44.5,50.46,59.84,cycle);
    const climb=mode?0:band(32.03,38.836,51.61,58.54,cycle);
    const bearing=mode?bow:band(20.89,27.53,44.5,44.78,cycle);
    const baseline=cinema?Math.atan2(-.197,.902):Math.atan2(-.31,.73);
    const heading=mix(mix(baseline,Math.atan2(.743,.471),bearing),-.913,clockwise);
    const level=mix(mix(cinema?.427:.06929308,.47697126,bearing),.311,climb);
    const ratio=mix(level,1.412,mode?sunset:band(39.71,42.8,50.46,58.46,cycle));
    const dir=mix(Math.atan2(base.sunZ,-base.sunX),heading,ramp(.083,6.19,age));
    const old=Math.log(Math.hypot(base.sunZ,base.sunX)/base.sunY);
    const length=Math.exp(mix(old,ratio,ramp(.06,7.28,age)));
    const vertical=1/Math.sqrt(1+length*length);
    state.sunX=-Math.cos(dir)*length*vertical;
    state.sunY=vertical;
    state.sunZ=Math.sin(dir)*length*vertical;
    state.sun=clamp(1-.843*state.overcast+.103*state.sunbreak,.157,1);
    const lull=1-.21*state.rainbow-.16*state.gold;
    const pulse=t-gustAt;
    const surge=ramp(.011,.339,pulse)*ramp(1.71,.641,pulse);
    state.gust=surge*(.896+.104*Math.sin(11.2*pulse-1.64));
    const natural=clamp(windAt(t)*lull+state.squall*(.767+.119*Math.sin(3.15*t)),.182,1.65);
    state.wind=mix(natural,1.65,state.gust);
    if(t<last)state.cloudTime=t;
    else {
      const delta=Math.max(0,t-Math.max(0,last));
      const past=(t-delta)%weatherSpan;
      const travel=cycle-phase(past)+(elapsed<past?60:0);
      const rate=mode?delta:mix(travel,delta,.081+.229*ramp(38,56,cycle));
      state.cloudTime+=(preview+rate)*(.74+.23*state.wind+.437*state.squall);
    }
    last=t;
    return state;
  }
  return {state,set,update,sweep:t=>{gustAt=t}};
}
