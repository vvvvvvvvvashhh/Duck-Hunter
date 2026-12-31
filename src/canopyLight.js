import * as T from 'three';

// Light-space rasterisation of the moving branches. Only the position
// stage is needed. Use the same bent vertices and leaf attachment frames
// as the main view, including the reaction to a falling bird or a pellet.
const blocker=/*glsl*/`
#ifdef LAMINA
varying vec2 vLeaf;
varying vec4 vTone;
uniform float uBush;
#endif
void main(){
  float opacity=1.;
#ifdef LAMINA
  float y=vLeaf.y;
  float arch=4.*y*(1.-y);
  float x=vLeaf.x+(vTone.y-.5)*.21*arch;
  float w=mix(.56,.78,uBush)+.24*(vTone.y-.5);
  float oval=arch*(w+2.*(.95-w)*y)*(1.-(.22-.19*uBush)*(1.-arch));
  if(oval<x*x)discard;
  opacity=.87;
#endif
  // Depth premultiplied by occupancy. The mip levels give soft coverage
  // at the receiver and do not bleed empty texels into blocker distance.
  gl_FragColor=vec4(gl_FragCoord.z*opacity,opacity,0.,1.);
}
`;

export function canopyUniforms(){
  return {
    treeFilm:{value:null},treeMatrix:{value:new T.Matrix4()},
    hedgeMatrix:{value:new T.Matrix4()},groveGain:{value:0}
  };
}

function casterGroup(original){
  const copy=new T.Group();
  for(const mesh of original.children){
    if(!mesh.isMesh)continue;
    const leaf=!!mesh.geometry.attributes.iBase;
    const src=mesh.material;
    const mat=new T.ShaderMaterial({
      vertexShader:src.vertexShader,fragmentShader:blocker,
      defines:leaf?{LAMINA:1}:src.defines||{},toneMapped:false,
      // Sun-space leaf size depends on the atlas, not the player camera.
      // Keep the same wind and anchor animation even when a camera LOD
      // changes half-way through the frame. The atlas resolves the outer
      // silhouette but cannot resolve a folded leaf's central vein.
      uniforms:leaf?{...src.uniforms,uDetail:{value:0},uArch:{value:0}}:src.uniforms,side:T.DoubleSide
    });
    let geom=mesh.geometry;
    if(leaf){
      // The gameplay camera changes instanceCount for LOD. Keep its
      // buffer and the light's draw range independent, while sharing VBOs.
      const g=new T.InstancedBufferGeometry();
      for(const name in geom.attributes)g.setAttribute(name,geom.attributes[name]);
      g.setIndex(geom.index);
      g.setDrawRange(0,6);
      g.instanceCount=mesh.userData.visibility[0];
      geom=g;
    }else{
      const g=new T.BufferGeometry();
      for(const name in geom.attributes)g.setAttribute(name,geom.attributes[name]);
      g.setIndex(geom.index);geom=g;
    }
    const caster=new T.Mesh(geom,mat);
    caster.frustumCulled=false;
    copy.add(caster);
  }
  return copy;
}

export function createCanopyLight(renderer,grove,shared){
  const trees=[grove.tree,grove.bush];
  const screens=trees.map(casterGroup);
  const poses=[shared.treeMatrix.value,shared.hedgeMatrix.value];
  const camera=new T.OrthographicCamera(-4,4,4,-4,.05,13);
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const map=new T.WebGLRenderTarget(768,384,{depthBuffer:true,
    format:hdr?T.RGFormat:T.RGBAFormat,type:hdr?T.HalfFloatType:T.UnsignedByteType,
    generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter,magFilter:T.LinearFilter});
  map.texture.name='Olive and hedge • solar depth and coverage';
  shared.treeFilm.value=map.texture;
  const target=new T.Vector3(),clear=new T.Color(),priorSun=new T.Vector3();
  const spans=[3.42,2.24];
  let last=-1,q=-1,tx=0;
  for(const obj of screens)renderer.compile(obj,camera);
  function update(t,sun,quality,weather){
    shared.groveGain.value=1-T.MathUtils.smoothstep(weather.overcast,.63,.96);
    if(shared.groveGain.value<.01){last=-1;return}
    const ultra=quality===3,low=quality===1;
    if(q===quality&&tx===trees[0].position.x&&t>=last&&t-last<(low?.072:ultra?.008:.027)&&
       priorSun.distanceToSquared(sun)<.00001)return;
    last=t;q=quality;tx=trees[0].position.x;priorSun.copy(sun);
    const size=low?224:ultra?672:quality===2?512:384;
    if(map.height!==size)map.setSize(size*2,size);
    const old=renderer.getRenderTarget();
    const alpha=renderer.getClearAlpha(),auto=renderer.autoClear;
    renderer.getClearColor(clear);
    renderer.autoClear=false;
    renderer.setClearColor(0,0);
    map.viewport.set(0,0,size*2,size);
    renderer.setRenderTarget(map);
    renderer.clear(true,true,false);
    try{
      for(let i=0;i<2;i++){
        const tree=trees[i],obj=screens[i],half=spans[i];
        obj.position.copy(tree.position);obj.scale.copy(tree.scale);obj.quaternion.copy(tree.quaternion);
        target.copy(tree.position);
        target.y+=i?1.12:2.38;
        target.x+=i?-.05:.053;
        camera.position.copy(sun).setLength(6.12).add(target);
        camera.lookAt(target);
        camera.left=camera.bottom=-half;camera.right=camera.top=half;
        camera.updateProjectionMatrix();camera.updateMatrixWorld();
        poses[i].multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        map.viewport.set(i*size,0,size,size);
        map.texture.generateMipmaps=i===1;
        renderer.setRenderTarget(map);
        renderer.render(obj,camera);
      }
    }finally{
      renderer.setRenderTarget(old);
      renderer.setClearColor(clear,alpha);
      renderer.autoClear=auto;
    }
  }
  return {update,map};
}

export const canopyGLSL=/*glsl*/`
uniform sampler2D treeFilm;
uniform mat4 treeMatrix,hedgeMatrix;
uniform float groveGain;
float plantShade(vec3 clip,float tile,float lod){
  if(max(abs(clip.x),abs(clip.y))>.99||clip.z<-.999)return 0.;
  vec2 sp=vec2(tile+.25*clip.x,.5+.5*clip.y);
  // A nearby branch has a defined edge. The sunlight crossing a longer
  // distance through the crown spreads across neighbouring leaf gaps.
  float footprint=smoothstep(-.32,.91,clip.z);
  vec2 s=textureLod(treeFilm,sp,lod-.36+.96*footprint).rg;
  float edge=smoothstep(0.,.07,1.-max(abs(clip.x),abs(clip.y)));
  float coverage=s.y*(1.19-.19*s.y);
  return edge*coverage*smoothstep(.0006,.016,.5+.5*clip.z-s.x/max(.002,s.y));
}
float canopyShade(vec3 world,float lod){
  if(groveGain<.01||(uBeamSlope.y>=0.&&world.z> -8.1))return 0.;
  return groveGain*max(plantShade((treeMatrix*vec4(world,1.)).xyz,.25,lod),
             plantShade((hedgeMatrix*vec4(world,1.)).xyz,.75,lod));
}
`;
