import * as T from 'three';
import {random} from './math.js';

// A 1.408 km periodic parcel of air, independent of the eye. Red stores
// amounts of buoyant vapour in convective towers. Green is the saturation
// deficit in the lower, stratified layer. Both fields use metres.
export function makeParcel(){
  const N=256,M=60,L=1408,cell=L/N,step=120/M;
  const seed=random(50362),a=new Uint8Array(N*N*M*2);
  function mass(x,z,y,w,r,h,load,limit=255){
    const cx=N*.5+x/cell-.5,cz=N*.5+z/cell-.5,cy=y/step-.5;
    const rx=w/cell,rz=r/cell,ry=h/step;
    for(let j=Math.max(0,Math.ceil(cy-ry));j<=Math.min(M-1,cy+ry);j++){
      const dy=((j-cy)/ry)**2;
      for(let k=Math.ceil(cz-rz);k<=cz+rz;k++){
        const d2=dy+((k-cz)/rz)**2;
        if(d2>1)continue;
        const row=(j*N+(k&255))*N;
        for(let i=Math.ceil(cx-rx);i<=cx+rx;i++){
          const f=1-d2-((i-cx)/rx)**2;
          if(f<=0)continue;
          const l=2*(row+(i&255));
          const v=load*Math.min(1,1.85*f);
          const prior=a[l]/255;
          if(a[l]>=limit)continue;
          a[l]=Math.min(limit,(Math.max(prior,v)+.124*Math.min(prior,v)*(1-prior))*255);
        }
      }
    }
  }
  function tower(x,z,r,h,base=43){
    // Flat bottom at the lifting condensation level, then successive
    // bubbles rise out of one shoulder, each throwing off smaller turrets.
    mass(x,z,base+h*.16,r*1.31,r*.76,6+h*.24,.94);
    const count=8+Math.floor(seed()*5);
    let lobe=.25-seed()*.64;
    for(let i=0;i<count;i++){
      const u=i===0?lobe:seed()*2.27-1.17;
      const dx=x+r*u,dz=z+(seed()-.5)*r*1.04;
      const k=.33+.67*Math.exp(-3*(u-lobe)**2);
      const tall=h*k*(i===0?1:.52+.53*seed());
      const rad=(.295+.269*seed())*r+2;
      const yy=base+.51*tall+seed()*3;
      mass(dx,dz,yy,rad,rad*.94,tall*.59+3,.94);
      for(let n=0;n<7;n++){
        const phi=seed()*6.283,radial=Math.sqrt(seed());
        const rr=(.163+seed()*.30)*rad+2;
        const head=yy+tall*.54*Math.sqrt(1-radial*radial);
        mass(dx+radial*rad*Math.cos(phi)+tall*.055,dz+radial*rad*Math.sin(phi),head,rr,rr*.91,rr*.81,n<3?.932:.734);
      }
    }
  }
  // Isolated fair-weather cells and the broken western bank. The nearest
  // ones are mostly outside the initial composition but cross the sun.
  tower(-308,-614,28,23,41);tower(-253,-653,17,10,38);
  tower(-223,-596,13,9,37);tower(132,-618,10,8,36);
  tower(197,-428,48,46,42);tower(155,-517,24,12,36);
  // A scalloped wall on the near side of the eastern cell. Stagger
  // the smaller turrets in depth so they shade one another as the
  // azimuth changes. A few broken wisps have sheared off below it.
  mass(177,-401,55,21,14,13,.901);
  mass(168,-409,67,14,16,12,.879);
  mass(164,-404,74,8,10,8,.94);
  mass(174,-395,65,8,9,7,.93);
  mass(202,-396,54,18,16,17,.89);
  mass(211,-405,70,14,15,18,.834);
  mass(221,-405,62,15,16,13,.8);
  mass(185,-403,84,9,13,10,.91);
  mass(122,-431,46,12,14,6,.693);
  mass(123,-433,50,7,8,6,.712);
  mass(130,-440,44,9,9,5,.604);
  tower(371,-378,49,48);tower(-377,-279,97,50);
  tower(-119,-109,32,23);tower(-105,-38,17,12,42);
  tower(212,-112,42,41);tower(19,45,18,22,53);
  for(let i=0;i<53;i++){
    const x=(seed()-.5)*L,z=(seed()-.5)*L;
    if(z<62&&Math.abs(x)<Math.max(215,-z*.91))continue;
    const shrink=z<0&&Math.abs(x)<-z*1.26?.44:1;
    tower(x,z,(21+seed()*68)*shrink,(11+seed()*51)*shrink,38+8*seed());
  }
  // Ice falling out of two small generating cells. Bake bundles of curved
  // filaments into the same world volume as the towers. The older crystals
  // fan out in the wind below, separating from the denser, curled heads.
  // Each fibre has its own finite length and breaks along the flow.
  const ice=random(2993);
  function fallstreak(start,end,bow,fan,load,count){
    for(let k=0;k<count;k++){
      const spread=ice()*2-1,phase=6.28*ice(),hook=ice()-.5;
      const begin=ice()*.27-.14,len=.43+ice()*.61;
      const width=1.1+ice()*1.43;
      const strength=load*(.46+ice()*.54)*(1-.43*Math.abs(spread));
      for(let i=0;i<=68;i++){
        const u=i/68,t=begin+len*u,b=4*t*(1-t);
        const drag=spread*(.29+t*t)+hook*.26;
        const drift=Math.sin(t*7+phase)+.41*Math.sin(t*21-phase);
        const x=start[0]+t*(end[0]-start[0])+b*bow[0]+fan[0]*drag+drift*2.2;
        const z=start[1]+t*(end[1]-start[1])+b*bow[1]+fan[1]*drag+drift*4.4;
        const y=start[2]+t*(end[2]-start[2])+b*bow[2]+fan[2]*drag+drift*.82;
        const broken=.74+.32*Math.sin(phase+t*13)+.19*Math.cos(t*32+2*phase);
        const rho=strength*Math.min(1,u*6)*(1-u*u)*Math.max(.04,broken);
        // Radius in metres. Gradually shred towards the free end.
        mass(x,z,y,8.7-3.6*u,11-5.3*u,width*(1.27-.64*u),rho,47);
      }
    }
  }
  fallstreak([-150,-342,105],[-35,-516,95],[3,-9,7],[11,35,7],.168,11);
  fallstreak([-146,-367,102],[-41,-556,97],[-11,1,2],[21,27,3],.117,9);
  fallstreak([-117,-367,106],[-38,-464,103],[5,16,6],[12,25,3],.137,5);
  fallstreak([-94,-424,102],[-24,-489,108],[-6,6,4],[5,18,4],.116,5);
  fallstreak([106,-428,104],[171,-336,102],[-8,17,6],[13,24,4],.121,5);
  fallstreak([96,-458,105],[168,-413,103],[2,6,5],[13,29,5],.109,6);
  fallstreak([105,-413,106],[187,-449,99],[7,26,5],[10,17,4],.124,5);
  fallstreak([-113,-361,109],[-23,-475,101],[-7,-3,4],[6,17,3],.126,3);
  // A continuous layer with a corrugated ceiling, retaining openings.
  // Condensation starts in the deepest hollows at different times.
  const cells=Float32Array.from({length:65536},()=>seed()-.5);
  const ease=x=>x*x*(3-2*x);
  function n(x,z,scale,salt){
    const X=x/scale,Z=z/scale,i=X|0,k=Z|0;
    const mask=256/scale-1,u=ease(X-i),v=ease(Z-k);
    const row=((k&mask)*256+salt)&65535,next=(((k+1)&mask)*256+salt)&65535;
    const t=row+(i&mask),b=next+(i&mask);
    return (1-v)*((1-u)*cells[t&65535]+u*cells[(row+((i+1)&mask))&65535])
      +v*((1-u)*cells[b&65535]+u*cells[(next+((i+1)&mask))&65535]);
  }
  for(let z=0;z<N;z++)for(let x=0;x<N;x++){
    const broad=n(x,z,32,1)*.77+n(x,z,16,702)*.39;
    const rolls=n(x,z,8,27)*.57+n(x,z,4,260)*.29+n(x,z,2,1153)*.12;
    const shoulder=n(x,z,16,131);
    // Updraughts lift the upper surface much more than they disturb the
    // condensation floor. Tilt both across the wind, leaving gullies of air.
    const floor=24+9*shoulder+3.1*n(x,z,4,72)-9.1*broad-6.8*rolls;
    const depth=23+25*broad+11*rolls+14*n(x,z,32,411);
    const h=floor+.5*depth,height=.61*depth;
    const load=.587+.79*broad+.41*rolls;
    const high=.499+.39*n(x,z,32,82)+.26*n(x,z,8,625)-.21*broad;
    for(let j=0;j<58;j++){
      const y=(j+.5)*step;
      const dy=(y-h)/height;
      const upper=(y-73+9*shoulder+11*broad)/24;
      const value=Math.max(load-.464*dy*dy,high-.485*upper*upper);
      a[1+2*((j*N+z)*N+x)]=Math.min(255,255*Math.max(0,value));
    }
  }
  const grid=new T.Data3DTexture(a,N,N,M);
  grid.format=T.RGFormat;
  grid.magFilter=grid.minFilter=T.LinearFilter;
  grid.wrapS=grid.wrapT=T.RepeatWrapping;
  grid.needsUpdate=true;
  grid.userData.dryVein=dryVein();
  return grid;
}

