// A few upright willowherbs in the gaps between the sedges. The stem and
// its paired leaves share one phase and one spring sample. A negative fold
// stores the height of the node so a leaf base always follows the stalk.
export function willowherb(buffers, first, x, z, height, seed, soil=-.012) {
  const {p,n,w,uv,habit,tri}=buffers;
  let next=first;
  const angle=seed*19.61,side=Math.cos(angle);
  const leanX=.114*side,leanZ=.082*Math.sin(angle);
  const arch=.056*Math.sin(3.18*angle);
  const stemX=u=>x+u*(leanX+u*arch);
  const stemY=u=>soil+height*u;
  const stemZ=u=>z+u*leanZ;
  function ribbon(node,azimuth,roll,tint){
    const shaft=node===0;
    const steps=shaft?12:7;
    const length=(.153+.052*tint)*(1.174-.72*node*node);
    const halfWidth=(.031+.012*seed)*(.87+.22*tint)*(1.28-.68*node);
    const ca=Math.cos(azimuth),sa=Math.sin(azimuth);
    const lift=.29+.874*node*node;
    const drop=.679-.394*node+.32*tint;
    const cx=stemX(node),cy=stemY(node),cz=stemZ(node);
    let prev=0;
    for(let j=0;j<=steps;j++){
      const u=j/steps;
      const r=shaft ? .0037-.0021*u : halfWidth*(.054*(1-u)+Math.sin(u*Math.PI)**.812*(1.16-.36*u));
      const px=shaft?stemX(u):cx+ca*u*length;
      const py=shaft?stemY(u):cy+(lift-drop*u)*u*length;
      const pz=shaft?stemZ(u):cz+sa*u*length;
      const slope=lift-2*drop*u,dy=1/Math.sqrt(1+slope*slope),dx=dy*slope;
      const twist=roll*(.34+.66*u)+.21*Math.sin(5*u+angle);
      const st=Math.sin(twist),ct=Math.cos(twist);
      const wx=shaft?1:-sa*ct-ca*dx*st,wy=shaft?0:dy*st,wz=shaft?0:ca*ct-sa*dx*st;
      const nx=shaft?0:-ca*dx*ct+sa*st,ny=shaft?0:dy*ct,nz=shaft?1:-sa*dx*ct-ca*st;
      const last=j===steps;
      const at=next;
      for(let edge=last?0:-1;edge<=(last?0:1);edge++) {
        const across=edge*r*(1+.076*Math.sin(j*2.4+angle+edge));
        const ridge=edge ? r*(shaft ? .84 : .27+.111*Math.sin(14*u+seed)) : 0;
        const i=next*3,k=next*4;
        p[i]=px+wx*across+nx*ridge;
        p[i+1]=py+wy*across+ny*ridge;
        p[i+2]=pz+wz*across+nz*ridge;
        n[i]=32767*nx;n[i+1]=32767*ny;n[i+2]=32767*nz;
        w[k]=32767*wx;w[k+1]=32767*wy;w[k+2]=32767*wz;
        uv[k]=x;uv[k+1]=z;uv[k+2]=edge;uv[k+3]=u;
        habit[k]=-32767*(.24+.69*tint);
        habit[k+1]=23500*(shaft ? .49 : -.204+.17*tint);
        habit[k+2]=32767*seed;
        habit[k+3]=32767*(shaft ? .86 : -node);
        next++;
      }
      if(j>0){
        tri(prev,prev+1,at);
        if(!last)tri(at,prev+1,at+1);
        tri(prev+1,prev+2,last?at:at+1);
        if(!last)tri(at+1,prev+2,at+2);
      }
      prev=at;
    }
  }
  ribbon(0,0,0,seed);
  for(let node=5;node<=11;node+=2){
    for(const sign of [0,1]){
      const facing=angle+node*.76+sign*3.076;
      const roll=.624*Math.sin(seed*31.7+2.1*node+.41*sign)-.233*Math.cos(facing);
      ribbon(node/12,facing,roll,.49+.39*Math.sin(node*1.78+seed*11.73+sign));
    }
  }
  return next;
}
