import * as T from 'three';
import {TAU} from './math.js';

// One shared sample of the sky for the insects, swallows and scabious.
// Direct sunlight disappears before the wet surfaces have dried out.
export function daylight(){
  return {keyDirection:{value:new T.Vector3(-.73,.74,-.31).normalize()},light:{value:new T.Vector4(1,0,0,0)},dew:{value:new T.Vector4()}};
}
export const skyShader=/* glsl */`
  uniform vec4 light,dew;
  uniform vec3 keyDirection;
  vec3 wildSun(){
    return keyDirection;
  }
  vec3 wildTone(vec3 c){
    vec3 diffuse=mix(vec3(1.),vec3(.79,.948,1.22),light.y);
    vec3 direct=mix(vec3(1.),vec3(1.15,.85,.57),light.z);
    vec3 illumination=mix(.29*diffuse,direct,light.x);
    illumination+=light.w*vec3(.37,.43,.57)+dew.z*vec3(.09,.076,.055);
    return c*illumination;
  }
`;

// A single indexed surface per animal. The last three values at a point are
// local coordinates for its moving parts, interpreted by each vertex shader.
export function shell(){
  const p=[],rgb=[],part=[],index=[],tone=new T.Color();
  function dot(x,y,z,color,k=1,s=0,u=0,v=0){
    const i=p.length/3;
    p.push(x,y,z);
    tone.setHex(color);
    rgb.push(tone.r*k,tone.g*k,tone.b*k);
    part.push(s,u,v);
    return i;
  }
  function tri(a,b,c){index.push(a,b,c)}
  function quad(a,b,c,d){index.push(a,b,c,a,c,d)}
  function link(a,b,n){
    for(let j=0;j<n;j++){
      const l=(j+1)%n;
      quad(a+j,b+j,b+l,a+l);
    }
  }
  // A series of elliptical sections normal to the animal's longitudinal axis.
  function body(rows,z=0,n=10,tag=0){
    let base;
    for(const [x,y,h,w,back,belly=back] of rows){
      const start=p.length/3;
      for(let j=0;j<n;j++){
        const a=TAU*j/n,c=Math.cos(a);
        dot(x,y+h*c,z+w*Math.sin(a),c>-.12?back:belly,.88+.17*c,tag);
      }
      if(base!==undefined)link(base,start,n);
      base=start;
    }
  }
  // Parallel transport keeps the rings of a taper aligned around a bend.
  function stalk(rows,color,n=5,tag=0,along=false){
    const f=new T.Vector3(),side=new T.Vector3(),up=new T.Vector3();
    let base;
    for(let i=0;i<rows.length;i++){
      const a=rows[Math.max(0,i-1)],b=rows[Math.min(rows.length-1,i+1)];
      f.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
      if(!i)side.set(0,Math.abs(f.y)>.88?0:1,Math.abs(f.y)>.88?1:0);
      up.crossVectors(f,side).normalize();side.crossVectors(up,f);
      const [x,y,z,r,c=color,k=1]=rows[i],start=p.length/3;
      for(let j=0;j<n;j++){
        const s=TAU*j/n,u=r*Math.cos(s),v=r*Math.sin(s);
        dot(x+side.x*u+up.x*v,y+side.y*u+up.y*v,z+side.z*u+up.z*v,c,k,tag,along?i/(rows.length-1):0);
      }
      if(i)link(base,start,n);
      base=start;
    }
  }
  function geometry(){
    const g=new T.BufferGeometry();
    for(const [key,a] of [['position',p],['color',rgb],['part',part]])
      g.setAttribute(key,new T.Float32BufferAttribute(a,3));
    g.setIndex(index);
    return g;
  }
  return {dot,tri,quad,body,stalk,geometry};
}
