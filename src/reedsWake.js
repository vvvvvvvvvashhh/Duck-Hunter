import * as THREE from 'three';

// A shallow elastic bed shared by all the stems. Each cell stores the two
// components of lean and a third spring for the weight of a passing body.
// Run the stencil only over the corridor used by the dog, plus a margin.
const WIDTH=224, HEIGHT=64, GRID=17.5, X0=-6.4, Z0=-6.62;
const CELLS=WIDTH*HEIGHT;
const clamp=x=>x<0 ? 0 : x>1 ? 1 : x;
const half=THREE.DataUtils.toHalfFloat;

export function createReedWake() {
  const values=new Uint16Array(CELLS*4);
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
  let lastX=0,lastZ=0,lastPhase=0,lastTime=-1,remaining=0;
  let dirX=0,dirZ=1,trail=0;
  let previousCarry=0,catchTime=-10,catchX=0,catchZ=0;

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

  function advance(t,dt,px,pz,run,stride,lift,carry,rise,wet=0) {
    const jump=lastTime<0 || t<lastTime || t-lastTime>.21 ||
      Math.abs(px-lastX)+Math.abs(pz-lastZ)>1.3;
    if(jump){
      if(t<lastTime){dates.fill(-10);lastRelease=-10;release.needsUpdate=true;}
      if(lastTime>=0 || brushLife<=0)clear();
      lastX=px; lastZ=pz; lastPhase=stride;
      dirX=0; dirZ=lift<0 ? -1 : 1; trail=0;
      previousCarry=carry; catchTime=t-10;
      dt=run>.1 ? .074 : brushLife>0 ? Math.min(.02,dt):0;
    }
    if(carry>.037 && previousCarry<=.037){
      // The pressure starts under the muzzle, a little ahead of the shoulders.
      catchTime=t; catchX=px*(1-.194/Math.max(.7,-pz)); catchZ=pz+.194; trail=0;
    }
    previousCarry=carry;
    const dx=px-lastX,dz=pz-lastZ,distance=Math.hypot(dx,dz);
    const ox=lastX,oz=lastZ,phase=lastPhase;
    lastTime=t; lastX=px; lastZ=pz; lastPhase=stride;
    if(!(dt>0)) return remaining>0;
    const elapsed=Math.min(dt,.086);
    const speed=distance/elapsed;
    if(distance>.0005){
      const follow=1-Math.exp(-elapsed*(9+Math.min(speed*9,49)));
      dirX+=(dx/distance-dirX)*follow;
      dirZ+=(dz/distance-dirZ)*follow;
    }
    const norm=1/Math.max(.35,Math.hypot(dirX,dirZ));
    const fx=dirX*norm,fz=dirZ*norm;
    const sweep=Math.max(run,clamp((speed-.24)*.45)*(.36+.44*rise));
    const kick=clamp((Math.abs(lift)-.87)*.147);
    const power=clamp(sweep+.81*kick);
    const chase=run*clamp(.74*speed);
    trail=chase>.12 ? Math.min(1.32,trail+distance) : Math.max(0,trail-elapsed*7);
    const catchAge=t-catchTime;
    if(power>.028 || catchAge<.264){
      remaining=1.04;
      left=Math.min(left,Math.max(1,Math.floor((Math.min(px,ox)-X0-1.68)*GRID)));
      right=Math.max(right,Math.min(WIDTH-2,Math.ceil((Math.max(px,ox)-X0+1.68)*GRID)));
      low=Math.min(low,Math.max(1,Math.floor((Math.min(pz,oz)-Z0-1.58)*GRID)));
      high=Math.max(high,Math.min(HEIGHT-2,Math.ceil((Math.max(pz,oz)-Z0+1.58)*GRID)));
    } else if((remaining-=elapsed)<=0) {
      clear();
      return false;
    }
    const count=Math.max(1,Math.ceil(elapsed*100-1e-6)),h=elapsed/count;
    const brushing=brushLife>.388, brushDecay=Math.exp(-28*h);
    brushLife=Math.max(0,brushLife-elapsed);
    const sideways=1/(.414+.244*run+.063*carry)**2;
    const along=1/(.471+.266*run)**2;
    const phaseStep=Math.abs(stride-phase)<2.8 ? stride-phase : 0;
    for(let j=1;j<=count;j++){
      const fraction=j/count;
      const centerX=ox+fraction*dx,centerZ=oz+fraction*dz;
      const theta=stride-phaseStep*(1-fraction);
      const beat=Math.sin(theta), forwardBeat=Math.cos(theta);
      const hop=beat*beat;
      const base=power*(.816+.19*hop);
      const drag=power*(.312+.05*hop)*sweep;
      const crossForce=base*(.796+.083*carry);
      const pulseTime=Math.max(0,catchAge-elapsed*(1-fraction));
      const rebound=clamp((pulseTime-.061)*17.6);
      const catchEnvelope=clamp((.251-pulseTime)*8.38);
      for(let row=low;row<=high;row++){
        const qz=Z0+(row+.5)/GRID-centerZ;
        let qx=X0+(left+.5)/GRID-centerX;
        for(let i=row*WIDTH+left,end=row*WIDTH+right;i<=end;i++,qx+=1/GRID){
          // Semi-implicit spring integration. Read the previous displacement
          // from all four neighbours before the separate position step.
          const lapX=x[i-1]+x[i+1]+x[i-WIDTH]+x[i+WIDTH]-4*x[i];
          const lapZ=z[i-1]+z[i+1]+z[i-WIDTH]+z[i+WIDTH]-4*z[i];
          let ax=493*lapX-264*x[i],az=493*lapZ-264*z[i],ap=-294*p[i];
          let contact=0;
          if(power>.028){
            const a=qx*fx+qz*fz+.078*run;
            const s=qx*fz-qz*fx;
            const r=1-a*a*along-s*s*sideways;
            if(r>0){
              const weight=r*r*(3-2*r);
              // The sternum pushes one rounded bow wave ahead of the
              // shoulders. Its centre rolls laterally with each bound.
              const offset=s-.036*beat*run;
              const span=offset*(4.7-.72*carry);
              const depth=(a-.139-.058*forwardBeat)*3.96;
              const bow=clamp(1-span*span-depth*depth)*run;
              const fan=offset/(.065+Math.abs(offset))*(crossForce+.146*bow);
              const thrust=drag+.123*power*a+(.164+.043*forwardBeat)*bow;
              const fore=power*kick*(lift>0 ? .257 : -.137);
              const tx=fz*fan+fx*thrust+.274*sweep*qx/(Math.abs(qx)+.12);
              const tz=-fx*fan+fz*thrust+fore;
              const flatten=base*(.844+.135*carry)+.224*kick+.261*bow;
              contact=weight*power;
              const stiffness=1070*weight;
              ax+=stiffness*(tx-x[i]);
              az+=stiffness*(tz-z[i]);
              ap+=stiffness*(flatten-p[i]);
            }
          }
          // Head and shoulders press in first. The sides of the track
          // spread farther apart behind the moving body, then stand back up.
          if(chase>.018){
            const alongTrack=qx*fx+qz*fz;
            if(alongTrack<.46 && alongTrack>-trail-.21){
              const cross=qx*fz-qz*fx;
              const rear=clamp((.327-alongTrack)*.67);
              const radius=.229+.667*rear;
              const edge=Math.abs(cross)/radius;
              if(edge<1.43){
                const deck=clamp((.46-alongTrack)*2.7)*clamp((alongTrack+trail+.21)*2.45);
                const inner=clamp((1.07-edge)*2.74);
                const crest=clamp(1.-Math.abs(edge-1.09)*3.3);
                const amount=chase*deck*(1.-.53*rear)*(inner+.83*crest);
                const fan=cross/(.047+Math.abs(cross))*(.94-.17*rear);
                const shove=.294+.28*hop;
                const k=1110*amount;
                ax+=k*(fz*fan+fx*shove-x[i]);
                az+=k*(-fx*fan+fz*shove-z[i]);
                ap+=k*(1.16*inner-.241*crest-p[i]);
                contact+=.48*amount;
              }
            }
          }
          // A fast local downstroke at the catch loads the springs once.
          // They release outwards in a ring just as the hound turns.
          if(catchEnvelope>0){
            const tx=qx+centerX-catchX, tz=qz+centerZ-catchZ;
            const r2=tx*tx+tz*tz*.612;
            if(r2<1.047){
              const r=Math.sqrt(r2), spread=.175+pulseTime*3.44;
              const ring=clamp(1-Math.abs(r-spread)*3.68);
              const centre=clamp(1-r*1.66);
              const kick=catchEnvelope*(.97*ring+.88*centre);
              const d=(.866-.34*rebound)/(.085+r);
              const k=1210*kick;
              ax+=k*(d*tx-x[i]);
              az+=k*(.736*d*tz-z[i]);
              ap+=k*(.934-1.36*rebound-p[i]);
              contact+=kick*.61;
            }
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
          const dragStep=1/(1+h*(10.8+20*contact));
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
            values[k]=half(x[i]); values[k+1]=half(z[i]);
            const angular=.075*(vx[i]+.44*vz[i]);
            values[k+2]=half(p[i]); values[k+3]=half(angular);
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