// Local volume for the torn seam in the rain front. Its steepest
// gradient occupies only 130 m. Bake at twice the horizontal resolution
// of the weather field without carrying extra channels throughout the sky.
function dryVein(){
  const W=80,H=72,D=48;
  const field=new Uint8Array(W*H*D);
  for(let j=0;j<D;j++){
    const y=(j+.5)*120/D-26,spread=1+.0121*y;
    for(let k=0;k<H;k++){
      const v=(k+.5)*144/H-78;
      const drift=.184*v+3.6*Math.sin(.117*v+.037*y);
      for(let i=0;i<W;i++){
        const u=(i+.5)*160/W-102;
        const x=u-78-.761*y;
        const px=u+drift+1.96*Math.sin(.19*x+.161*y);
        const pz=v+3*Math.cos(.13*x+.11*y);
        const a=(px/(8.9*spread))**2+(pz/(27.6*spread))**2;
        const b=((px-22.1)/(4.2*spread))**2+((pz-12.3)/16.8)**2;
        const c=((px+61)/(7.73*spread))**2+((pz+37)/22)**2;
        const r=Math.max(0,Math.min(1,(Math.min(a,b,c)-.113)/1.277));
        field[i+W*(k+H*j)]=Math.min(255,255*(1-r*r*(3-2*r))*(.941+.12*Math.cos(.21*pz)));
      }
    }
  }
  const tx=new T.Data3DTexture(field,W,H,D);
  tx.format=T.RedFormat;
  tx.magFilter=tx.minFilter=T.LinearFilter;
  tx.needsUpdate=true;
  return tx;
}

