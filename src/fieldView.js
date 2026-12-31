import {clamp} from './math.js';

// Project the four corners of the actual (possibly cropped) lens back
// into the angular bounds of the field. Account for translation both
// at the front of a particular layer and at infinity.
export function visibleField(camera,front){
  if(!camera.isPerspectiveCamera)return [-2,2,-2,2];
  const p=camera.projectionMatrix.elements,w=camera.matrixWorld.elements;
  let left=2,right=-2,bottom=2,top=-2;
  for(let i=0;i<4;i++){
    const h=(p[8]+(i&1?1:-1))/p[0],v=(p[9]+(i&2?1:-1))/p[5];
    const inv=1/(w[10]-h*w[2]-v*w[6]);
    const slope=(h*w[0]+v*w[4]-w[8])*inv;
    const elevation=(h*w[1]+v*w[5]-w[9])*inv;
    // Bound the entire crop in (x/depth, (y-1.12)/depth) space. Translation
    // varies linearly in inverse depth, so both ends suffice.
    // Heights share a reference near eye level to keep this
    // conservative interval narrow during off-centre zooms.
    const y=elevation+(w[13]-1.12+w[14]*elevation)/front;
    bottom=Math.min(bottom,elevation,y);
    top=Math.max(top,elevation,y);
    const near=slope+(w[12]+w[14]*slope)/front;
    left=Math.min(left,slope,near);
    right=Math.max(right,slope,near);
  }
  return [left,right,bottom,top];
}

// Sort opaque triangles only once. Every triangle that intersects the
// crop is retained, even where its other vertices lie in adjacent bins.
export function fieldTriangles(mesh,front,sway=0){
  const g=mesh.geometry,v=g.attributes.position,idx=g.index.array;
  const n=240,box=1.24;
  let low=0,high=0;
  // Include canopy heave, the hoof trail and the buried feet of both
  // hedges. The roots never cross a depth of zero.
  for(let i=0;i<v.count;i++){
    const d=-v.getZ(i),y=v.getY(i)-1.12;
    low=Math.min(low,(y-.46)/d);
    high=Math.max(high,(y+.46)/d);
  }
  const bucket=x=>clamp(Math.floor(n*(.5+x/(2*box))),0,n-1);
  const groups=Array.from({length:n},()=>[]);
  const far=new Uint16Array(n);
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2];
    const x=-v.getX(a)/v.getZ(a),y=-v.getX(b)/v.getZ(b),z=-v.getX(c)/v.getZ(c);
    const j=bucket(Math.min(x,y,z)-sway);
    groups[j].push(a,b,c);
    far[j]=Math.max(far[j],bucket(Math.max(x,y,z)+sway));
  }
  const head=new Uint32Array(n),tail=new Uint32Array(n+1);
  let start=0;
  for(let j=0;j<n;j++){
    idx.set(groups[j],tail[j]);
    tail[j+1]=tail[j]+groups[j].length;
    while(start<j&&far[start]<j)start++;
    head[j]=tail[start];
  }
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    const [a,b,down,up]=visibleField(camera,front);
    if(down>high||up<low){g.setDrawRange(0,0);return}
    const begin=head[bucket(a)],end=tail[1+bucket(b)];
    g.setDrawRange(begin,end-begin);
  };
  return mesh;
}
