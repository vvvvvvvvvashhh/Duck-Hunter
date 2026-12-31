import * as T from 'three';

const {abs,exp,max,min}=Math;
const sat=(a,b,x)=>{
  const t=max(0,min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};
const lip=(y,z)=>sat(-69,-105,y)*sat(95,154,z);

// The upper lip folds over the back of the bird. The whisker pads spread
// over the broadest part and gather together again at the corners.
function shift(out,x,y,z,weight=lip(y,z)){
  const a=abs(x),side=x<0?-1:1;
  const wing=sat(4,26,a),cheek=sat(19,36,a);
  const crease=sat(75,105,-y);
  const lobe=exp(-((a-24)**2/243+(y+96)**2/368));
  const low=sat(-101,-118,y);
  const seam=sat(-78,-101,y)*(1-sat(2,26,a));
  const curl=sat(-81,-107,y)*(1-sat(28,44,a));
  const offset=side*wing*sat(-73,-107,y);
  return out.set(
    side*(4.61-3.19*crease+1.56*lobe)*sat(2,19,a)+2.52*curl,
    -4.97+.17*wing+2.76*cheek+4.86*(1-crease)+4.41*low-9.62*seam+2.32*offset,
    7.21+8.71*wing+5.79*cheek-5.61*crease+2.89*lobe+1.91*low+14.11*seam-3.21*offset
  ).multiplyScalar(weight);
}

// Support the keel with the lip and pull the loose skin in under it.
// Compute the compression in head space, away from the contact line,
// then return to jaw space to keep the joint free to open and close.
export function cupMandible(hinge){
  const pieces=[];
  const c=Math.cos(gripAngle),s=Math.sin(gripAngle);
  hinge.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const g=mesh.geometry,p=g.attributes.position,colour=g.attributes.color;
    const delta=new Float32Array(3*p.count);
    const shade=colour&&mesh.name!=='Lower lip'?new Float32Array(3*p.count):null;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const curl=sat(133,173,z)*sat(-134,-106,y)*(1-.31*sat(17,35,abs(x)));
      const pad=sat(143,172,z)*sat(-95,-114,y);
      const roll=12.96*curl,reach=9.52*curl+5.21*pad;
      const h=(y+78+roll)*1.049,d=(z-58+reach)*1.237;
      const drop=max(0,s*d-c*h-85),tip=max(0,c*d+s*h-71);
      const lift=.653*drop*drop/(drop+13);
      const tuck=.464*tip*tip/(tip+7)+.189*drop;
      const cheek=exp(-((z-97)**2/1631))*sat(-91,-121,y);
      delta[3*i]=x*(.115*cheek-.057*curl-.13*pad);
      delta[3*i+1]=roll+(c*lift-s*tuck)/1.049;
      delta[3*i+2]=reach-(s*lift+c*tuck)/1.237;
      if(shade){
        const cover=(.51+.24*sat(-126,-102,y))*sat(58,121,z);
        shade[3*i]=-cover*colour.getX(i);
        shade[3*i+1]=-cover*colour.getY(i);
        shade[3*i+2]=-cover*colour.getZ(i);
      }
    }
    g.morphAttributes.position=[new T.BufferAttribute(delta,3)];
    if(shade)g.morphAttributes.color=[new T.BufferAttribute(shade,3)];
    g.morphTargetsRelative=true;
    if(g.index){
      const n=g.attributes.normal,base=n.array.slice(),v=p.array.slice();
      for(let i=0;i<delta.length;i++)p.array[i]+=delta[i];
      g.computeVertexNormals();
      const bend=n.array.slice();
      for(let i=0;i<bend.length;i++)bend[i]-=base[i];
      g.morphAttributes.normal=[new T.BufferAttribute(bend,3)];
      p.array.set(v);n.array.set(base);
    }
    mesh.updateMorphTargets();
    pieces.push(mesh);
  });
  return pressure=>{for(const mesh of pieces)mesh.morphTargetInfluences[0]=pressure};
}

// Bake the local Jacobian once. Skin, individual hair and whisker normals
// have different orientations, so a single normal taken from the underlying
// face would flatten the edge of a rolled lip.
export function bindBite(geometry){
  const {position:p,normal:n}=geometry.attributes;
  const delta=new Int8Array(3*p.count),bent=new Int8Array(3*p.count);
  const v=new T.Vector3(),b=new T.Vector3(),normal=new T.Vector3();
  const u=new T.Vector3(),w=new T.Vector3(),r=new T.Vector3(),a=new T.Vector3();
  const h=.25;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y>-68||z<94)continue;
    shift(v,x,y,z);
    shift(u,x+h,y,z).sub(shift(b,x-h,y,z)).multiplyScalar(.5/h);
    shift(w,x,y+h,z).sub(shift(b,x,y-h,z)).multiplyScalar(.5/h);
    shift(r,x,y,z+h).sub(shift(b,x,y,z-h)).multiplyScalar(.5/h);
    u.x++;w.y++;r.z++;
    normal.fromBufferAttribute(n,i);
    a.crossVectors(w,r).multiplyScalar(normal.x)
      .addScaledVector(b.crossVectors(r,u),normal.y)
      .addScaledVector(b.crossVectors(u,w),normal.z).normalize().sub(normal);
    for(let j=0;j<3;j++){
      delta[3*i+j]=Math.round(4*v.getComponent(j));
      bent[3*i+j]=Math.round(63*a.getComponent(j));
    }
  }
  geometry.setAttribute('dogShift',new T.BufferAttribute(delta,3,true));
  geometry.setAttribute('dogBend',new T.BufferAttribute(bent,3,true));
}

