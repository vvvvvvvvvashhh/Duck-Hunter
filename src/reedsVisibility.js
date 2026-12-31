import * as THREE from 'three';

// Keep the original curve for close-ups. For the normal lens, a near-linear
// section can span two rings if BOTH edges and the normals stay within the
// tolerance. This leaves torn ends, tight bends and folded silhouettes intact.
function canSpan(P,N,U,a,b,c,width){
  const span=U[4*c+3]-U[4*a+3];
  if(span>.229 || U[4*b+3]>.935)return false;
  const t=(U[4*b+3]-U[4*a+3])/span;
  const maxError=.000492*Math.abs(P[b*3+2]);
  for(let k=0;k<width*3;k++){
    const u=3*a+k,v=3*b+k,w=3*c+k;
    if(Math.abs(P[v]-P[u]-t*(P[w]-P[u]))>maxError)return false;
    if(k<3 && Math.abs(N[v]-N[u]-t*(N[w]-N[u]))>1800)return false;
  }
  return true;
}

function prepare({g,visible}){
  const a=g.attributes,P=a.position.array,N=a.normal.array,U=a.plant.array;
  const original=g.index.array,indices=new Uint16Array(original.length*2);
  const heads=new Uint16Array(40);
  let cursor=0;
  const tufts=visible.map(([enters,end,first,last,x,z])=>{
    const start=cursor;
    cursor=end;
    const bounds=new THREE.Box3();
    for(let k=first*3;k<last*3;k+=3){
      const X=P[k],Y=P[k+1],Z=P[k+2];
      bounds.min.x=Math.min(bounds.min.x,X);
      bounds.min.z=Math.min(bounds.min.z,Z);
      bounds.max.x=Math.max(bounds.max.x,X);
      bounds.max.z=Math.max(bounds.max.z,Z);
      bounds.max.y=Math.max(bounds.max.y,Y);
    }
    bounds.min.y=-.15;
    return {enters,start,end,first,last,x,z,bounds,lo:0,hi:0};
  });
  // A shifted portrait or tracking shot needs a single contiguous interval.
  // Reorder only face references. Plant attributes retain their natural runs.
  tufts.sort((a,b)=>a.x/-a.z-b.x/-b.z);
  let fine=0,low=original.length;
  for(const tile of tufts){
    const chunk=original.subarray(tile.start,tile.end);
    indices.set(chunk,fine);
    tile.start=fine;fine+=chunk.length;tile.end=fine;
    tile.lo=low;
    let i=tile.first;
    while(i<tile.last){
      let n=0;
      do{
        if(U[4*i+2]===-1)heads[n++]=i;
        i++;
      }while(i<tile.last && (U[4*i+3]!==0 || U[4*i+2]!==-1));
      const width=heads[1]-heads[0];
      const tip=U[4*(i-1)+2]===0;
      if(tip)heads[n++]=i-1;
      let b=heads[0];
      for(let j=1;j<n;j++){
        const first=b;
        if(j+1<n-(tip?1:0) && canSpan(P,N,U,first,heads[j],heads[j+1],width))j++;
        b=heads[j];
        const point=tip && j===n-1;
        indices[low++]=first;indices[low++]=first+1;indices[low++]=b;
        if(!point){
          indices[low++]=b;indices[low++]=first+1;indices[low++]=b+1;
        }
        if(width===3){
          indices[low++]=first+1;indices[low++]=first+2;indices[low++]=point?b:b+1;
          if(!point){
            indices[low++]=b+1;indices[low++]=first+2;indices[low++]=b+2;
          }
        }
      }
    }
    tile.hi=low;
  }
  g.setIndex(new THREE.BufferAttribute(indices.slice(0,low),1));
  g.setDrawRange(0,fine);
  g.userData.full=fine;
  g.userData.reduced=low-fine;
  const area=new THREE.Box3();
  for(const tile of tufts)area.union(tile.bounds);
  area.min.x-=1.24;area.max.x+=1.24;
  area.min.z-=1.14;area.max.z+=1.14;
  area.max.y+=.24;
  return {g,tufts,area};
}

