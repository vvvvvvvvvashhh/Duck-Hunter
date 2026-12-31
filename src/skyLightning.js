import * as T from 'three';
import {random} from './math.js';

// Three strikes to earth and one long, lateral discharge inside the shelf.
// Store only the paths of the fine leaders. Their illumination is integrated
// through the cloud around the active source when a discharge occurs.
export function boltTexture(){
  const n=704,data=new Uint8Array(n*n*4),profiles=[];
  for(let side=0;side<4;side++){
    const r=random(1553+side*3107);
    function line(ax,ay,bx,by,width,light){
      const dx=bx-ax,dy=by-ay;
      const d=1/Math.max(.0001,dx*dx+dy*dy);
      const pad=width+1;
      const left=Math.max(0,Math.floor(Math.min(ax,bx)-pad));
      const right=Math.min(n-1,Math.ceil(Math.max(ax,bx)+pad));
      const bottom=Math.max(0,Math.floor(Math.min(ay,by)-pad));
      const top=Math.min(n-1,Math.ceil(Math.max(ay,by)+pad));
      for(let y=bottom;y<=top;y++)for(let x=left;x<=right;x++){
        const u=x-ax,v=y-ay,f=Math.max(0,Math.min(1,(u*dx+v*dy)*d));
        const dist=Math.sqrt((u-f*dx)**2+(v-f*dy)**2);
        const level=light*255*Math.min(1,width+.66-dist);
        const at=(y*n+x)*4+side;
        if(level>data[at])data[at]=level;
      }
    }
    function leader(ax,ay,bx,by,width,light,branch,iterations){
      const dx=bx-ax,dy=by-ay;
      if(iterations===0){
        line(ax,ay,bx,by,width,light);
        return;
      }
      const t=.39+.22*r(),drift=(r()-.5)*(.347+.047*iterations);
      const x=ax+t*dx+drift*dy,y=ay+t*dy-drift*dx;
      leader(ax,ay,x,y,width,light,branch,iterations-1);
      leader(x,y,bx,by,width*.971,light*(branch>0?.92:.995),branch,iterations-1);
      if(branch>=2||iterations<3||iterations>7||r()>.397)return;
      const a=(r()>.48?1:-1)*(.32+.74*r());
      const k=.42+.66*r();
      const u=(dx*Math.cos(a)-dy*Math.sin(a))*k;
      const v=(dy*Math.cos(a)+dx*Math.sin(a))*k;
      leader(x,y,x+u,y+v,width*.59,light*(.41+.39*r()),branch+1,iterations-1);
    }
    const x=(.51+.03*r())*n;
    const end=[.439,.613,.49,.573][side];
    if(side===2){
      leader(.49*n,.563*n,.076*n,.483*n,1.13,.97,0,8);
      leader(.49*n,.563*n,.873*n,.691*n,1.24,.89,0,8);
      leader(.49*n,.563*n,.371*n,.812*n,.92,.81,1,7);
      leader(.49*n,.563*n,.762*n,.318*n,.71,.63,1,7);
    }else{
      leader(x,.907*n,end*n,.003*n,side===3?1.36:1.73,1,0,8);
      leader(x,.907*n,.16*n,.726*n,.95,.76,1,7);
      leader(x,.907*n,.89*n,.83*n,1.07,.71,1,7);
    }
    // Locate the bright trunk inside the cloud, independent of which way
    // a fork bent. Use its centroid to anchor the broader sheet lightning.
    let weighted=0,total=0;
    for(let j=Math.floor(.55*n);j<.78*n;j++)for(let i=0;i<n;i++){
      const w=data[4*(j*n+i)+side]**2;
      weighted+=w*(i/n-.5);total+=w;
    }
    profiles.push({
      offset:weighted/Math.max(1,total),end:end-.5,base:side===2?.078:0,
      width:[.229,.261,.499,.178][side],height:[.289,.267,.273,.228][side],
      channel:new T.Vector4(0,0,0,0).setComponent(side,1)
    });
  }
  const tex=new T.DataTexture(data,n,n,T.RGBAFormat);
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return {texture:tex,profiles};
}