// This identical field is evaluated from the lens and along incident light.
// Wind is integrated in the simulation, not driven by the weather slider.
export const parcelGLSL=/*glsl*/`
uniform highp sampler3D parcel,volume,slot;
uniform float seconds,clockWind,storm,opening;
vec3 highWind(){return vec3(1.64,.0,.39)*clockWind;}
vec3 lowWind(){return vec3(3.31,.0,-1.14)*clockWind;}
vec3 grid(vec3 p){
  return vec3(p.xz/1408.+.5,p.y/120.);
}
// Wind shears dry air into the lower deck. A ripped seam widens and
// veers through the inversion, letting a real column of light reach
// the valley. It has a world position even beyond the camera frustum.
float dryAir(vec3 s){
  vec2 p=s.xz+vec2(78.,52.)+vec2(.761,.37)*(s.y-26.);
  vec2 uv=(p+vec2(102.,78.))*vec2(.00625,1./144.);
  if(any(greaterThan(abs(uv-.5),vec2(.5))))return 0.;
  return textureLod(slot,vec3(uv,s.y/120.),0.).r;
}
float waterAt(vec3 p,bool fine){
  if(p.y<12.||p.y>117.)return 0.;
  float high=smoothstep(36.,99.,p.y);
  vec3 q=p-highWind();
  q.x-=high*6.3;
  float tower=p.y>21.?textureLod(parcel,grid(q),0.).r:0.;
  float roof=0.;
  #ifndef DRY_DECK
  vec3 s=p-lowWind();
  if(storm>.002){
    // Move the upper deck along a different bearing from the low scud.
    // Moisture persists longest in cool hollows after the front passes.
    // Advect each bank in its own coordinates. Interpolating the
    // accumulated wind displacement vertically stretched the upper
    // scud into ribbons after a few dozen seconds.
    float cap=smoothstep(43.,64.,p.y);
    vec3 aloft=p-vec3(.83,0.,1.15)*clockWind;
    aloft.xz+=vec2(-.138,.206)*(p.y-36.);
    s.z+=.206*(p.y-36.);
    float humid=cap<1.?textureLod(parcel,grid(s+vec3(105.,0.,11.)),0.).g:0.;
    if(cap>0.){
      float upper=textureLod(parcel,grid(aloft+vec3(105.,0.,11.)),0.).g;
      humid=mix(humid,upper,cap);
    }
    if(max(tower,humid)<.04)return 0.;
    float arrival=.104*sin(.011*s.x+.018*s.z)+.136*cos(.023*s.x-.012*s.z)
      +.086*sin(.008*s.x+.015*s.z+.044*p.y);
    float humidify=storm+arrival*3.63*storm*(1.-storm);
    float leak=opening*(.018+.139*smoothstep(-.16,.13,-arrival));
    float split=dryAir(s)*(.729+.189*opening)*(1.-.717*smoothstep(.739,1.,storm));
    float condensation=humid+humidify*.534-.555-leak-split;
    if(cap>0.){
      float lift=.11*sin(.017*aloft.x+.022*aloft.z)+.13*cos(.021*aloft.x-.015*aloft.z);
      float lifted=storm+lift*3.12*storm*(1.-storm);
      // Dry slots passing through the inversion also interrupt the
      // high deck, leaving a path for light through both layers.
      float vent=dryAir(aloft);
      condensation=mix(condensation,humid+lifted*.496-.56-.087*opening
        -max(.91*split,vent*(.467+.249*opening)),cap);
    }
    roof=condensation*1.4;
  }
  #endif
  float cloud=max(tower,roof);
  if(cloud<.04)return 0.;
  float shelf=smoothstep(-.031,.031,roof-tower);
  // Fine erosion is carried by the air just above the inversion. Keep
  // that offset bounded even on very long flights.
  #ifndef DRY_DECK
  if(storm>.002){
    // Let smaller eddies roll over at the inversion. The distortion
    // remains bounded no matter how long the game has been running.
    float weight=shelf*(1.-smoothstep(39.,62.,p.y));
    vec3 shear=4.1*sin((lowWind()-highWind())*.19);
    q-=weight*shear;
  }
  #endif
  vec3 wind=vec3(-.086,-.14,.081)*seconds;
  vec4 eddy=textureLod(volume,(q+wind)*.0049,0.);
  float a=eddy.r-.696;
  if(p.y>91.&&tower<.245&&roof<.041){
    // Stretch the erosion along the local flow. Deform it with the
    // same low-frequency air as the sun samples to keep glints attached.
    vec3 band=q+vec3(1.8,1.25,4.1)*(eddy.gba-.5);
    band.z+=band.x*mix(.91,-1.13,smoothstep(-50.,42.,q.x));
    band*=vec3(.0038,.012,.017);
    float fibres=textureLod(volume,band,0.).r;
    float breaks=smoothstep(.499,.834,.36*eddy.r+.64*fibres);
    return .059*smoothstep(.04,.198,tower)*(.074+.926*breaks)*smoothstep(91.,101.,p.y);
  }
  // Preserve broad buoyant shoulders. Sub-cell erosion breaks the exposed
  // folds, not the whole underside. Use the same principal light blockers
  // in the camera, shadow and shaft passes.
  float scallop=.648*a+.164*(eddy.g-.5);
  float boundary=1.-smoothstep(.62,1.,cloud);
  if(fine){
    vec3 k=q+wind*1.51+3.84*(eddy.gba-.5);
    vec4 v=textureLod(volume,k*.01284,0.);
    scallop+=(.244+.136*boundary)*(v.r-.696);
    float torn=smoothstep(.37,.842,eddy.g+.53*(v.r-.648));
    if(torn>.06)scallop+=(.091+.114*boundary)*torn*(textureLod(volume,(k+v.gba*2.)*.035,0.).r-.684);
  }
  scallop*=mix(1.,.67,shelf);
  float base=smoothstep(12.,18.,p.y+4.3*a);
  float groundFog=mix(smoothstep(31.,42.,p.y+8.8*a+3.4*(eddy.b-.5)),base,shelf);
  float flock=mix(1.082,1.,shelf);
  float lit=groundFog*smoothstep(mix(.294,.238,shelf),mix(.768,.797,shelf),cloud+flock*scallop);
  lit*=mix(.48,1.,smoothstep(.006,.314,lit));
  return lit*mix(1.,.995*smoothstep(.016,.93,storm),shelf);
}
`;