export function createReedView(rows,group,uniforms,wake,impacts,span){
  const prepared=rows.map(prepare);
  const frame=new THREE.Frustum(),matrix=new THREE.Matrix4();
  const viewport=new THREE.Vector4();
  let last=-1,coarse=true,dx=0,dz=0,moving=false,dogOn=false;
  const dog=uniforms.uDog.value;

  // The tiles are sorted across the lens. Only test toward the centre from
  // the two edges, and compute dynamic margins just for grazing tiles.
  function outside(tuft,plane){
    const {x,z,bounds}=tuft,n=plane.normal;
    const h=bounds.max.y;
    const distance=plane.constant+n.x*(n.x>0?bounds.max.x:bounds.min.x)
      +n.z*(n.z>0?bounds.max.z:bounds.min.z)+n.y*(n.y>0?h+.24:-.15);
    if(distance>=0)return false;
    const ax=Math.abs(n.x),az=Math.abs(n.z);
    const close=dogOn&&Math.abs(x-dog.x*z/dog.y)<1.05&&Math.abs(z-dog.y)<1.69;
    const reach=distance+.039*(ax+az)+(close ? .47*ax+.37*az:0);
    if(reach+h*(dx*ax+dz*az)>=0)return false;
    if(reach+.825*h*(ax+az)<0)return true;
    if(moving&&wake.covers(x,z))return false;
    for(let j=0;j<impacts.length;j++){
      if(Math.abs(impacts[j].x-x)<.61 && Math.abs(impacts[j].z-z)<.823)return false;
    }
    return true;
  }

  function apply(renderer,scene,camera){
    // Macro inspection may render a single selected blade outside the bank.
    if(this.parent!==group || last===renderer.info.render.frame)return;
    last=renderer.info.render.frame;
    span.frame=last;span.min=Infinity;span.max=-Infinity;
    const p=camera.projectionMatrix;
    matrix.multiplyMatrices(p,camera.matrixWorldInverse);
    frame.setFromProjectionMatrix(matrix);
    const pixels=renderer.getCurrentViewport(viewport).w*p.elements[5]*.5;
    const zoom=camera.view?.enabled ? camera.view.fullWidth/camera.view.width : camera.zoom;
    // Keep the original shape for a close tracking shot on small displays
    // too. Separate switch points prevent flicker around the boundary.
    coarse=pixels<(coarse?1610:1470) && zoom<(coarse?1.398:1.292);
    const wind=uniforms.uWind.value;
    const sky=uniforms.uSky.value,storm=uniforms.uStorm.value;
    dx=.341*wind+.192*storm.x+.07*sky.z+.107*sky.w;
    dz=.184*wind+.082*storm.x+.07*sky.z+.043*sky.w;
    dogOn=dog.z>.001||Math.abs(dog.w)>.001||uniforms.uRoute.value.y>.001;
    moving=uniforms.uMoving.value>.5;
    const i=frame.planes[0].normal.x>0 ? 0:1;
    const left=frame.planes[i],right=frame.planes[1-i];
    for(const {g,tufts,area} of prepared){
      if(!frame.intersectsBox(area)){g.setDrawRange(0,0);continue;}
      let a=0,b=tufts.length-1;
      while(a<=b && outside(tufts[a],left))a++;
      while(b>=a && outside(tufts[b],right))b--;
      if(a>b){g.setDrawRange(0,0);continue;}
      const start=coarse?tufts[a].lo:tufts[a].start;
      const end=coarse?tufts[b].hi:tufts[b].end;
      g.setDrawRange(start,end-start);
      // Share the selected interval with droplets in the transparent pass.
      span.min=Math.min(span.min,tufts[a].x/-tufts[a].z-.042);
      span.max=Math.max(span.max,tufts[b].x/-tufts[b].z+.042);
    }
  }

  for(const o of group.children)if(o.name.startsWith('Sedge '))o.onBeforeRender=apply;
  // Supply a valid range before the first render, including in CPU tests.
  return aspect=>{
    last=-1;
    for(const {g,tufts} of prepared){
      let first=-1,end=0;
      for(const tuft of tufts)if(tuft.enters<=aspect){
        if(first<0)first=tuft.start;
        end=tuft.end;
      }
      g.setDrawRange(Math.max(0,first),first<0?0:end-first);
    }
  };
}
