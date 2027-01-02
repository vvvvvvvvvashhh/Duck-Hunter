import * as THREE from 'three';
import {noise} from './groveLight.js';

const {abs,min,max,sin,cos,exp}=Math;
const unit=x=>min(1,max(0,x));
const size=128;

// Three scales of shear are shared by the trunk, twigs and free tips.
function weatherTexture(){
  const data=new Uint8Array(size*size*4);
  for(let j=0;j<size;++j)for(let i=0;i<size;++i){
    const x=i/size,y=j/size,k=4*(j*size+i);
    const b=noise(4*x+.24,4*y+1.53,4,4);
    const s=noise(16*x,16*y,16,16);
    const gust=noise(2*x+.85,2*y+.48,2,2);
    const shear=noise(8*x-.82,8*y,8,8);
    data[k]  =255*unit(.5+1.00*gust+.50*b+.148*shear);
    data[k+1]=255*unit(.5+.94*shear+.51*noise(4*y+.42,4*x,4,4)+.30*s);
    data[k+2]=255*unit(.5+.89*s+.45*noise(32*x,32*y,32,32));
    data[k+3]=255;
  }
  const tex=new THREE.DataTexture(data,size,size);
  tex.name='Grove • breeze and eddies';
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}

export function branchWeather(){
  const response=new THREE.Vector4();
  const current=new THREE.Vector4();
  const water=new THREE.Vector4();
  const beam=new THREE.Vector4();
  const skylight=new THREE.Vector4();
  const ray=new THREE.Vector3();
  const reflect=new THREE.Vector3();
  // Released beads must stay at the point where they left a moving tip.
  // Keep just over a second of branch states, shared by both plants.
  const history=Array.from({length:11*3},()=>new THREE.Vector4());
  const oldBend=response.clone(),oldFlow=current.clone(),oldWater=water.clone();
  const uniforms={
    uAir:{value:weatherTexture()},
    uBend:{value:response},
    uFlow:{value:current},
    uWater:{value:water},
    uBeam:{value:beam},
    uSkylight:{value:skylight},
    uRay:{value:ray},
    uReflection:{value:reflect},
    uHistory:{value:history},
    uSampleAge:{value:0}
  };
  let rootV=0,twigV=0;
  let last=NaN,base=0,twig=0,leaf=0,advection=0,sampleTime=-1;
  function advance(t,dt=0,power=.55,weather) {
    const wet=weather?.wet??0,rain=weather?.rain??0,squall=weather?.squall??0;
    const cloud=weather?.overcast??0,sun=weather?.sun??1;
    const gold=weather?.gold??0,breaks=weather?.sunbreak??0,flash=weather?.flash??0;
    const seek=!(last<=t)||abs(t-last)>.28;
    const step=max(0,min(.12,dt));
    if(seek)advection=0;
    else advection+=step*squall*.119;
    // Each sample stores sway, wind advection, and the four moisture
    // controls (film, rainfall, gust pressure, and free water at the tips).
    water.set(wet,rain,squall,unit(.79*rain+.41*wet+.18*squall*wet));
    // Only direct lighting loses contrast in cloud. The broad sky still
    // reflects in wet surfaces, including those in the shadow of the crown.
    const key=(.11+.89*sun+.023*breaks)*(1-.65*cloud*cloud);
    beam.set(key*(1+.362*gold-.124*cloud+.067*breaks),
             key*(1-.062*gold-.017*cloud),key*(1-.457*gold+.173*cloud),gold);
    skylight.set(.96-.127*cloud-.117*gold+.36*flash,
                 .978-.046*cloud-.047*gold+.42*flash,1.0+.116*cloud+.17*gold+.63*flash,cloud);
    ray.set(weather?.sunX??-.73,weather?.sunY??.74,weather?.sunZ??-.31).normalize();
    reflect.set(.58+.37*gold+.18*breaks+.47*flash,.75+.076*gold+.145*breaks+.49*flash,
                .97-.327*gold+.113*breaks+.61*flash);
    // Different time constants let a bough finish its stroke after the
    // passing gust, and allow the exposed tips to lead the heavier shaft.
    if(seek || power<=0) {
      base=twig=leaf=power;rootV=twigV=0;
    }else {
      leaf+=(power-leaf)*(1-exp(-step*(19.3-4.8*wet)));
      // Damped elastic return. Subdivide long input frames so the heavy
      // wood keeps its phase when the renderer misses a refresh.
      const steps=Math.ceil(step/.016);
      for(let i=0;i<steps;i++){
        const s=step/steps;
        twigV+=s*((leaf-twig)*(232-48*wet)-17.1*twigV);
        twig+=twigV*s;
        rootV+=s*((twig-base)*(63-17*wet)-8.2*rootV);
        base+=s*rootV;
      }
    }
    const wide=.62*sin(1.76*t-.42)+.38*sin(2.81*t+1.3);
    const cross=.77*sin(1.17*t+.84)+.23*cos(3.1*t);
    const crest=.71*sin(2.17*t)+.29*cos(3.91*t-.78);
    response.set(base*(.61+.59*wide+.126*squall),twig,leaf*(1-.139*wet),cross);
    current.set(-t*.204-.043*sin(t*.92)-advection,t*.031+.041*cos(.73*t),
      twig*(.054*wide+.056*crest),twig*(.039*cross+.026*sin(2.45*t+.73)));
    if(seek||sampleTime<0) {
      for(let j=0;j<history.length;j+=3) {
        history[j].copy(response);
        history[j+1].copy(current);
        history[j+2].copy(water);
      }
      sampleTime=t;
    }
    // Resample on a fixed grid, including when a slow or uneven frame rate
    // crosses the boundary between two history samples.
    while(t-sampleTime>=.1-1e-7) {
      sampleTime=min(t,sampleTime+.1);
      const f=unit((sampleTime-last)/max(.000001,t-last));
      for(let j=history.length-1;j>=3;--j)history[j].copy(history[j-3]);
      history[0].lerpVectors(oldBend,response,f);
      history[1].lerpVectors(oldFlow,current,f);
      history[2].lerpVectors(oldWater,water,f);
    }
    oldBend.copy(response);
    oldFlow.copy(current);
    oldWater.copy(water);
    last=t;
    uniforms.uSampleAge.value=t-sampleTime;
  }
  advance(0,0,.55);
  last=NaN;
  return {uniforms,advance};
}
