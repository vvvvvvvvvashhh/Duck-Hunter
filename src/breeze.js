import {clamp,ramp,random,fovSpan} from './math.js';

// This gust has a leading edge. First the tree sheds a few leaves, then
// the wave reaches the field, the dandelion and finally the bush.
export function createBreeze(hunt,reeds,flowers,gusts,weather){
  const rand=random(43897);
  let front=-8,swept=0,dandelion=false,bush=false;
  function begin(){
    front=hunt.t;swept=0;
    dandelion=bush=false;
    gusts.drop(true,9,1.72);
  }
  function update(t,dt,pack){
    const age=t-front;
    if(age<0||age>1.93||!dt)return;
    const k=ramp(.011,1.454,age),velocity=pack.wind;
    const real=clamp(pack.aspect,.46,2.54);
    const dry=1-.73*pack.weather.wet;
    while(swept<28*k){
      const u=(swept+.43)/28;
      const z=-3.322-rand()*1.815, x=(u-.5)*(-z)*real*fovSpan;
      const power=clamp(1.21*velocity,.64,1);
      reeds.brush(x,z,.22,.816*power);
      reeds.disturb(x,z,.59*power);
      if(swept%2===1){
        gusts.spray(x,.609+rand()*.113,z,.46+rand()*.261,'touch');
        if(dry>.66&&rand()<.36)weather.rise(x,.643,z,.149,2);
      }
      swept++;
    }
    if(age>=.647&&!dandelion){
      dandelion=true;
      const p=flowers.crown;
      if(p)flowers.disturb(p.x,p.z,1);
      else flowers.disturb(-.335*real,-2.8,1);
      flowers.disturb((.176-.5)*real*fovSpan*3.27,-3.28,1);
    }
    if(age>.971&&!bush){
      bush=true;gusts.drop(false,7,1.124);
    }
  }
  return {begin,update};
}
