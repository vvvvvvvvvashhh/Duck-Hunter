import * as THREE from 'three';

// Two spill paths per row. A path follows up to sixteen actual cross sections
// of a leaf. Positions are local to the impact so half floats retain sub-mm
// precision, even at the ends of the wide bank. Normals occupy the right half.
const CAPACITY=4096, WIDTH=64;
const half=THREE.DataUtils.toHalfFloat;

export function addRunoff(rows,{p,n,w,uv,habit,bead}){
  const fixed=bead.length;
  const table=new Uint16Array(WIDTH*4*(CAPACITY/2));
  const meta=new Float32Array(4*(fixed+CAPACITY));
  const indices=new Uint16Array(40);
  const cx=new Float32Array(40),cy=new Float32Array(40),cz=new Float32Array(40);
  let seed=931173,total=0,tips=0;
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(const {g} of rows){
    const a=g.attributes;
    const P=a.position.array,N=a.normal.array,W=a.across.array;
    const U=a.plant.array,H=a.habit.array;
    for(let i=0;i<a.position.count && total<CAPACITY;){
      const across=(random()-.5)*1.29;
      let m=0,peak=0;
      do{
        const j=i++;
        // The undamaged apex collapses to just one vertex. Include it in
        // the runoff path so suspended drops hang from the actual point.
        if(U[4*j+2]===0 && U[4*j+3]===1 && (i===a.position.count || U[4*i+3]===0)){
          cx[m]=P[3*j];cy[m]=P[3*j+1];cz[m]=P[3*j+2];
          if(cy[m]>cy[peak])peak=m;
          indices[m++]=j;
          continue;
        }
        if(U[4*j+2]!==-1)continue;
        const fold=U[4*j+6]===0;
        const l=fold&&across>0?j+1:j;
        const f=fold?(across<0?1+across:across):.5+.5*across;
        cx[m]=P[3*l]+(P[3*l+3]-P[3*l])*f;
        cy[m]=P[3*l+1]+(P[3*l+4]-P[3*l+1])*f;
        cz[m]=P[3*l+2]+(P[3*l+5]-P[3*l+2])*f;
        if(cy[m]>cy[peak])peak=m;
        indices[m++]=j;
      }while(i<a.position.count && (U[4*i+3]!==0 || U[4*i+2]!==-1));
      if(peak<2 || cy[peak]<.289)continue;
      // An arching tip sheds water into free fall. On upright reeds, the
      // downhill route is the other way and feeds the lower leaf sheath.
      const tip=m-1-peak>=3 && cy[peak]-cy[m-1]>.043;
      const start=tip ? Math.max(peak,m-16):Math.max(2,peak-Math.floor(random()*2.45));
      let end=tip?m-1:Math.max(1,start-12);
      if(!tip)while(end<start-2 && cy[end]<.231)end++;
      const steps=Math.abs(end-start);
      const j=indices[start],id=j*4,sky=W[id+3]/32767;
      if(steps<2 || cy[start]-cy[end]<.041 || random()>(tip ? .92:.348+.524*sky))continue;

      const x0=U[id],z0=U[id+1];
      const col=(total&1)*16,row=total>>1;
      let distance=0;
      for(let k=0;k<=steps;k++){
        const l=start+(tip?k:-k);
        const s=(row*WIDTH+col+k)*4;
        const index=indices[l];
        table[s]=half(cx[l]-cx[start]);
        table[s+1]=half(cy[l]-cy[start]);
        table[s+2]=half(cz[l]-cz[start]);
        table[s+3]=half(U[index*4+3]);
        for(let c=0;c<3;c++)table[s+128+c]=half(N[index*3+c]/32767);
        if(k>0){
          const prev=l+(tip?-1:1);
          distance+=Math.hypot(cx[l]-cx[prev],cy[l]-cy[prev],cz[l]-cz[prev]);
        }
      }
      const duration=Math.min(.682,Math.max(.217,.138+distance*1.68-.448*(cy[start]-cy[end])+.067*random()));
      const k=4*(fixed+total);
      meta[k]=(col+.5)/WIDTH;
      meta[k+1]=row+.5;
      meta[k+2]=steps/WIDTH;
      meta[k+3]=tip ? -duration:duration;
      p.push(cx[start],cy[start],cz[start]);
      for(let c=0;c<3;c++)n.push(N[j*3+c]);
      for(let c=0;c<4;c++){
        w.push(W[id+c]);
        habit.push(H[id+c]);
      }
      uv.push(x0,z0,across,U[id+3]);
      bead.push(.00168+.00223*random()+.00153*random()**5);
      total++;
      if(tip)tips++;
    }
  }
  const height=Math.max(1,Math.ceil(total*.5));
  const flow=meta.slice(0,4*bead.length);
  for(let k=4*fixed+1;k<flow.length;k+=4)flow[k]/=height;
  const texture=new THREE.DataTexture(table.slice(0,WIDTH*height*4),WIDTH,height,
    THREE.RGBAFormat,THREE.HalfFloatType);
  texture.name='Leaf runoff paths';
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {texture,flow,fixed,tips};
}
