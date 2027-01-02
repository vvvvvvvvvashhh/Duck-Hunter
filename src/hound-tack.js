import * as T from 'three';
import {random,TAU} from './math.js';

// Measure the collar on the rest surface. Each stitch shares its four
// skinning weights with the underlying fur, including on a deep bow.
export function fitCollar(group,source,sample){
  const {cos,sin}=Math;
  const c=cos(.476),s=sin(.476),rand=random(321481);
  const leather=[.184,.042,.012],thread=[.447,.26,.091],brass=[.754,.412,.123];
  const p=[],rgb=[],indices=[],influence=[],bone=[],finish=[];
  const point=new T.Vector3(),local=new T.Vector3();
  const buf=new T.Vector3(),perp=new T.Vector3();
  const axis=new T.Vector3(0,c,s);
  function surface(t,h,dist){
    const a=sin(t),b=cos(t);
    perp.set(a,-s*b,c*b);
    local.set(0,.466,.078).addScaledVector(axis,h-.0031*b);
    let l=.051,r=.173;
    for(let i=0;i<11;i++){
      const m=(l+r)*.5;
      buf.copy(local).addScaledVector(perp,m);
      if(sample(buf)<0)l=m;else r=m;
    }
    point.copy(local).addScaledVector(perp,l);
    sample(point,bone,influence);
    point.addScaledVector(perp,dist);
  }
  function corner(t,h,d,col,k=1,metal=0){
    const id=p.length/3;
    surface(t,h,d);
    p.push(point.x,point.y,point.z);
    const weather=k*(.818+.286*rand()+.041*sin(41*t+3*h));
    rgb.push(col[0]*weather,col[1]*weather,col[2]*weather);
    finish.push(metal);
    return id;
  }
  function quad(a,b,c,d){indices.push(a,b,c,c,d,a)}
  const cross=[[-17,-2],[-17,2],[-16,4.2],[-14.8,5.4],[-13,4.7],[-9,3.6],[0,3.7],[9,3.6],[13,4.7],[14.8,5.4],[16,4.2],[17,2],[17,-2]];
  for(let i=0;i<=120;i++){
    const t=(i/120-.5)*TAU;
    const age=.93+.15*sin(11*t)+.062*sin(34*t);
    for(let j=0;j<cross.length;j++){
      const [h,w]=cross[j];
      const a=corner(t,h*.001,w*.001,leather,age*(w<2.1?.433:w>4?.711:1.));
      if(i&&j)quad(a-cross.length-1,a-1,a,a-cross.length);
    }
  }
  for(let i=0;i<62;i++){
    const start=TAU*i/62;
    for(const h of [-.0106,.0106]){
      for(let j=0;j<=3;j++){
        const t=start+j*.024;
        const d=.00421+.0012*sin(j*1.047);
        const a=corner(t,h-.00081,d,thread,.814);
        corner(t,h+.00081,d,thread,1.05);
        if(j)quad(a-2,a,a+1,a-1);
      }
    }
  }
  // Rolled oxidised slide on the visible side. A tubular frame catches
  // the sun at the corners as the neck changes direction.
  function bar(t,h,end,k,radius,off){
    const along=Math.abs(end-t)*.097>Math.abs(k-h);
    for(let j=0;j<=7;j++){
      const a=t+(end-t)*j/7,b=h+(k-h)*j/7;
      for(let m=0;m<=8;m++){
        const q=TAU*m/8,v=cos(q)*radius;
        const z=off+sin(q)*radius;
        const idx=corner(a+(along?0:v/.099),b+(along?v:0),z,brass,.84+.11*sin(7*a),.56);
        if(j&&m)quad(idx-10,idx-9,idx,idx-1);
      }
    }
  }
  for(const h of [-.0171,.0171])bar(-1.39,h,-.917,h,.00218,.0074);
  for(const t of [-1.39,-1.16,-.917])bar(t,-.017,t,.017,.00227,.0074);
  bar(-1.16,.001,-.895,0,.00193,.01021);
  for(const t of [-.73,-.584,.71,.831,1.37]){
    for(let i=0;i<=13;i++){
      const a=i/13*TAU;
      for(let j=0;j<=3;j++){
        const r=.0051*sin(j*.522),d=.0042+.0037*cos(j*.522);
        const v=corner(t+sin(a)*r/.1,cos(a)*r,d,brass,1.-.11*j,.431);
        if(i&&j)quad(v-5,v-1,v,v-4);
      }
    }
  }
  const g=new T.BufferGeometry();
  for(const [name,data,n] of [['position',p,3],['color',rgb,3],['skinWeight',influence,4],['finish',finish,1]]){
    g.setAttribute(name,new T.Float32BufferAttribute(data,n));
  }
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bone,4));
  g.setIndex(indices);g.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.623,side:T.DoubleSide});
  mat.name='Oiled saddle leather and brass';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float finish; varying float polish;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npolish=finish;');
    shader.fragmentShader='varying float polish;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=polish;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.493*polish;');
  };
  const mesh=new T.SkinnedMesh(g,mat);
  mesh.name='Rolled leather collar';
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
  mesh.bind(source.skeleton,new T.Matrix4());
  mesh.boundingSphere=source.boundingSphere;
  group.add(mesh);
}
