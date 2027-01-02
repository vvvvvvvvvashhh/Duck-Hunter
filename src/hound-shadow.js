import * as T from 'three';

// The live sun pass already contains the skinned coat, paws, ears,
// teeth and both birds. Reuse that silhouette on soil and on both
// sides of every blade. The foot contacts also work in overcast light.
export function createHoundShadow(light){
  const map=light.shadow;
  const feet=Array.from({length:4},()=>new T.Vector4());
  const joints=Array.from({length:6},()=>new T.Vector3());
  const shared={
    coatDepth:{value:null},coatMatrix:{value:map.matrix},coatStep:{value:0},
    padSite:{value:feet},dogJoint:{value:joints}
  };
  function update(gait){
    shared.coatDepth.value=map.map?.texture??null;
    shared.coatStep.value=map.map?1/map.mapSize.x:0;
    joints[0].copy(gait.withers);
    joints[1].copy(gait.hips);
    joints[2].copy(gait.head);
    joints[3].copy(gait.tail[0]);
    joints[4].copy(gait.tail[8]);
    joints[5].copy(gait.tail.at(-1));
    for(const l of gait.legs){
      const p=l.sole;
      feet[l.i].set(p.x+.019*Math.sin(l.yaw),p.y+.014,p.z+.019*Math.cos(l.yaw),1.-l.lift);
    }
  }
  return {update,shared};
}
export const coatOcclusion=/*glsl*/`
#include <packing>
uniform sampler2D coatDepth;
uniform mat4 coatMatrix;
uniform float coatStep;
uniform vec4 padSite[4];
uniform vec3 dogJoint[6];
float shadeByDog(vec3 v){
  vec3 p=(coatMatrix*vec4(v,1.)).xyz;
  if(coatStep<=0.||max(abs(p.x-.5),abs(p.y-.5))>.494||abs(p.z-.5)>.49)return 1.;
  float dz=p.z-.00031;
  float delta=max(0.,dz-unpackRGBAToDepth(textureLod(coatDepth,p.xy,0.)));
  float penumbra=coatStep*1.03+min(.005,delta*.016);
  vec2 d=vec2(.87,.281)*penumbra;
  float dark=0.;
  for(int j=0;j<6;j++){
    float z=unpackRGBAToDepth(textureLod(coatDepth,p.xy+d,0.));
    dark+=smoothstep(-.00032,.00047,dz-z);
    d=mat2(-.737,.675,-.675,-.737)*d*.908;
  }
  return 1.-dark*.156;
}
float pawShelter(vec3 p){
  vec3 c=dogJoint[0],b=dogJoint[1]-c;
  if(dot(c-p,c-p)>1.18)return 1.;
  float along=clamp(dot(p-c,b)/max(.001,dot(b,b)),0.,1.);
  vec3 r=p-(c+b*along);
  float obj=(1.-smoothstep(.073,.381,length(r.xz)))*(1.-smoothstep(.06,.646,abs(r.y)));
  float occ=0.;
  for(int i=0;i<4;++i){
    vec3 o=(p-padSite[i].xyz)*vec3(1.,1.16,1.);
    float q=dot(o,o);
    occ=max(occ,padSite[i].w*(1.-smoothstep(.00048,.0061,q)));
  }
  return (1.-.66*occ)*(1.-.647*obj);
}
`;
