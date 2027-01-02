import * as T from 'three';
import {random} from './math.js';
import {bakeClouds} from './skyVolume.js';
import {weatherUniforms,weatherValues,spectrumTexture} from './skyWeather.js';
import {weatherSky} from './skyAtmosphere.js';
import {boltTexture} from './skyLightning.js';
import {createSkyMarch} from './skylight.js';

const skySource=/*glsl*/`
varying vec3 worldDir;
varying vec4 clip;
uniform sampler2D radiance;
${weatherSky}
void main(){
  vec3 d=normalize(worldDir);
  float h=max(d.y,0.);
  float toward=max(.0,dot(d,-antiSolar));
  float rain=wxAir.x,late=wxLight.z;
  float height=exp(-5.5*pow(h+.00001,.96));
  vec3 zenith=vec3(.011,.205,.39),horizon=vec3(.202,.545,.666);
  vec3 c=mix(zenith,horizon,height);
  c+=vec3(.09,.064,.044)*exp(-36.*h);
  c+=vec3(.28,.181,.098)*pow(toward,6.);
  c=mix(c,mix(vec3(.061,.12,.197),vec3(.235,.332,.39),height),rain*.935);
  vec3 dusk=mix(vec3(.073,.097,.182),vec3(.981,.329,.104),exp(-5.*h));
  dusk+=vec3(.58,.19,.078)*pow(toward,4.);
  dusk+=vec3(.29,.149,.11)*exp(-16.*h);
  c=mix(c,dusk,late);
  vec4 bank=texture2D(radiance,clip.xy/clip.w*.5+.5);
  c=c*(1.-bank.a)+bank.rgb;
  if(wxLight.y+wxThunder.x>.0001){
    vec3 gamma=pow(max(c,vec3(.0001)),vec3(1./2.2));
    if(wxLight.y>.001)gamma=bow(gamma,d,.56*wxFront.x,bank.a);
    if(wxThunder.x>.001&&d.z<-.3)gamma=illuminate(gamma,d.xy/-d.z,bank,wxAir.y);
    c=pow(max(gamma,vec3(.0)),vec3(2.2));
  }
  gl_FragColor=vec4(c,1.);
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
  const u={...weatherUniforms(),noiseMap:{value:tile},radiance:{value:null},veils:{value:pass.veils},spectrum:{value:spectrumTexture()},
    forks:{value:bolt.texture},strike:{value:new T.Vector4()},leaderChannel:{value:new T.Vector4()},
    emitter:{value:new T.Vector2()},time:{value:0},
    antiSolar:{value:new T.Vector3(.73,-.74,.31).normalize()}};
  const mesh=new T.Mesh(new T.SphereGeometry(248,40,22),new T.ShaderMaterial({
    uniforms:u,depthWrite:false,side:T.BackSide,
    vertexShader:`varying vec3 worldDir;varying vec4 clip;void main(){
      worldDir=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;clip=gl_Position;
    }`,fragmentShader:skySource
  }));
  mesh.name='Prairie weather';
  mesh.renderOrder=200;
  mesh.frustumCulled=false;
  const project=createSkyMarch(renderer,pass.shape,pass.volume,u);
  return {mesh,masses:pass,project,cloudDepth:u.cloudDepth.value,update(t,weather){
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
