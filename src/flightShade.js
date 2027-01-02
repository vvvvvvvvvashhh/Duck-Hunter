import * as T from 'three';

// Three orthographic views, individually centred on the real skinned birds.
// Sharing the live vertex deformation keeps gaps between remiges open.
// Only opacity is read back by the lens. The distance to the receiver
// controls the projected width of the light source in texels.
const span=1.115;
const resolution=192;
export const castGlsl=/*glsl*/`
uniform sampler2D pennons;
uniform vec4 birds[3];
uniform vec3 castX,castY,lightAxis;
float flyover(vec3 point){
  float covered=0.;
  for(int i=0;i<3;i++){
    if(birds[i].w<=0.)continue;
    vec3 d=point-birds[i].xyz;
    float dist=-dot(d,lightAxis);
    if(dist<.316||dist>11.)continue;
    vec2 uv=vec2(dot(d,castX),dot(d,castY))+.5;
    vec2 edge=abs(uv-.5);
    if(max(edge.x,edge.y)>.485)continue;
    uv.x=(uv.x+float(i))/3.;
    float lod=clamp(log2(1.1+dist*1.677),.4,4.4);
    float f=textureLod(pennons,uv,lod).a;
    covered=max(covered,f*smoothstep(.316,.553,dist)*birds[i].w);
  }
  return min(covered,1.);
}`;

export function createFlightShade(renderer,u){
  const camera=new T.OrthographicCamera(-span*.5,span*.5,span*.5,-span*.5,.1,4.75);
  camera.up.set(0,0,-1);
  const mask=new T.WebGLRenderTarget(resolution*3,resolution,{
    minFilter:T.LinearMipMapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,
    depthBuffer:false,colorSpace:T.NoColorSpace
  });
  const holders=Array.from({length:3},()=>new T.Vector4(0,0,0,0));
  const right=new T.Vector3(),up=new T.Vector3(),sun=new T.Vector3();
  const clear=new T.Color(),ground=new T.Vector3();
  u.pennons={value:mask.texture};u.birds={value:holders};
  u.castX={value:right};u.castY={value:up};u.lightAxis={value:sun};
  const api={draw,prime,enabled:true};
  function prime(objects){
    const previous=renderer.getRenderTarget();
    camera.position.set(0,2.32,0);
    camera.lookAt(ground.set(0,0,0));
    camera.updateMatrixWorld();
    mask.viewport.set(0,0,resolution,resolution);
    renderer.setRenderTarget(mask);
    try{
      for(const bird of objects)bird.silhouette(renderer,camera);
    }finally{renderer.setRenderTarget(previous)}
  }
  function draw(objects,viewer,dir,dims,weather){
    for(const b of holders)b.w=0;
    if(!api.enabled||dims.quality===1||dims.ss<.79||weather.overcast>.81)return;
    sun.copy(dir).normalize();
    let last=-1,alpha=1;
    const auto=renderer.autoClear,prior=renderer.getRenderTarget();
    for(let i=0;i<objects.length;i++){
      const o=objects[i].group;
      if(!o.visible)continue;
      const p=o.position;
      const height=p.y-.589;
      if(height<.061)continue;
      // A wide margin allows for the shrub and the tips of the reeds.
      ground.copy(p).addScaledVector(sun,-height/sun.y).project(viewer);
      const margin=1.63*viewer.projectionMatrix.elements[5]/Math.max(2.25,-p.z);
      if(Math.abs(ground.x)>1+margin/viewer.aspect||Math.abs(ground.y)>1+margin)continue;
      holders[i].w=Math.min(1,height*4.56);
      last=i;
    }
    if(last<0)return;
    alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
    renderer.setClearColor(0,0);
    renderer.autoClear=false;
    mask.viewport.set(0,0,resolution*3,resolution);
    renderer.setRenderTarget(mask);
    renderer.clear();
    for(let i=0;i<=last;i++){
      if(!holders[i].w)continue;
      const p=objects[i].group.position;
      camera.position.copy(p).addScaledVector(sun,2.32);
      camera.lookAt(p);
      camera.updateMatrixWorld();
      mask.viewport.set(i*resolution,0,resolution,resolution);
      renderer.setRenderTarget(mask);
      // Build the pyramid only after the last occupied cell.
      mask.texture.generateMipmaps=i===last;
      objects[i].silhouette(renderer,camera);
      right.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(1/span);
      up.setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(1/span);
      holders[i].set(p.x,p.y,p.z,holders[i].w);
    }
    renderer.setRenderTarget(prior);
    renderer.setClearColor(clear,alpha);
    renderer.autoClear=auto;
  }
  return api;
}
