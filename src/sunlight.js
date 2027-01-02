import * as T from 'three';
import {random,ramp} from './math.js';
import {canopyUniforms,canopyGLSL} from './canopyLight.js';
import {cloudUniforms,cloudFieldGLSL} from './cloudLight.js';


// The scene and the medium share the same light transport maps.
const lenses=new WeakMap();
const gusts=new WeakMap();
export function noteGust(camera,time,power){
  const last=gusts.get(camera)??-8;
  if(time<last)gusts.delete(camera);
  if(power>.02&&(time-last>1.73||time<last))gusts.set(camera,time-.055);
  return time-(gusts.get(camera)??-8);
}
export function sunFrame(camera){
  if(!lenses.has(camera))lenses.set(camera,{
    ...cloudUniforms(),
    ...canopyUniforms(),uWorldSun:{value:new T.Vector3(-.73,.74,-.31).normalize()},
    source:{value:new T.Vector4()},
    gustLight:{value:new T.Vector4(8,0,0,0)}
  });
  return lenses.get(camera);
}
export function shapeSun(camera,u){
  const state=sunFrame(camera);
  Object.assign(u,state);
  return (t,wind,w)=>{
    const age=t-(gusts.get(camera)??-8);
    const burst=ramp(.03,.41,age)*ramp(1.84,1.11,age);
    const sway=ramp(.06,.59,age)*ramp(2.26,.96,age);
    state.gustLight.value.set(age,burst,sway,Math.sin(7.415*(t-age)));
    state.uWorldSun.value.set(w.sunX??-.73,w.sunY??.74,w.sunZ??-.31).normalize();
    state.source.value.set(0,0,camera.aspect,Math.max(0,1-(w.overcast??0))**2*u.strength.value);
  };
}
export const apertures=/*glsl*/`
uniform vec4 source,gustLight;
${cloudFieldGLSL}
${canopyGLSL}
float inShaft(vec3 position){
  float irradiance=cloudDirect(position);
  return source.w*(.14+.86*irradiance)*(1.-canopyShade(position,1.94));
}
`;

// Light the reflectors themselves. The rough fur, eyes, blade undersides
// and moving wing tips retain skylight when their direct key is blocked.
export function bindAnimalLight(root,source){
  const shared={uCloudPrint:source.uCloudPrint,uBeamSlope:source.uBeamSlope,uCloudReady:source.uCloudReady,uPenumbra:source.uPenumbra};
  const seen=new Set();
  root.traverse(mesh=>{
    const mat=mesh.material;
    if(!mat||seen.has(mat))return;
    seen.add(mat);
    if(mat.name==='Mallard plumage'){
      Object.assign(mat.uniforms,shared);
      return;
    }
    if(!mat.isMeshStandardMaterial)return;
    const old=mat.onBeforeCompile, key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'-direct-sky';
    mat.onBeforeCompile=function(shader,renderer){
      old.call(mat,shader,renderer);
      Object.assign(shader.uniforms,shared);
      shader.fragmentShader=cloudFieldGLSL+shader.fragmentShader
        .replace('#include <lights_fragment_end>',`
          #include <lights_fragment_end>
          vec3 pField=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
          float incidentSun=.127+.873*cloudDirect(pField);
          reflectedLight.directDiffuse*=incidentSun;
          reflectedLight.directSpecular*=incidentSun;
        `)
        .replace('float day=houndAir.w*','float day=incidentSun*houndAir.w*');
    };
  });
}

// Two channels for heat shimmer.
function thicket(){
  const rand=random(863981);
  const m=new Uint8Array(256*256*2);
  for(let i=0;i<m.length;i++)m[i]=rand()*256;
  const a=new T.DataTexture(m,256,256,T.RGFormat);
  a.wrapS=a.wrapT=T.RepeatWrapping;
  a.magFilter=a.minFilter=T.LinearFilter;
  a.needsUpdate=true;
  return a;
}

// A separate high resolution pyramid for halation and the defocus kernel.
const highlights=/*glsl*/`
varying vec2 v;
uniform vec2 size;
uniform float fidelity;
uniform sampler2D negative;
// Limit the optical gather only. A single extrapolated colour sample
// must not become a whole aperture of stray light after squaring.
vec3 radiance(vec2 at){return clamp(texture2D(negative,at).rgb,0.,12.);}
void main(){
  bool fine=fidelity>2.5;
  vec2 px=vec2(fine?.733:1.01)/size;
  vec3 a=radiance(v+px*vec2(-1.,-.41));
  vec3 b=radiance(v+px*vec2(1.,.41));
  vec3 d=radiance(v+px*vec2(.41,-1.));
  vec3 e=radiance(v+px*vec2(-.41,1.));
  // RMS keeps very small points of reflected sunlight in the blur pyramid.
  vec3 power=.25*(a*a+b*b+d*d+e*e);
  if(fine){
    vec3 center=radiance(v);
    vec3 ne=radiance(v+px);
    vec3 sw=radiance(v-px);
    vec3 se=radiance(v+px*vec2(1.,-1.));
    vec3 nw=radiance(v+px*vec2(-1.,1.));
    power=.5*power+.25*center*center+.0625*(ne*ne+sw*sw+se*se+nw*nw);
  }
  gl_FragColor=vec4(sqrt(power),1.);
}`;

export const fullscreen=`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
export function createSunlight(renderer,quad,uniforms){
  uniforms.cloud={value:thicket()};
  const cam=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const sheet=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms,vertexShader:fullscreen,fragmentShader:highlights,depthWrite:false,depthTest:false,toneMapped:false
  }));
  sheet.frustumCulled=false;
  let target;
  function resize(w,h,low,ultra=false){
    const scale=ultra?Math.max(2,h/960):low?4.5:Math.max(3.12,h/546);
    const W=Math.max(16,Math.ceil(w/scale)),H=Math.max(16,Math.ceil(h/scale));
    const type=ultra&&renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
    if(target&&type!==target.texture.type){
      target.dispose();
      target=null;
    }
    if(!target){
      target=new T.WebGLRenderTarget(W,H,{type,depthBuffer:false,minFilter:T.LinearMipMapLinearFilter,
        magFilter:T.LinearFilter,generateMipmaps:true});
    }else target.setSize(W,H);
    uniforms.daylight.value=target.texture;
  }
  function render(){
    renderer.setRenderTarget(target);
    renderer.render(sheet,cam);
  }
  return {resize,render,compile:()=>renderer.compile(sheet,cam)};
}
