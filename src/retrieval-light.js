import * as T from 'three';

// The folded mesh stores an unposed wing, not a valid depth silhouette.
// Share the live bone palette, rain, collision field and bend parameters.
// This reuses the hound's small ortho pass and its changing map size.
export function shareBiteShadow(mesh,light){
  const m=mesh.material, u=m.uniforms, map=light.shadow;
  const choose=mesh.onBeforeRender;
  mesh.onBeforeRender=function(renderer,scene,camera,geometry){
    choose.call(this,renderer,scene,camera,geometry);
    u.biteMap.value=map.map?.texture??null;
    u.biteTexel.value=map.map?1/map.mapSize.x:0;
    u.biteMatrix.value=map.matrix;
  };
  mesh.castShadow=true;
  mesh.onBeforeShadow=(_renderer,_mesh,_camera,_sun,geometry)=>{
    const [first,count]=geometry.userData.levels[0];
    geometry.setDrawRange(first,count);
  };
  mesh.customDepthMaterial=new T.ShaderMaterial({
    name:'Folded plumage depth',side:T.DoubleSide,uniforms:u,vertexShader:m.vertexShader,
    fragmentShader:`
      #include <packing>
      void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}
    `
  });
}
export function biteUniforms(){
  return {biteMap:{value:null},biteMatrix:{value:new T.Matrix4()},biteTexel:{value:0}};
}
export const biteShader=`
#include <packing>
uniform mat4 biteMatrix;
uniform sampler2D biteMap;
uniform float biteTexel;
float biteDepth(vec2 q){
  return unpackRGBAToDepth(textureLod(biteMap,q,0.));
}
float retrieveShadow(vec3 world,vec3 n,float facing){
  if(biteTexel<=0.)return 0.;
  vec3 p=(biteMatrix*vec4(world+n*(.00082+.00084*(1.-abs(facing))),1.)).xyz;
  if(max(abs(p.x-.5),abs(p.y-.5))>.493||p.z>1.||p.z<0.)return 0.;
  // A short blocker search keeps beak edges crisp and lets ear shadows
  // soften as they fall away from the jaws. The range here is 3.05m.
  float z=p.z-.00029-.00032*(1.-abs(facing));
  float blocker=max(0.,z-biteDepth(p.xy));
  float radius=biteTexel*.83+min(.0032,blocker*.026);
  float shadow=0.;
  vec2 d=vec2(.89,.37)*radius;
  for(int j=0;j<8;j++){
    float test=biteDepth(p.xy+d);
    shadow+=smoothstep(-.00036,.00042,z-test);
    d=mat2(-.737,.675,-.675,-.737)*d*.929;
  }
  return shadow*.125;
}
`;
