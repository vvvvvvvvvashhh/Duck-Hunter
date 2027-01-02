import * as THREE from 'three';
import {trackAt} from './reedsSoil.js';
import {upland} from './fieldSlope.js';

// A shallow elastic bed shared by all the stems. Each cell stores the two
// components of lean and a third spring for the weight of a passing body.
// Run the stencil only over the corridor used by the dog, plus a margin.
const WIDTH=224, HEIGHT=64, GRID=17.5, X0=-6.4, Z0=-6.62;
const CELLS=WIDTH*HEIGHT;
const clamp=x=>x<0 ? 0 : x>1 ? 1 : x;
const half=THREE.DataUtils.toHalfFloat;

export function createReedWake() {
  const values=new Uint16Array(CELLS*4);
  // Keep the same half-float texture on both paths. A native FP16 view
  // writes straight to its upload buffer without four JS conversions per cell.
  const native=typeof Float16Array==='function'?new Float16Array(values.buffer):null;
  const texture=new THREE.DataTexture(values,WIDTH,HEIGHT,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.name='Bent stems';
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  const uv=new THREE.Vector4(-X0,-Z0,GRID/WIDTH,GRID/HEIGHT);
  // Store the start and end of each shake at half spatial resolution.
  // Once a patch settles the GPU can regrow its beads without CPU work.
  const dates=new Float32Array(CELLS/2).fill(-10);
  const release=new THREE.DataTexture(dates,WIDTH/2,HEIGHT/2,THREE.RGFormat,THREE.FloatType);
  release.name='Water shed from reeds';
  release.needsUpdate=true;
  let lastRelease=-10;
  function stamp(i,t){
    if(t-dates[i+1]<.04)return;
    if(t-dates[i+1]>1.43)dates[i]=t;
    dates[i+1]=lastRelease=t;
  }
  function shed(px,pz,power,t){
    if(t<0 || power<.16)return;
    const cx=(px-X0)*GRID*.5,cz=(pz-Z0)*GRID*.5;
    const r=1.4+2.96*power;
    for(let j=Math.max(0,Math.floor(cz-1.26*r));j<Math.min(HEIGHT/2,cz+1.26*r);j++){
      const dz=(j+.5-cz)/1.26;
      for(let i=Math.max(0,Math.floor(cx-r));i<Math.min(WIDTH/2,cx+r);i++){
        const dx=i+.5-cx;
        if(dx*dx+dz*dz<r*r)stamp(j*WIDTH+2*i,t);
      }
    }
    if(lastRelease===t)release.needsUpdate=true;
  }
  const array=()=>new Float32Array(CELLS);
  const x=array(),z=array(),p=array(),vx=array(),vz=array(),vp=array();
  let left=WIDTH,right=0,low=HEIGHT,high=0;
  let lastTime=-1,remaining=0;
  // Stamps use the real joints, in world coordinates. The same wake also
  // moves the lower foliage. No impact is emitted just because the dog
  // acquired an object or crossed a particular height.
  const forceX=array(),forceZ=array(),forceDown=array(),contactForce=array();
  const centers=new Float32Array(20*2);
  const previous=new Uint8Array(20);
  let outstanding=0;
  function stampBody(j,point,radius,pressure,push,parting,reach,dx,dz,dt){
    const a=point.x,b=point.z,x0=(a-X0)*GRID,z0=(b-Z0)*GRID;
    const inv=1/(GRID*radius),range=1/inv;
    const l=Math.max(1,Math.floor(x0-range)),r=Math.min(WIDTH-2,Math.ceil(x0+range));
    const m=Math.max(1,Math.floor(z0-range)),n=Math.min(HEIGHT-2,Math.ceil(z0+range));
    const gain=previous[j]?1/Math.max(1/60,dt):0;
    const tx=(a-centers[j*2])*gain,tz=(b-centers[j*2+1])*gain;
    previous[j]=1;
    centers[j*2]=a;centers[j*2+1]=b;
    const v=1/Math.sqrt(1.+tx*tx+tz*tz);
    const tilt=push*tx*v,drift=push*tz*v;
    // Don't let a tail high above the worn run flatten the short turf.
    const height=.738-.597*trackAt(a,-b);
    const touch=clamp((upland(a,-b)+height+reach-point.y)*8.4);
    if(touch<.01||l>r||m>n)return;
    left=Math.min(left,l-1);right=Math.max(right,r+1);
    low=Math.min(low,m-1);high=Math.max(high,n+1);
    left=Math.max(1,left);right=Math.min(WIDTH-2,right);
    low=Math.max(1,low);high=Math.min(HEIGHT-2,high);
    for(let k=m;k<=n;k++){
      const qz=(k+.5-z0)*inv;
      for(let i=l;i<=r;i++){
        const qx=(i+.5-x0)*inv,rr=qx*qx+qz*qz;
        if(rr>=1.)continue;
        const f=touch*(1.-rr)*(1.-rr);
        const q=k*WIDTH+i;
        const side=qx*dz-qz*dx;
        const force=parting*side/(.171+Math.abs(side));
        const slip=.48*parting;
        forceX[q]+=f*(tilt+force*dz+slip*qx);
        forceZ[q]+=f*(drift-force*dx+slip*qz);
        forceDown[q]+=f*pressure;
        contactForce[q]+=f;
      }
    }
    outstanding=1.;
  }
  const halfway=new THREE.Vector3();
  function loadBed(body,dt,carry,run,held,second){
    forceX.fill(0);forceZ.fill(0);forceDown.fill(0);contactForce.fill(0);
    outstanding=0;
    if(!body)return;
    const dx=Math.sin(body.heading),dz=Math.cos(body.heading);
    const shy=body.shy||0,impulse=.189+.274*run;
    for(const l of body.legs){
      stampBody(l.i,l.sole,.098+(l.i===0?.126*shy:0),.97*(1-l.lift),.148,.21+.67*shy,.031,dx,dz,dt);
      stampBody(4+l.i,l.joint,.135,.293,.26,.32,.052,dx,dz,dt);
    }
    stampBody(8,body.withers,.349,.421+.204*carry,impulse,.733,.172,dx,dz,dt);
    stampBody(9,body.hips,.312,.321,.263,.507,.133,dx,dz,dt);
    stampBody(10,halfway.lerpVectors(body.withers,body.hips,.47),.256,.629,.209,.486,.147,dx,dz,dt);
    stampBody(11,body.head,.278,.38,.386,.488,.159,dx,dz,dt);
    // A leaning blade makes contact at its tip first. Carry this pressure
    // back to the roots, then let the shoulder take over the same stems.
    const nose=body.nose;
    if(nose){
      const a=nose.x-body.head.x,b=nose.z-body.head.z;
      const len=Math.max(.076,Math.hypot(a,b)),nx=a/len,nz=b/len;
      const vx=body.velocity.x,vz=body.velocity.z;
      const dtFront=.122/Math.sqrt(1.+.713*(vx*vx+vz*vz));
      halfway.set(nose.x+(.085+.047*shy)*nx+dtFront*vx,nose.y-.045,nose.z+(.085+.091*shy)*nz+dtFront*vz);
      stampBody(18,halfway,.28+.226*shy,.605+.66*shy,.818,.389+.42*shy,.147,nx,nz,dt);
      halfway.lerpVectors(nose,body.head,.59);
      stampBody(19,halfway,.279,.447,.628,.613,.132,nx,nz,dt);
    }
    for(let j=1;j<=4;j++){
      stampBody(11+j,body.tail[4*j],.116,.099,.641,.106,.073,dx,dz,dt);
    }
    if(carry>.25&&held)stampBody(16,held,.161,.219,.263,.33,.048,dx,dz,dt);
    if(carry>.25&&second)stampBody(17,second,.16,.219,.263,.33,.048,dx,dz,dt);
  }

  // Each pointer event sweeps an ellipse along its actual path. Deposit a
  // short-lived lean target on the same cells as the dog's footprint.
  // Sparse events leave a continuous track even between animation frames.
  let comb,brushLife=0,stampAt=-10,stampX=0,stampZ=0,stampPressure=0;
  function brush(x,z,dx=0,power=.54){
    if(!Number.isFinite(x+z+dx+power) || power<=0 ||
      Math.abs(x)>6.18 || z> -3.09 || z< -6.24)return false;
    const elapsed=lastTime-stampAt;
    const linked=elapsed>=0 && elapsed<.139 &&
      Math.abs(x-stampX)<Math.min(2.07,.48+1.42*Math.abs(dx)) && Math.abs(z-stampZ)<1.036;
    const x0=linked ? stampX : x-Math.max(-.073,Math.min(.073,dx));
    const z0=linked ? stampZ : z;
    const pressure=clamp(power);
    const sx=x-x0,sz=z-z0,distance=Math.hypot(sx,sz);
    stampAt=lastTime;
    if(linked && distance<.0015 && pressure<stampPressure+.16){
      stampPressure=pressure;
      return false;
    }
    stampX=x; stampZ=z; stampPressure=pressure;
    if(!comb)comb={x:array(),z:array(),press:array(),weight:array()};
    const energy=pressure*(.887+.077*clamp(distance*42));
    const rx=.211+.109*energy,rz=.361+.133*energy;
    const ux=sx/Math.max(.001,distance),uz=sz/Math.max(.001,distance);
    const h=1/(rx*rx),v=1/(rz*rz);
    const scale=1/Math.max(.000001,sx*sx*h+sz*sz*v);
    const l=Math.max(1,Math.floor((Math.min(x,x0)-X0-rx)*GRID));
    const r=Math.min(WIDTH-2,Math.ceil((Math.max(x,x0)-X0+rx)*GRID));
    const b=Math.max(1,Math.floor((Math.min(z,z0)-Z0-rz)*GRID));
    const t=Math.min(HEIGHT-2,Math.ceil((Math.max(z,z0)-Z0+rz)*GRID));
    for(let j=b;j<=t;j++){
      const tz=Z0+(j+.5)/GRID-z0;
      for(let col=l;col<=r;col++){
        const tx=X0+(col+.5)/GRID-x0;
        const fraction=clamp((tx*sx*h+tz*sz*v)*scale);
        const ox=tx-sx*fraction,oz=tz-sz*fraction;
        const u=1-ox*ox*h-oz*oz*v;
        if(u<=0)continue;
        const weight=u*u*(3-2*u);
        const i=col+j*WIDTH;
        if(weight<comb.weight[i]*.50)continue;
        // Carry the blades forward and slip them to either side of
        // a fingertip. The release is handled by the free stem springs.
        const radialX=ox/(.049+Math.abs(ox)),radialZ=oz/(.079+Math.abs(oz));
        comb.x[i]=energy*(.74*ux+(.59-.36*Math.abs(ux))*radialX);
        comb.z[i]=energy*(.53*uz+(.39-.26*Math.abs(uz))*radialZ);
        comb.press[i]=energy*(.291+.179*u);
        comb.weight[i]=Math.max(comb.weight[i],weight*(.43+.57*energy));
      }
    }
    left=Math.max(1,Math.min(left,l-11));
    right=Math.min(WIDTH-2,Math.max(right,r+11));
    low=Math.max(1,Math.min(low,b-10));
    high=Math.min(HEIGHT-2,Math.max(high,t+10));
    brushLife=.675;
    remaining=Math.max(remaining,.91);
    return true;
  }

  function clear() {
    if(right>left){
      x.fill(0); z.fill(0); p.fill(0);
      vx.fill(0); vz.fill(0); vp.fill(0);
      values.fill(0);
      left=WIDTH; right=0; low=HEIGHT; high=0;
    }
    if(comb)comb.weight.fill(0);
    stampAt=-10; brushLife=remaining=0;
  }

  function advance(t,dt,body,run,carry,wet,held,second) {
    if(t===lastTime)return remaining>0;
    const jump=lastTime<0 || t<lastTime || t-lastTime>.21;
    if(jump){
      if(t<lastTime){dates.fill(-10);lastRelease=-10;release.needsUpdate=true;}
      if(lastTime>=0||brushLife<=0)clear();
      previous.fill(0);
    }
    lastTime=t;
    const elapsed=jump?.071:Math.min(dt,.086);
    if(!(elapsed>0))return remaining>0;
    loadBed(body,elapsed,carry,run,held,second);
    remaining=Math.max(remaining-elapsed,outstanding);
    if(remaining<=0){
      clear();
      return false;
    }
    const count=Math.max(1,Math.ceil(elapsed*100-1e-6)),h=elapsed/count;
    const brushing=brushLife>.388, brushDecay=Math.exp(-28*h);
    brushLife=Math.max(0,brushLife-elapsed);
    for(let j=1;j<=count;j++){
      for(let row=low;row<=high;row++){
        for(let i=row*WIDTH+left,end=row*WIDTH+right;i<=end;i++){
          // Semi-implicit spring integration. Read the previous displacement
          // from all four neighbours before the separate position step.
          const lapX=x[i-1]+x[i+1]+x[i-WIDTH]+x[i+WIDTH]-4*x[i];
          const lapZ=z[i-1]+z[i+1]+z[i-WIDTH]+z[i+WIDTH]-4*z[i];
          let ax=317*lapX-116*x[i],az=317*lapZ-116*z[i],ap=-97*p[i];
          const fx=contactForce[i];
          let contact=clamp(fx);
          if(contact>.001){
            const k=941*contact;
            const inv=1/Math.max(.832,fx);
            ax+=k*(forceX[i]*inv-x[i]);
            az+=k*(forceZ[i]*inv-z[i]);
            ap+=k*(forceDown[i]*inv-p[i]);
          }
          if(brushing){
            const w=comb.weight[i];
            if(w>.001){
              const k=1440*w;
              ax+=k*(comb.x[i]-x[i]);
              az+=k*(comb.z[i]-z[i]);
              ap+=k*(comb.press[i]-p[i]);
              contact+=.84*w;
              comb.weight[i]=w*brushDecay;
            }
          }
          const dragStep=1/(1+h*(10.1+2.7*wet+20*contact));
          vx[i]=(vx[i]+h*ax)*dragStep;
          vz[i]=(vz[i]+h*az)*dragStep;
          vp[i]=(vp[i]+h*ap)/(1+h*(14.1+21*contact));
        }
      }
      for(let row=low;row<=high;row++){
        for(let i=row*WIDTH+left,end=row*WIDTH+right;i<=end;i++){
          x[i]+=vx[i]*h;
          z[i]+=vz[i]*h;
          p[i]+=vp[i]*h;
          if(j===count){
            const k=4*i;
            const angular=.075*(vx[i]+.44*vz[i]);
            if(native){
              native[k]=x[i];native[k+1]=z[i];native[k+2]=p[i];native[k+3]=angular;
            }else{
              values[k]=half(x[i]);values[k+1]=half(z[i]);
              values[k+2]=half(p[i]);values[k+3]=half(angular);
            }
            if(wet>.12 && Math.max(.89*Math.abs(p[i]),-2.31*p[i]+.43*Math.abs(angular))>.177){
              stamp((row>>1)*WIDTH+((i-row*WIDTH)&~1),t);
            }
          }
        }
      }
    }
    texture.needsUpdate=true;
    if(lastRelease===t)release.needsUpdate=true;
    return true;
  }
  function covers(x,z) {
    const i=(x-X0)*GRID,j=(z-Z0)*GRID;
    return i>=left-6&&i<=right+6&&j>=low-6&&j<=high+6;
  }
  return {texture,uv,advance,brush,covers,release,shed,
    get lastRelease(){return lastRelease;},
    get brushed(){return clamp(brushLife*3.45);}
  };
}
