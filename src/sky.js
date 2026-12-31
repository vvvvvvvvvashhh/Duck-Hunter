import * as T from 'three';
import {random} from './math.js';
import {bakeClouds} from './skyVolume.js';
import {weatherUniforms,weatherValues,spectrumTexture} from './skyWeather.js';
import {weatherSky} from './skyAtmosphere.js';
import {boltTexture} from './skyLightning.js';
import {convection} from './skyConvection.js';
import {createCloudDepth} from './skyDepth.js';

// Resolve the current view-ray integrals and their wider scattering mips.
const skySource=/*glsl*/`
varying vec3 worldDir;
uniform sampler2D clouds,noiseMap;
uniform float time;
vec2 atlas(vec2 p){return vec2(.5+atan(p.x/.63)/2.18,p.y/.205);}
vec2 turbulence(vec2 p){
  vec2 f=fract(p);
  return texture2D(noiseMap,(floor(p)+f*f*(3.-2.*f)+.5)/256.).rg-.5;
}
${convection}
${weatherSky}
void main(){
  vec3 d=normalize(worldDir);
  float h=max(d.y,0.);
  vec2 slope=d.xy/max(-d.z,.32);
  // Slant transmittance through the moist boundary layer. Aerosols near
  // the ground desaturate the horizon and brighten the sunward sky.
  float air=exp(-4.34*pow(h,.976));
  vec3 c=mix(vec3(.016,.379,.617),vec3(.561,.793,.839),air);
  float mu=dot(d,-antiSolar);
  float phase=inversesqrt(max(.083,1.49-1.4*mu));
  c+=vec3(.024,.021,.014)*phase*phase*phase;
  c+=vec3(.101,.046,.015)*exp(-31.*h);
  // Clean zenith. Save the moving fine detail for the bank itself.
  float haze,aureole;
  vec4 bank=stratify(slope,wxLight.z,haze,aureole);
  c=mix(c,vec3(.991,.924,.831),haze*.115);
  c=daylight(c,bank);
  c+=vec3(.158,.117,.081)*aureole;
  if(wxAir.x+wxAir.y+wxFront.x+wxLight.y+wxLight.z>.001)c=developSky(c,d,slope,bank,haze,aureole);
  gl_FragColor=vec4(pow(max((c+.055)/1.055,vec3(.0)),vec3(2.4)),1.);
  #include <colorspace_fragment>
}`;

function noiseTexture(){
  const r=random(707),data=new Uint8Array(256*256*2);
  for(let i=0;i<data.length;i++)data[i]=r()*256;
  const m=new T.DataTexture(data,256,256,T.RGFormat);
  m.magFilter=m.minFilter=T.LinearFilter;
  m.wrapS=m.wrapT=T.RepeatWrapping;
  m.needsUpdate=true;
  return m;
}
export function makeSky(renderer){
  const tile=noiseTexture(),pass=bakeClouds(renderer,tile);
  const bolt=boltTexture();
  const u={...weatherUniforms(),noiseMap:{value:tile},clouds:{value:pass.fair},
    storm:{value:pass.storm},veils:{value:pass.veils},spectrum:{value:spectrumTexture()},
    forks:{value:bolt.texture},strike:{value:new T.Vector4()},leaderChannel:{value:new T.Vector4()},
    emitter:{value:new T.Vector2()},time:{value:0},
    antiSolar:{value:new T.Vector3(.73,-.74,.31).normalize()}};
  const mesh=new T.Mesh(new T.SphereGeometry(248,40,22),new T.ShaderMaterial({
    uniforms:u,depthWrite:false,side:T.BackSide,
    vertexShader:`varying vec3 worldDir;void main(){
      worldDir=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;
    }`,fragmentShader:skySource
  }));
  mesh.name='Prairie weather';
  mesh.renderOrder=200;
  mesh.frustumCulled=false;
  const depth=createCloudDepth(renderer,pass,u);
  return {mesh,masses:pass,project:depth.project,update(t,weather){
    u.time.value=t;weatherValues(u,weather,t);
    u.antiSolar.value.set(-(weather?.sunX??-.73),-(weather?.sunY??.74),-(weather?.sunZ??-.31)).normalize();
    if(weather?.flash>.0001){
      const i=((weather.flashId||1)-1)&3;
      const v=bolt.profiles[i],origin=u.wxFront.value.z-v.end*v.width;
      u.strike.value.set(origin,v.base,v.width,v.height);
      u.emitter.value.set(origin+v.offset*v.width,v.base+v.height*(i===2?.563:.654));
      u.leaderChannel.value.copy(v.channel);
    }
  }};
}
