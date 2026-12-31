import * as T from 'three';
import {ramp} from './math.js';

// Cache a sparse sampling of the actual wing surfaces in rest space.
// A sample well inside the shot circle is a positive witness. The absence
// of a sample says nothing: the fine test still draws the exact silhouette
// for grazes, gaps between feathers and extreme tips.
export function wingSurface(group){
  const mesh=group.children[0],g=mesh.geometry;
  const {position,info,uv}=g.attributes;
  const u=mesh.material.uniforms;
  const marks=[],used=new Set();
  const [offset,length]=g.userData.levels[0];
  for(let j=offset;j<length+offset;j++){
    const i=g.index.array[j];
    const type=info.getX(i);
    if(type<1.5||type>3.5)continue;
    const x=position.getX(i)*1000,y=position.getY(i)*1000,z=position.getZ(i)*1000;
    const d=Math.abs(z);
    if(x>108||d<59||d>464)continue;
    const cell=Math.floor(x/13)+Math.floor(y/22)*256+Math.floor(z/12)*32768;
    if(used.has(cell))continue;
    used.add(cell);
    const e=ramp(109,190,d),w=ramp(221,295,d),p=ramp(300,384,d);
    const a=ramp(268,463,d);
    const end=type<=2.5?uv.getY(i)**2*(1-ramp(1.2,3,Math.abs(info.getW(i)))):0;
    const k=d<190?0:d<295?1:2;
    const t=k===0?e:k===1?w:p;
    marks.push(x,y,z,k+(z>0?4:0),t,a*(x-6),a*a*.52+end*(.49+a*.58)*(.53-.0026*x),
      end*uv.getX(i)*a*10,end*a*(info.getZ(i)-.5));
  }
  const values=new Float32Array(marks);
  const view=new T.Matrix4(),projection=new T.Matrix4();
  const a=new T.Vector3(),b=new T.Vector3();
  return function inside(camera,x,y,aspect,radius){
    const rig=u.rig.value,flow=u.flow.value;
    view.multiplyMatrices(camera.matrixWorldInverse,group.matrixWorld);
    projection.multiplyMatrices(camera.projectionMatrix,view);
    const scale=u.hen.value?.000946:.001;
    const max=radius*radius*.449;
    for(let j=0;j<values.length;j+=9){
      const z=values[j+2],k=values[j+3],f=flow[+(z>0)];
      const px=values[j]+f.y*values[j+5];
      const py=values[j+1]+f.x*values[j+6]+f.z*values[j+7]+f.w*values[j+8];
      a.set(px,py,z).applyMatrix4(rig[k]);
      b.set(px,py,z).applyMatrix4(rig[k+1]);
      a.lerp(b,values[j+4]).multiplyScalar(scale).applyMatrix4(projection);
      const dx=aspect*(.5+.5*a.x-x),dy=.5-.5*a.y-y;
      if(dx*dx+dy*dy<max)return true;
    }
    return false;
  };
}
