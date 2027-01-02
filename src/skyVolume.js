import {makeParcel} from './airmass.js';
import * as T from 'three';
import {random} from './math.js';
import {rainSheet} from './skyStorm.js';

// A repeatable cellular volume. Red contains squared-distance billows, the
// other channels decorrelate the displacement of neighbouring condensations.
function billows(){
  const n=64,bytes=new Uint8Array(n*n*n*4),r=random(70765);
  for(let i=0;i<bytes.length;i+=4){
    bytes[i+1]=r()*256;bytes[i+2]=r()*256;bytes[i+3]=r()*256;
  }
  for(let k=0;k<n;k+=8)for(let j=0;j<n;j+=8)for(let i=0;i<n;i+=8){
    const x=i+8*r(),y=j+8*r(),z=k+8*r();
    for(let w=Math.floor(z)-8;w<=z+9;w++){
      const dz=(z-w)*(z-w);
      for(let v=Math.floor(y)-8;v<=y+9;v++){
        const dy=dz+(y-v)*(y-v);
        if(dy>77)continue;
        const base=((w&63)*n+(v&63))*n;
        for(let u=Math.floor(x)-8;u<=x+9;u++){
          const d=dy+(x-u)*(x-u);
          const at=(base+(u&63))*4;
          const value=255-3.34*d;
          if(value>bytes[at])bytes[at]=value;
        }
      }
    }
  }
  const tex=new T.Data3DTexture(bytes,n,n,n);
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
  tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

const veils=/*glsl*/`
  varying vec2 vUv;
  uniform sampler2D noiseMap;
  ${rainSheet}
  float value(vec2 p){
    vec2 f=fract(p);
    return texture2D(noiseMap,(floor(p)+f*f*(3.-2.*f)+.5)/256.).r;
  }
  float lowVeil(vec2 p){
    if(p.y>.085)return 0.;
    vec2 q=p*vec2(2.97,13.7);
    float broad=value(q+2.173);
    float roll=value(q*vec2(3.65,2.91)+47.4);
    q.y+=.23*roll+.09*value(q*8.);
    float under=.38*broad+.27*roll+.19*value(q*vec2(13.,8.))+.11*value(q*vec2(35.,18.))+.05*value(q*64.);
    float density=under-.25-abs(.026-p.y)*6.9;
    float low=value(p*vec2(14.2,81.)+2.81);
    float fleck=value(p*vec2(34.,229.)+42.)*.62+value(p*vec2(102.,480.)+11.)*.38;
    float d=.58*low+.42*fleck-13.4*abs(p.y-.021);
    float edge=smoothstep(.392,.708,d);
    float spread=smoothstep(.09,.456,density);
    return min(1.,.69*spread+.52*edge)*smoothstep(.0,.015,p.y)*(1.-smoothstep(.044,.084,p.y));
  }
  void main(){
    vec2 ray=vec2(.63*tan((vUv.x-.5)*2.18),vUv.y*.09);
    gl_FragColor=vec4(lowVeil(ray),precipitation(vUv));
  }`;

export function bakeClouds(renderer,noise){
  const volume=billows(),shape=makeParcel();
  const width=Math.min(4096,renderer.capabilities.maxTextureSize);
  const trail=new T.WebGLRenderTarget(Math.min(width,2048),256,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping
  });
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.PlaneGeometry(2,2);
  const uniforms={noiseMap:{value:noise}};
  const vertexShader=`varying vec2 vUv;void main(){gl_Position=vec4(position.xy,0.,1.);vUv=uv;}`;
  const previous=renderer.getRenderTarget();
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:veils});
  try{
    renderer.setRenderTarget(trail);
    renderer.render(new T.Mesh(quad,material),camera);
  }finally{
    renderer.setRenderTarget(previous);
    material.dispose();
    quad.dispose();
  }
  return {veils:trail.texture,volume,shape};
}
