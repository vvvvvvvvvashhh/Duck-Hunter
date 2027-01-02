import {parcelGLSL} from './airmass.js';
import * as T from 'three';

// A shared coordinate on the y=0 plane perpendicular to the vertical.
// Project along sunlight, never along the viewing ray. Both the ground
// and a parcel of air above it receive the same column of transmitted sun.
export function cloudUniforms(){
  return {uCloudPrint:{value:null},uBeamSlope:{value:new T.Vector2(-.986486,-.418919)},uCloudReady:{value:0},uPenumbra:{value:0}};
}
export const cloudFieldGLSL=/*glsl*/`
uniform sampler2D uCloudPrint;
uniform vec2 uBeamSlope;
uniform float uCloudReady,uPenumbra;
vec2 cloudFoot(vec3 p){
  return (p.xz-uBeamSlope*p.y)*vec2(1./420.,-1./272.)+vec2(.5,.0588235294);
}
// Fraction of a small bright opening surrounded by darker cloud. The
// same expression is used for the aerial path and the receiving terrain.
float lightGap(vec2 uv,float transmission){
  vec3 wide=textureLod(uCloudPrint,uv,log2(float(textureSize(uCloudPrint,0).x)*.073)).rgb;
  float hole=smoothstep(.128,.83,transmission);
  float exposed=max(0.,transmission-.932*wide.r);
  float fringe=1.-smoothstep(.571,.986,wide.b);
  float full=1.-smoothstep(.719,.994,wide.r);
  // A roof value of 1 means that no real cloud was encountered.
  // A mottled patch of overhead shade alone cannot make a shaft.
  float rim=smoothstep(.001,.117,1.-wide.g);
  return hole*smoothstep(.068,.461,exposed)*(.318*full+.974*fringe)*rim;
}
float cloudDirect(vec3 p){
  vec2 stamp=cloudFoot(p);
  return mix(.61,textureLod(uCloudPrint,clamp(stamp,.002,.998),uPenumbra).r,uCloudReady);
}
`;

// Cross the same three-dimensional air mass as the lens. Store the
// bottom of the first obscuring cloud and the wider penumbra separately.
const trace=/*glsl*/`
varying vec2 v;
uniform vec2 slope;
uniform int taps;
${parcelGLSL}
void main(){
  vec2 foot=(v-vec2(.5,.0588235294))*vec2(420.,-272.);
  float span=length(vec3(slope,1.));
  float ds=94./float(taps);
  float od=0.,first=45.;
  for(int i=0;i<40;i++){
    if(i>=taps||od>6.5)break;
    float y=14.+(float(i)+.5)*ds;
    vec2 plane=foot+slope*y;
    float d=waterAt(vec3(plane.x,y,plane.y),false);
    od+=d*ds*.159*span;
    if(d>.14)first=min(first,y);
  }
  float tr=exp(-od);
  gl_FragColor=vec4(.054+.946*tr,first/45.,tr,1.-exp(-od*.29));
}`;

export function createCloudPrint(renderer,sky,shared){
  const lens=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const {volume,shape}=sky.masses;
  const map=new T.WebGLRenderTarget(512,336,{depthBuffer:false,
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true});
  map.texture.name='Direct sunlight through the cloud bank';
  const u={parcel:{value:shape},volume:{value:volume},slot:{value:shape.userData.dryVein},
    seconds:{value:0},clockWind:{value:0},storm:{value:0},opening:{value:0},late:{value:0},
    slope:shared.uBeamSlope,taps:{value:20}};
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:trace
  }));
  mesh.frustumCulled=false;
  renderer.compile(mesh,lens);
  shared.uCloudPrint.value=map.texture;
  let last=-10,key=-1,axisX=0,axisZ=0,cover=-1;
  function project(t,w,quality){
    const low=quality===1,ultra=quality===3;
    const x=w.sunX/w.sunY,z=w.sunZ/w.sunY;
    // Clouds are much slower than the optic. Reuse a map only while the
    // displacement is less than a fraction of a texel. A moving sun or a
    // change of weather always invalidates the map.
    if(key===quality&&t>=last&&t-last<(low?.106:ultra?.046:.063)&&
       Math.abs(x-axisX)+Math.abs(z-axisZ)<.001&&Math.abs(w.overcast-cover)<.011)return;
    const pace=last>=0&&t>last?Math.hypot(x-axisX,z-axisZ)/(t-last):0;
    axisX=x;axisZ=z;cover=w.overcast;last=t;key=quality;
    const width=low?288:ultra?768:quality===2?608:512;
    if(map.width!==width)map.setSize(width,Math.round(width*272/420));
    // Cover approximately the angular footprint swept by incident light
    // during a quick time-of-day change. Keep one physical width across
    // quality levels and preserve crisp edges under the normal sun.
    const widthOnGround=.59+Math.min(9.3,pace*10.81)*(.44+.56*w.gold);
    shared.uPenumbra.value=Math.max(0,Math.log2(widthOnGround*width/420));
    u.slope.value.set(x,z);
    u.taps.value=low?12:ultra?36:quality===2?27:20;
    u.seconds.value=t;
    u.clockWind.value=w.cloudTime??t;
    u.opening.value=w.sunbreak;
    u.storm.value=w.overcast;
    u.late.value=w.gold;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(map);
    renderer.render(mesh,lens);
    renderer.setRenderTarget(previous);
    shared.uCloudReady.value=1;
  }
  return {project,map,shared};
}