const motion=new T.Vector3();
export function followFace(p,w,face) {
  const side=p.x<0?-1:1,fold=w.x*(side<0?face.x:face.y),corner=w.z*face.w;
  if(w.y>0&&face.z>0)p.addScaledVector(shift(motion,p.x,p.y,p.z,w.y),face.z);
  p.x+=side*(-1.58*fold+2.95*corner);
  p.y+=6.34*fold+10.18*corner;
  p.z+=.81*fold-6.82*corner;
}

export const gripAngle=.613;
export function articulate(hinge,opening,load){
  hinge.rotation.x=opening;
  // At rest the lower lip sits just inside the overhanging flews.
  // Finish its forward travel before the bird comes into full contact.
  const rest=1-sat(0,.82,load);
  hinge.position.z=58+12.6*load-8.64*rest;
  hinge.position.y=-78-2.14*rest;
  hinge.scale.set(1+.133*load,1+.049*load,1+.237*load);
}

// Rasterise the opposing surfaces of the closed grip in the head's XZ
// plane. A texel spans one sculpting unit. A pair of height fields keeps
// the seams of the two jaws separate even in the shadow below the muzzle.
// This small map is baked once from the actual pose of the dog, including
// the asymmetric roll of the upper lip and the cupped lower pad.
export function jawImprint(head,hinge){
  const n=168,count=n*n,data=new Uint8Array(count*4);
  const top=new Float32Array(count),bottom=new Float32Array(count).fill(255);
  const v=new T.Vector3(),delta=new T.Vector3();
  const hingeSpace=new T.Vector3(0,78,-58);
  function raster(mesh,upper){
    const g=mesh.geometry,{position:p,dogShift:shift}=g.attributes;
    const index=g.index.array,verts=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);
      if(upper)v.addScaledVector(delta.fromBufferAttribute(shift,i),31.75);
      else v.add(delta.fromBufferAttribute(g.morphAttributes.position[0],i))
        .add(hingeSpace).multiply(hinge.scale).applyEuler(hinge.rotation).add(hinge.position);
      verts[3*i]=v.x+n/2-.5;verts[3*i+1]=v.z-58.5;verts[3*i+2]=-v.y;
    }
    for(let i=0;i<index.length;i+=3){
      const a=3*index[i],b=3*index[i+1],c=3*index[i+2];
      const x=verts[a],y=verts[a+1],h=verts[a+2];
      const x0=max(0,Math.ceil(min(x,verts[b],verts[c]))),x1=min(n-1,Math.floor(max(x,verts[b],verts[c])));
      const y0=max(0,Math.ceil(min(y,verts[b+1],verts[c+1]))),y1=min(n-1,Math.floor(max(y,verts[b+1],verts[c+1])));
      if(x0>x1||y0>y1)continue;
      const dx=verts[b]-x,dy=verts[b+1]-y,ex=verts[c]-x,ey=verts[c+1]-y;
      const det=dx*ey-ex*dy;
      if(abs(det)<1e-7)continue;
      for(let k=y0;k<=y1;k++)for(let j=x0;j<=x1;j++){
        const u=((j-x)*ey-(k-y)*ex)/det,w=((k-y)*dx-(j-x)*dy)/det;
        if(u<0||w<0||u+w>1)continue;
        const px=k*n+j,z=h*(1-u-w)+u*verts[b+2]+w*verts[c+2];
        if(upper)top[px]=max(top[px],z);
        else bottom[px]=min(bottom[px],z);
      }
    }
  }
  articulate(hinge,gripAngle+.004,1);
  raster(head.getObjectByName('Skull and flews'),true);
  raster(hinge.getObjectByName('Chin'),false);
  raster(hinge.getObjectByName('Lower lip'),false);
  articulate(hinge,0,0);
  for(let i=0;i<count;i++){
    data[4*i+2]=top[i]>67?255:0;
    data[4*i+3]=bottom[i]<239?255:0;
  }
  // Extend the edge by a descending ramp. This creates a small penumbra
  // on the raised outer fringe without compressing any exposed feathers.
  const relax=(i,j)=>{
    top[i]=max(top[i],top[j]-1.27);
    bottom[i]=min(bottom[i],bottom[j]+1.27);
  };
  for(let i=0;i<count;i++){
    if(i%n)relax(i,i-1);
    if(i>=n)relax(i,i-n);
  }
  for(let i=count-1;i>=0;i--){
    if(i%n!==n-1)relax(i,i+1);
    if(i<count-n)relax(i,i+n);
    data[4*i]=Math.round(top[i]);data[4*i+1]=Math.round(bottom[i]);
  }
  const texture=new T.DataTexture(data,n,n,T.RGBAFormat);
  texture.name='Birch • grip relief';
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
