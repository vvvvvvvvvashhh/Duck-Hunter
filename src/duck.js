import {cloudFieldGLSL,cloudUniforms} from './cloudLight.js';
import {cinema} from './edition.js';
import * as THREE from 'three';
import {shareBiteShadow,biteUniforms,biteShader} from './retrieval-light.js';
import { foldedWing, carriedDrake, carriedVertex, restFeathers } from './duckCarry.js';
import { flightPose } from './duckFlight.js';
import { featherShape,plumageFunctions,plumageUniforms,setPlumage } from './duckPlumage.js';

// Flight model of an adult mallard. All construction coordinates are millimetres.
// +X is forward, +Y is dorsal and the bird's right wing extends along +Z.
const TAU = Math.PI * 2;
const { sin, cos, sqrt, abs, max, min, pow } = Math;
const clamp = x => min(1, max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, f) => [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];
const add = (a, b, f = 1) => [a[0] + b[0]*f, a[1] + b[1]*f, a[2] + b[2]*f];
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0]/l, a[1]/l, a[2]/l]; };
const smooth = (lo, hi, x) => { const t = clamp((x - lo) / (hi - lo)); return t*t*(3-2*t); };
function rng(seed) {
  let x = ((seed * 0x1f123bb5) >>> 0) || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}

// Cubic interpolation through cross sections with nonuniform station spacing.
function section(table, x) {
  let k = 1;
  while (k < table.length-1 && table[k][0] < x) k++;
  const a = table[max(0,k-2)], b = table[k-1], c = table[k], d = table[min(k+1, table.length-1)];
  const dx = c[0] - b[0], t = clamp((x - b[0])/dx), t2 = t*t;
  const h = 3*t2 - 2*t2*t, m0 = t*(1-t)*(1-t)*dx/(c[0]-a[0]), m1 = t2*(t-1)*dx/(d[0]-b[0]);
  const result = [];
  for (let i = 1; i < b.length; ++i)
    result.push(mix(b[i],c[i],h) + m0*(c[i]-a[i]) + m1*(d[i]-b[i]));
  return result;
}

const BODY = 0, DOWN = 1, QUILL = 2, MANTLE = 3, TAIL = 4, SOLID = 5, BILL = 6, LEG = 7, EYE = 8;
const ORAL=9;
const WHITE = [255,255,255];

// Batch all opaque surfaces. The profile and a feather's intrinsic coordinates
// travel with the vertices, so both the texture and normals follow the wing.
class GridIndices {
  constructor(capacity) {
    this.data=new Uint16Array(capacity);
    this.length=0;
  }
  quad(a,b,span) {
    const i=this.length;
    if(i+6>this.data.length || (max(a,b)+span>=65535 && this.data.BYTES_PER_ELEMENT===2)) {
      const Type=max(a,b)+span>=65535?Uint32Array:this.data.constructor;
      const data=new Type(this.data.length*2); data.set(this.data); this.data=data;
    }
    const v=this.data;
    v[i]=a; v[i+1]=b; v[i+2]=a+span;
    v[i+3]=b; v[i+4]=b+span; v[i+5]=a+span;
    this.length+=6;
  }
  view(){ return this.data.subarray(0,this.length); }
}

class Skin {
  constructor(capacity=61*1024) {
    this.size=0;
    this.reserve(capacity);
    this.idx=new GridIndices(capacity*5);
    this.mid=new GridIndices(capacity*2);
    this.far=new GridIndices(capacity);
  }
  // Keep positions and normals in float32. UVs and material parameters fit
  // in half floats. A four-byte stride lets ANGLE use the RGB values as-is.
  reserve(capacity) {
    for(const [key,Type,count] of [['p',Float32Array,3],['uv',Uint16Array,2],['info',Uint16Array,4],['rgb',Uint8Array,4]]) {
      const a=new Type(capacity*count);
      if(this[key])a.set(this[key]);
      this[key]=a;
    }
    this.capacity=capacity;
  }
  grid(nx, ny, fn, wrap = false) {
    const n=this.size,stride=wrap?ny:ny+1;
    this.size+=(nx+1)*stride;
    if(this.size>this.capacity)this.reserve(max(this.size,this.capacity*2));
    const {toHalfFloat:half,fromHalfFloat:real}=THREE.DataUtils;
    for (let i=0; i<=nx; i++) for (let j=0; j<stride; j++) {
      const [p, kind, color=WHITE, u=i/nx, v=j/ny, shade=1, variant=0, part=0] = fn(i/nx, j/ny, i, j);
      const a=n+stride*i+j, x=a*3, y=a*2, z=a*4;
      this.p[x]=p[0]*.001; this.p[x+1]=p[1]*.001; this.p[x+2]=p[2]*.001;
      this.uv[y]=half(u); this.uv[y+1]=half(v);
      this.info[z]=half(kind); this.info[z+1]=half(shade);
      this.info[z+2]=half(variant); this.info[z+3]=half(part);
      this.rgb[z]=Math.round(color[0]); this.rgb[z+1]=Math.round(color[1]);
      this.rgb[z+2]=Math.round(color[2]); this.rgb[z+3]=255;
      if (i < nx && j < ny) {
        const c = a + (j===stride-1 ? 1-stride : 1);
        this.idx.quad(a,c,stride);
      }
    }
    // Reuse the same positions, UVs and normals at all distances. Keep the
    // centre shaft, trailing edges and tips of each vane as the spacing grows.
    const kind=real(this.info[4*n]),part=real(this.info[4*n+3]);
    if(kind===DOWN) {
      if(nx>1)this.subset(this.mid,n,nx,ny,stride,2,2,false);
      return;
    }
    // Wind-loosened barb tips are narrower than a pixel on distant birds.
    // In the middle range only their longest tufts affect the silhouette.
    if(ny===1&&(kind===QUILL||kind===TAIL)){
      if(nx===2)this.mid.quad(n,n+1,4);
      return;
    }
    const vane=kind===QUILL||kind===TAIL;
    const main=kind===QUILL&&abs(part)<2.5;
    const folded=main&&ny===8;
    this.subset(this.mid,n,nx,ny,stride,kind===EYE||folded?1:2,2,vane);
    this.subset(this.far,n,nx,ny,stride,kind===BODY||nx<6?2:kind===TAIL?4:3,
      kind===BODY||ny<10?2:main&&ny<20?4:3,vane);
  }
  subset(indices,n,nx,ny,stride,di,dj,vane) {
    for(let i=0,next;i<nx;i=next) {
      next=min(i+di,vane&&i<nx-1?nx-1:nx);
      const row=n+i*stride, span=(next-i)*stride;
      for(let j=0,right;j<ny;j=right) {
        right=min(j+dj,vane&&j<(ny>>1)?(ny>>1):ny);
        const a=row+j,c=row+(right===stride?0:right);
        indices.quad(a,c,span);
      }
    }
  }
  // Area-weighted normals for all overlapping grids. Only the full index
  // contributes, so reducing the draw range never changes the specular lobes.
  normals() {
    const positions=this.p, indices=this.idx.view();
    const n=new Float32Array(3*this.size);
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const ux=positions[c]-positions[b],uy=positions[c+1]-positions[b+1],uz=positions[c+2]-positions[b+2];
      const vx=positions[a]-positions[b],vy=positions[a+1]-positions[b+1],vz=positions[a+2]-positions[b+2];
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
      n[a]+=x; n[a+1]+=y; n[a+2]+=z;
      n[b]+=x; n[b+1]+=y; n[b+2]+=z;
      n[c]+=x; n[c+1]+=y; n[c+2]+=z;
    }
    for(let i=0;i<n.length;i+=3){
      const x=n[i],y=n[i+1],z=n[i+2];
      const d=1/(sqrt(x*x+y*y+z*z)||1);
      n[i]=x*d; n[i+1]=y*d; n[i+2]=z*d;
    }
    return n;
  }
  geometry() {
    const geometry = new THREE.BufferGeometry();
    const n=this.size;
    geometry.setAttribute('position', new THREE.BufferAttribute(this.p.subarray(0,n*3),3));
    geometry.setAttribute('uv', new THREE.Float16BufferAttribute(this.uv.subarray(0,n*2),2));
    geometry.setAttribute('info', new THREE.Float16BufferAttribute(this.info.subarray(0,n*4),4));
    geometry.setAttribute('pigment', new THREE.BufferAttribute(this.rgb.subarray(0,n*4),4,true));
    geometry.setAttribute('normal',new THREE.BufferAttribute(this.normals(),3));
    const high=this.idx.view(), m=this.mid.length;
    const combined=new high.constructor(high.length+m+this.far.length);
    combined.set(high); combined.set(this.mid.view(),high.length); combined.set(this.far.view(),high.length+m);
    geometry.setIndex(new THREE.BufferAttribute(combined,1));
    geometry.userData.levels=[[high.length+m,this.far.length],[high.length,m],[0,high.length]];
    geometry.setDrawRange(0,high.length);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(),.62);
    return geometry;
  }
}

// Projected size includes camera zoom as well as cropped temporal samples.
// Hysteresis prevents chattering. A small alpha readback for a trigger pull
// always uses the exact close-up mesh without changing the tracked level.
function selectDetail(mesh) {
  const viewport=new THREE.Vector4(),center=new THREE.Vector3();
  const levels=mesh.geometry.userData.levels;
  let last=1;
  mesh.onBeforeRender=function(renderer,scene,camera,geometry) {
    renderer.getCurrentViewport(viewport);
    let level=2;
    if(camera.isOrthographicCamera)level=0;
    else if(viewport.w>64) {
      center.setFromMatrixPosition(this.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const pixels=viewport.w*camera.projectionMatrix.elements[5]*.5*this.matrixWorld.getMaxScaleOnAxis()/max(.05,-center.z);
      last=level=pixels<(last===0?344:309)?0:pixels<(last===2?652:706)?1:2;
    }
    geometry.setDrawRange(levels[level][0],levels[level][1]);
  };
}

// Longitude, dorsal height, ventral height, half breadth. A single surface
// joins the keel, shoulder, stretched neck, throat, crown and the lores.
const profile = [
  [-218,-22,-22.4,.2], [-211,-12,-35,15], [-196,1,-47,30],
  [-178,18,-57,45], [-149,38,-68,59], [-115,55,-75,68],
  [-80,64,-79,74], [-39,69,-80,77], [0,71,-76,77],
  [44,68,-68,71], [81,61,-55,61], [105,51,-44,53],
  [127,43,-31,43], [145,39,-21.5,36], [161,41.3,-13.2,31.5],
  [173,44.5,-10.8,29.5], [194,50,-6.5,29.8], [215,61.9,-5.4,34.1],
  [233,69.2,-6.1,36.9], [249,71.1,-7.9,37.3], [261,68.7,-7.8,34.9],
  [271,61.8,-7.2,31.3], [280,51.8,-5.7,24.5], [288,38,-3,18.9],
  [295,28,3,11.5], [299,15,13,1]
];
// In the retrieve the shoulder is supported while the keel and throat sag.
// Shape the soft breast in the rest mesh so its normals roll into the neck.
// The eye, bill and both ends of the grip keep their original stations.
const foldedProfile=[
  ...profile.filter(([x])=>x<=44),
  [63,64.6,-65.7,66.8],[81,61,-59.1,62.3],[100,53.8,-54.9,57.1],
  [114,47.4,-49.5,51.8],[127,43,-42,46.5],[143,39.3,-31.1,40.4],
  [156,41.1,-24.9,35.5],[169,45.7,-19.1,33.2],[182,51.9,-14.6,33.3],
  [194,56.1,-11.1,33.7],[205,58.6,-8.8,33.6],[215,61.6,-7.3,34.6],
  [226,65.9,-6.4,36],[235,69.1,-6.4,36.8],
  ...profile.filter(([x])=>x>=249)
];
function skinPoint(x, theta, lift=0,form=profile) {
  const [top, bottom, width] = section(form, x);
  const c = cos(theta), s = sin(theta);
  if (x< -81 && x> -186 && c<0) {
    lift+=5.7*Math.exp(-(.0016*(x+136)**2+19*(c+.54)**2));
  }
  // The flight muscles sit forward of the lowest line of the keel.
  // The flank rounds out over the thigh, then tucks up ahead of it.
  const flying=form===profile;
  const muscle=flying?smooth(-99,5,x)*smooth(156,74,x):0;
  const hollow=flying?smooth(-167,-98,x)*smooth(35,-69,x):0;
  const tract=flying?smooth(-189,-151,x)*smooth(152,109,x):0;
  const keel = 1 - .047 * c * smooth(165,45,x);
  let y = mix(bottom,top,.5+.5*c) + lift*c, z = s*(width*keel + lift);
  if(flying && x<157){
    const co=smooth(-.31,-.96,c);
    const chest=muscle*(1.4+3.8*Math.exp(-20*(c+.69)**2));
    const groove=tract*co*Math.exp(-47*s*s);
    const line=tract*Math.exp(-43*(c+.37+.0015*x)**2);
    y+=(7.1*hollow-4.5*muscle)*co + 2.8*groove+line*1.7;
    z+=s*(chest-5.1*hollow-3.1*line);
  }
  // Continuous cheek planes and the small hollow around each eye.
  if (x>211) {
    const socket = Math.exp(-((x-265)**2 + (y-41)**2)/93);
    const cheek = Math.exp(-((x-253)**2 + (y-18)**2)/310);
    const gape = Math.exp(-((x-282)**2 + (y-7)**2)/84);
    z += s * (1.9*cheek + 2.82*gape - 1.5*socket);
  }
  return [x,y,z];
}

function contour(b, random,form=profile) {
  b.grid(86,40,(t,v,i) => {
    const x=i<50 ? mix(-218,138,i/50) : mix(138,299,(i-50)/36);
    return [skinPoint(x,TAU*v,0,form),BODY];
  },true);
  // Each feather follows the local curvature of the bird. Different tract
  // spacing on breast, cheek and nape lets the grain change gradually in flight.
  let row = 0;
  for (let x=284; x>-197;) {
    const head = smooth(133,183,x);
    const rump = smooth(-119,-192,x);
    const width = mix(18.7,7.1,head) * (1-.20*rump);
    const span = mix(35,12.4,head)*(1-.16*rump);
    const [hi,lo,r] = section(form,x);
    const count = max(10,Math.round(Math.PI*(r+(hi-lo)*.5)/width));
    const step = TAU/count;
    const phase = .51*(row++%2) + random()*.12;
    for (let j=0; j<count; ++j) {
      const theta = step*(j+phase+(random()-.5)*.19);
      const start = x + span*(random()-.5)*.17;
      const length = span*(.96 + random()*.20);
      const breadth = step*(.62 + random()*.1);
      const tilt = (random()-.5)*.27 + .28*sin(theta);
      const scale = mix(1.15,.41,head)*(.75+random()*.5);
      const id = random();
      if (start > 245 && start<288 && cos(theta)>.09 && cos(theta)<.78) continue;
      b.grid(3,head>.65?2:4,(t,v) => {
        const u = v*2-1;
        const f = t*(1-.18*u*u*t);
        const at = max(-214,start-length*f);
        const a = theta + step*tilt*t + u*breadth*(.65+.35*sin(t*2.55));
        const h = scale*(.07 + f*(1.6-.22*u*u) + .18*cos(u*3))*smooth(-214,-190,at);
        const overlap=form===profile?h*(1+(1-head)*(.18+.275*id)):h;
        return [skinPoint(at,a,overlap,form),DOWN,WHITE,u,t,.97+.06*id,id,head];
      });
    }
    x -= span*.53;
  }
}

// Exposed ends of the fine contour feathers. Narrow tips break the silhouette
// of the neck and flank without an alpha-tested fur card or a second pass.
function filaments(b,random,form=profile) {
  for(let i=0;i<1150;i++) {
    const x=i<450 ? 137+random()*121 : -187+random()*327;
    const head=smooth(124,185,x), a=random()*TAU;
    const length=(.57+random()*.71)*mix(9.3,5.1,head);
    const half=(.55+random()*.45)*.012;
    const sweep=(.033*sin(a)+(random()-.5)*.044);
    const height=(.74+random()*.43)*mix(2.53,1.1,head);
    const id=random();
    b.grid(1,1,(t,v)=>{
      const u=v*2-1;
      const p=skinPoint(x-length*t,a+sweep*t+u*half*(1-.92*t),height*(.25+t*.75),form);
      return [p,DOWN,WHITE,u,t,.947+.11*id,id,head];
    });
  }
}

// Two rows of short contour feathers share the collar. The white tips lie
// over the breast. The longer green tips of the upper row cover them in
// places, especially where the plumage turns around the side of the throat.
function collarTips(b,random,form=profile){
  const held=form===foldedProfile;
  for(let row=0;row<2;row++){
    const count=row?46:40,spacing=TAU/count;
    for(let j=0;j<count;j++){
      const id=random();
      const angle=(j+.41*row+.64*(random()-.5))*spacing;
      const arc=Math.acos(cos(angle));
      if(arc<.36)continue;
      const sweep=1.74*sin(2.39*arc+.31)-1.48*sin(arc*4.12-.78);
      const centre=159.6-(held?7.1:6.43)*cos(angle)-sweep;
      const half=spacing*(.55+random()*.36);
      const slip=(.41+.66*random())*sin(angle)*spacing*.38;
      const end=row?centre+2.83-id*id*2.69:centre-2.94-id*1.27;
      const length=(row?11.26:6.22)+random()*3.12;
      const height=(row?1.74:1.27)+random()*.4;
      const taper=.16+.32*random(),lean=.045*(random()-.5);
      b.grid(3,2,(t,v)=>{
        const u=2*v-1,q=t*(1-(.042*u*u+lean*u)*t*t);
        const a=angle+slip*q+half*u*(1-taper*t**4);
        const lift=height*smooth(.08,.97,q)*(1-.083*u*u);
        const p=skinPoint(end+length*(1-q),a,lift,form);
        return [p,DOWN,WHITE,u,t,.926+.098*id,id,row?1.22:1.43];
      });
    }
  }
}

// Small tufts at the cradle of the neck, the breast and the leading edge
// of the resting shoulder. A shared inclination keeps each tract together.
function ruffledDown(b,random) {
  for(let i=0;i<244;i++){
    const low=i<139,s=random()>.5?1:-1;
    const x=low?69+random()*115:39+random()*58;
    const angle=low?Math.PI*(.81+.19*random()):.78+random()*1.17;
    const drift=.042+.107*random(),span=.019+.033*random();
    const length=7+random()*9,height=1.94+2.43*random(),id=random();
    b.grid(2,2,(t,v)=>{
      const u=v*2-1,q=t*(1-.118*u*u);
      const at=x-length*q;
      const a=s*(angle+u*span*(1-.91*t*t)+drift*q);
      const h=height*q*(1-.19*u*u)+.212*sin(t*Math.PI);
      return [skinPoint(at,a,h,foldedProfile),DOWN,WHITE,u,t,.921+.147*id,id,smooth(133,183,at)];
    });
  }
  // The shorter chest feathers turn back over the roots of the folded
  // wing. Their tips converge on the flank, leaving the speculum exposed.
  for(const s of [-1,1])for(let row=0;row<2;row++)for(let j=0;j<12;j++){
    const f=(j+.43*row+.33*random())/11.8;
    const angle=.653+1.145*f;
    const from=81+11.1*row+11.7*random(),end=19+17*row+8*f+12*random();
    const width=.079+.032*random();
    const lift=(8.3+3.2*random()+2.1*row)*(.61+.39*sin(Math.PI*f));
    const id=random();
    b.grid(4,4,(t,v)=>{
      const u=2*v-1,q=t-.104*u*u*t**4;
      const a=s*(angle+.123*q+u*width*(.841+.16*t-.64*t**5));
      const h=(.86-.161*u*u+.12*sin(t*Math.PI))*lift*smooth(.059,.94,q);
      const p=skinPoint(mix(from,end,q),a,h,foldedProfile);
      return [p,DOWN,WHITE,u,t,.917+.082*id,id,0];
    });
  }
}

function hose(b,path,color,kind=SOLID,segments=8,steps=0,part=0) {
  const stations = path.map((p,i)=>[i/(path.length-1),...p]);
  const rows = steps || (path.length-1)*3;
  let u = null, axis, v, center, r;
  b.grid(rows,segments,(t,w,i,k)=>{
    if (!k) {
      const prev = section(stations,t-.001), next = section(stations,t+.001);
      axis=unit(add(next,prev,-1));
      if (!u) u = abs(axis[1])<.88 ? [0,1,0] : [0,0,1];
      v = unit(cross(axis,u)); u = cross(v,axis);
      center = section(stations,t); r=center[3];
    }
    const a=w*TAU;
    const p=add(add(center,u,cos(a)*r),v,sin(a)*r);
    return [p,kind,color,t,w,.92+.08*sin(t*Math.PI),0,part];
  },true);
}

function head(b,closed=false) {
  // Broad spatulate upper mandible, lower jaw and a fine cutting edge.
  const upper = [
    [268,36,9,15], [276,39,8,19], [285,34,5.6,21.5],
    [294,24.5,2,19.5], [306,13.8,-3,17.5], [322,2.1,-10,17.8],
    [337,-2.8,-16.2,18.5], [347,-6.6,-19,17.5], [355,-10.8,-20.8,13.7],
    [360,-16.8,-21.7,8.1], [361.5,-20.8,-21.8,1]
  ];
  const lower = [
    [270,10,-3,17], [281,7.,-5.6,20], [294,2,-8.9,19],
    [312,-5.4,-14.5,16.9], [334,-15,-21.7,17.9], [347,-19,-24.9,16],
    [355,-20.8,-24.3,11], [359,-21.6,-22.5,1]
  ];
  function mandible(table,lo) {
    b.grid(34,28,(t,v)=>{
      const x=mix(table[0][0],table[table.length-1][0],t);
      const [top,base,w]=section(table,x);
      const c=cos(v*TAU), s=sin(v*TAU);
      const h=lo ? .87+.13*max(0,c)+.87*min(0,c) : .085+.915*pow(max(0,c),1.18)+min(c,0)*.085;
      const y=mix(base,top,h);
      return [[x,y,s*w],BILL,lo?[172,103,48]:[254,182,51],t,h,1,0,lo ? 1:0];
    },true);
  }
  mandible(upper,false); mandible(lower,true);
  if(!closed) {
    // The tongue follows the lower mandible. The dark flexible commissure
    // closes the two corners of the mouth as the bill opens during a call.
    b.grid(14,16,(t,w)=>{
      const x=278+t*68;
      const [surface]=section(lower,x);
      const radius=(.52+.48*sin(Math.PI*t))*(1.-.84*smooth(.88,1,t));
      const u=sin(w*TAU),r=cos(w*TAU);
      const y=surface+.27+radius*(2.25*r+abs(u)*1.14+.47)-(1-t)*1.07;
      return [[x,y,13.15*radius*u],ORAL,[165,74,53],t,w,.93,0,0];
    },true);
    for(const s of [-1,1]){
      b.grid(7,6,(t,w)=>{
        const curve=sin(Math.PI*w);
        const x=277+t*(29-8.8*curve-4.6*w);
        const [,base,width]=section(upper,x);
        const z=(width-1.31-1.48*t-5*t*t-2.43*curve)*s;
        return [[x,base+1.63-3.26*w,z],ORAL,[83,37,26],t,w,.94,0,1];
      });
    }
  }
  for (const s of [-1,1]) {
    hose(b,[[275,7.8,s*19.5,.81],[285,5.5,s*21.3,.98],[294,1.9,s*19.5,.84],[311,-5.0,s*17.5,.78],
      [335,-15.5,s*18.3,.77],[349,-19.5,s*16.6,.69],[358,-21.5,s*10,.45]],[47,27,16]);
    const origin=[265,40.5,(closed?29.23:28.63)*s], span=closed?1.21:1.013;
    const h=unit([1,.02,-.387*s]), v=unit([-.12,1,-.29*s]), n=unit([.34,.34,s]);
    const rings = [[0,4.29],[.39,4.12],[.64,3.74],[.86,3.16],[.916,3.02],[1.03,3.26],[1.14,2.84],[1.42,-1.4]];
    b.grid(rings.length-1,30,(t,a,i)=>{
      const [r,depth]=rings[i];
      const x=r*cos(a*TAU),y=r*sin(a*TAU);
      const p=add(add(add(origin,h,span*x*7.6),v,span*(y*(1-.071*x*x)-.036*x)*6.2),n,depth);
      return [p,EYE,WHITE,x,y,1,0,s];
    },true);
  }
}

function feet(b, phase) {
  for (const s of [-1,1]) {
    // Tarsus folds back alongside the tail. The two web panels share the
    // middle toe and bow in the airflow, with a scallop at the trailing edge.
    const tucked = s<0?1:0;
    const lift = tucked*7;
    const heel = [-178+6*tucked,-57+lift,s*(49-3*tucked)];
    const flesh = [218,75,32];
    hose(b,[[-125,-28,s*44,9.1],[-137,-41+lift*.35,s*55,7.8],[-144,-48+lift*.68,s*59,5.9],
      [-149,-54+lift,s*59,6.5],[-156,-56+lift,s*56,5.2],[-166+4*tucked,-56+lift,s*52,4.6],
      [...heel,5.9]],flesh,LEG,13,23);
    const ends = [[-225,-57+lift,s*26],[-246,-62+lift,s*47],[-231,-63+lift,s*66]];
    if(tucked)for(const p of ends){p[0]+=12; p[1]+=4; p[2]*=.92;}
    const toe=(j,t)=>{
      const p=lerp3(heel,ends[j],t);
      p[1] -= sin(Math.PI*t)*(3.5+j) + 2*sin(phase+s)*t;
      p[2] += s*sin(t*Math.PI)*1.3;
      return p;
    };
    for (let j=0; j<2; ++j) {
      b.grid(8,6,(u,v)=>{
        const t = u*(.976 - .116*sin(Math.PI*v));
        const p=lerp3(toe(j,t),toe(j+1,t),v);
        p[1]+=sin(v*Math.PI)*t*4;
        return [p,LEG,[191,58,26],t,v,.86+.12*t,0,1];
      });
    }
    for (let j=0; j<3; ++j) {
      const r = j===1?3.1:2.7;
      hose(b,[[...heel,4.1],[...toe(j,.3),r],[...toe(j,.7),r-.25],[...toe(j,1),1.66]],
        [227,85,36],LEG,8,13);
      hose(b,[[...toe(j,.972),1.65],[...toe(j,1.02),1.3],[...add(toe(j,1.055),[0,-1.5,0]),.25]],[85,48,32],SOLID,6,3);
    }
    hose(b,[[...heel,3.4],[...add(heel,[-6,2,-4*s]),2.1],[...add(heel,[-12,8,-4*s]),.68]],flesh,LEG,7);
  }
}

// A few edge barbs have separated from a vane. Anchor each small bundle to
// actual edge vertices, including wear and camber. It shares the vane ID,
// hinge weights and loading so the strands follow their parent in a turn.
function barbTips(b,start,n,m,right,side,part,color,id,tail) {
  const primary=part===0;
  const stride=primary?2*m:m+1;
  const sample=(row,edge)=>{
    const i=min(n-1,Math.floor(row)),f=row-i;
    const a=start+i*stride+(edge<0?0:m),c=a+stride;
    const p=b.p,uv=b.uv,half=THREE.DataUtils.fromHalfFloat;
    return [mix(p[a*3],p[c*3],f)*1000,mix(p[a*3+1],p[c*3+1],f)*1000,
      mix(p[a*3+2],p[c*3+2],f)*1000,mix(half(uv[a*2+1]),half(uv[c*2+1]),f)];
  };
  const random=rng(1+Math.floor(id*268351));
  const count=primary?3:part===1?2:1;
  for(let k=0;k<count;k++){
    const edge=primary?(k===2?1:-1):(random()<.5?-1:1);
    const along=n*(.57+random()*.31)+(k===0?.35:0);
    const len=primary?.63+.77*random():.37+.34*random();
    const reach=(primary?1.86:1.28)*(.51+random()*.92);
    const fan=(primary?4:2)+Math.floor(random()*(primary?3:2));
    const bend=(random()-.5)*1.28;
    for(let r=0;r<fan;r++){
      const first=min(n-.391,along+.105*r+.109*random());
      const length=min(n-first,len*(.61+.43*random()));
      const width=.27+.41*random(),lift=bend+(random()-.5)*.48;
      const gap=reach*(.44+.74*random());
      const steps=gap>1.39?2:1;
      b.grid(steps,1,(t,v)=>{
        const at=sample(first+t*length,edge);
        const amount=-.61+gap*t*(.64+.36*t)+(v-.5)*width*(1-.923*t);
        const p=[at[0]+edge*right[0]*amount,at[1]+lift*t*t,at[2]+edge*side*right[2]*amount];
        return [p,tail?TAIL:QUILL,color,edge*(.986+.11*t),at[3],.956,id,part];
      });
    }
  }
}

// One cambered vane. The leading and trailing webs have different widths.
// The vane twists across its shaft so that adjacent feathers overlap in depth.
function vane(b,random,side,root,tip,half,part,color,sweep,arch,tail=false) {
  const primary = part===0, long = abs(part)<=2;
  const delta = add(tip,root,-1);
  const right = unit([delta[2],0,-delta[0]]);
  const feather = primary?Math.round((290-root[2])*9/61):0;
  const id = (random()+.618034*feather)%1, layer=part<0?-1:1;
  const rectrix=tail&&part===1, secondary=!tail&&part===1;
  const outer=primary?smooth(359,452,tip[2]):0;
  const outward=rectrix?Math.sign(tip[2]):1;
  const tilt = (tail ? -.148*outward : primary ? -.125 : -.095) * layer;
  const bias = primary ? .29+.155*outer : rectrix ? .172*outward : .097;
  const n = primary ? 15 : (long||tail ? 8 : 6);
  const m = primary ? 12 : long&&!tail ? 10 : tail ? 6 : 4;
  const flight=!tail&&long;
  // The narrow leading web and broad trailing web wear at different rates.
  // Keep a continuous rachis. A few separated barbs cut back into the wider
  // web at an angle. The two faces use identical seam and notch positions.
  const length=Math.hypot(...delta);
  const biasTip=(.5-id)*.49;
  const point=primary?mix(.738+.19*id,.924,outer):
    rectrix?.623+.187*id:secondary?.476+.221*id:part===6?.938:.35+.33*id;
  const power=primary?mix(5.4+id,3.69+1.68*id,outer):rectrix?4.9+1.7*id:5.1+1.4*id;
  const notchSide=id<.82?-1:1;
  const notchAt=.733+.162*(.5+.5*cos(id*151.1));
  const notchWidth=.002+.003*id;
  const cut=primary&&cos(id*72.7)>.18?.081+.15*id:0;
  const edgeBow=primary?.017+.016*id:rectrix?.059+.034*id:.052+id*.021;
  const flex=primary?(2.19+1.49*outer)*sin(id*31.):rectrix?1.37*cos(id*18.):.38*sin(id*16.);
  const torsion=primary?.14*sin(id*21.68)-.021:.026*cos(id*35.4);
  const start=b.size;
  // Outer feathers have two joined surfaces around a raised, flexible
  // rachis. The cambered section remains visible even exactly edge-on.
  b.grid(n,primary?2*m:m,(t,v,i,j)=>{
    const underside=primary&&j>m;
    const across=underside?2*m-j:j;
    const s=primary ? 2*across/m-1 : 2*v-1;
    const u=flight ? Math.sign(s)*pow(abs(s),1.66) : s;
    if(primary&&cut){
      // Three close stations put the barb separation in the geometry.
      // The split follows the same trajectory as the rest of the feather.
      const lean=.068*abs(u)*smooth(0,10,i)*smooth(15,12,i);
      t=(i<10?i*(notchAt-notchWidth)/10:i<=12?notchAt+(i-11)*notchWidth:
        mix(notchAt+notchWidth,1,(i-12)/3))+lean;
    }
    const edge=abs(u);
    const slit=(i===11&&u*notchSide>0)?cut*smooth(.43,1,edge):0;
    const shoulder=1-.16*outer*smooth(.56,.8,t)*max(0,u);
    const taper = (1-point*pow(t,power))*shoulder;
    const span = u*half*(1-bias*u)*(.51+.49*smooth(0,.38,t))*taper*(1-slit);
    const nick = (i===n && long && id>.38 && across===1+Math.floor(id*m*.31)) ?
      (primary?.012:.018)*id : 0;
    const time = t - edgeBow*pow(t,4)*(u*u+biasTip*u) - nick;
    let p=lerp3(root,tip,time);
    const bow = sin(time*Math.PI);
    const curve=primary?outer*(.045*length)*smooth(.61,.92,time)*(time-1)*3.6:0;
    p=add(p,right,span+sweep*bow+curve);
    const camber=primary ? .024 : flight ? .057 : .081;
    p[1]+=arch*bow + half*camber*(.55-u*u)*taper*layer + span*tilt;
    p[1]+=flex*pow(time,3)*(.81+.19*u)+span*torsion*smooth(.53,.97,t);
    // The rachis protrudes below the vane and thins towards its tip.
    if(primary) {
      const web=pow(max(0,1-u*u),.67);
      const shaft=1-smooth(.015,.24,abs(u));
      const depth=(1-.37*t*t)*(1-smooth(.916,1,t))*smooth(0,.105,t);
      p[1]+=(underside?-1:1)*depth*(1.12*web+.74*shaft)-.38*shaft*(1-.66*t);
    } else if(flight) p[1]-=.51*(1.-.78*t)*(1.-smooth(.0,.11,abs(u)));
    if ((j===0||j===m) && i && i<n) {
      const fade=primary?(.32+.71*taper)*(cut&&abs(i-11)<=1?.18:1):1;
      p=add(p,right,(random()-.5)*(long?1.51:1.02)*fade);
      p[1]+=(random()-.5)*(flight ? .32 : .52)*fade;
    }
    p[2]*=side;
    const shade = abs(part)>=3 ? (.972+.055*id)*(1-.051*u*u) : (.955+.098*id)*(1-.13*u*u);
    return [p,tail?TAIL:QUILL,color,u,t,shade,id,part];
  },primary);
  if(primary||secondary||rectrix||(!tail&&abs(part)===3&&id>.42))
    barbTips(b,start,n,m,right,side,part,color,id,tail);
}

function stern(b,random) {
  // Overlapping pairs of rectrices. Outer vanes sit lower and are shorter.
  // Worn tips, the asymmetry of the feet and a little shear break the fan.
  for (let i=0; i<18; ++i) {
    const f=2*i/17-1;
    const x = -287 + 74*pow(abs(f),2.22)+4.6*f+5.2*sin(i*2.17)+random()*5;
    const z = 108*f+5*f*f+2.13*cos(i*3.6)+1.7*sin(i*2.2);
    const y = -22-7.3*f*f+1.45*sin(i*2.83)+2.75*f;
    const hue = lerp3([116,93,85],[187,143,118],abs(f));
    vane(b,random,1,[-153,3-6*f*f,f*27],[x,y,z],15.75+1.4*sin(i*1.81),
      1,hue,f*4.73+sin(i*2.17),-1.7-3.3*f*f,true);
  }
  for (const s of [-1,1]) {
    for (let i=0; i<5; ++i) {
      const f=i/4;
      vane(b,random,s,[-151,-12-9*f,7+f*23],[-278+51*f+4.8*sin(i*3.7+s),-34-7*f,3+f*31],10.6,
        2,[28,25,28],f*3,-7,true);
      vane(b,random,s,[-119,44-12*f,6+f*27],[-243+31*f,1-10*f,3+f*41],10.6,
        2,[39,45,40],f*4,1,true);
    }
    // Characteristic upward-curling black central tail feathers.
    const arc = [[0,-153,29],[.36,-209,8],[.61,-238,1],[.76,-249,6],
      [.85,-248,13],[.93,-242,16],[1,-236,13]];
    b.grid(21,8,(t,v)=>{
      const [x,y]=section(arc,t), a=TAU*v, u=cos(a);
      const before=section(arc,t-.001), after=section(arc,t+.001);
      const dx=after[0]-before[0],dy=after[1]-before[1];
      const breadth=(11-4*t)*(1-.92*smooth(.84,1,t));
      const h=sin(a)*breadth*.21 / Math.hypot(dx,dy);
      const z=6+u*breadth;
      return [[x-dy*h+2*s,y+dx*h+u*breadth*.29+s*1.7,z*s],TAIL,[23,32,30],u,t,1,0,3];
    },true);
    // Long scapulars bridge the shoulder to the lower back.
    for (let i=0;i<6;++i) {
      const f=i/5;
      vane(b,random,s,[32,61-f*4,18+22*f],[-132+27*f,47-4*f,17+45*f],
        10.5,4,lerp3([73,65,56],[120,105,87],f),4,13+2*f,true);
    }
  }
}

// Radius, leading edge, trailing edge of muscle, height, half thickness.
const wingSection = [
  [9,63,-77,36,9.5],[27,74,-81,42,16.8],[49,81,-73,47,20.1],[72,71,-61,50,18.7],[102,57,-50,53,16],
  [131,64,-41,55,15.1],[155,78,-32,53,14.1],[174,76,-23,49,12.8],[194,72,-14,46,11.6],
  [230,68,4,45,10.4],[253,65,16,44,9.8],[272,64,27,43,8.2],
  [297,62,33,42,6.1],[320,59,40,41,4.1],[337,54,47,40,1.1]
];
function wing(b,random,s) {
  b.grid(42,20,(t,v)=>{
    const z=mix(9,337,t);
    const [lead,rear,height,thick]=section(wingSection,z);
    const w=.5+.5*cos(v*TAU), x=mix(rear,lead,w);
    const y=height+sin(v*TAU)*thick*(.68+.48*w) + (w-.5)*3;
    return [[x,y,z*s],MANTLE,[158,137,116],t,w,1,0,0];
  },true);

  // Ten primaries. The wrist carries the outermost shafts, which turn back
  // progressively along the hand instead of radiating from the shoulder.
  // Individual primaries seen in plan. P9 reaches furthest. P10 bends away
  // at the leading edge, P8 and P7 form a pair, and P6 has a shorter web.
  const tips = [[44,447,36.8],[23,460,32.7],[5,456,30.9],[-8,442,31.5],[-26,430,29.8],
    [-35,405,31.2],[-47,388,32.3],[-51,361,32.6],[-62,337,34.9],[-65,307,35.1]];
  for (let i=0; i<10; ++i) {
    const f=i/9, [tx,tz,ty]=tips[i],wear=random()-.5;
    const bend=cos(i*2.33+.47*s);
    const tip=[tx+4.3*wear,ty+1.36*bend,tz+4.7*wear+1.27*bend];
    vane(b,random,s,[44-22*f,41-2*f,290-61*f],tip,
      mix(13.3,21.4,f)+.84*bend,0,lerp3([71,58,47],[118,92,79],f),7-10*f+bend,2.7-.6*bend);
  }
  // Secondaries carry the metallic speculum and its two white bars.
  for (let i=0; i<15; ++i) {
    const f=i/14, tz=87+200*f;
    const tip = [-123 + 55*smooth(0,.77,f) + random()*7.1,37+2*f+1.15*sin(i*2.13),tz+2.26*sin(2.36*i)];
    vane(b,random,s,[14+f*15,43,65+f*166],tip,15.5+f*1.6,1,
      lerp3([100,85,71],[96,80,68],f),-4,1.5);
  }
  for (let i=0; i<5; ++i) {
    const f=i/4;
    vane(b,random,s,[-10,50+2*f,40+40*f],[-152+19*f,28+11*f,53+47*f],17.2,
      2,lerp3([103,89,76],[130,116,104],f),3,3);
  }
  // Dorsal and ventral covert rows have different pigments and lie on
  // opposite sides of the remiges. The smallest row wraps the leading edge.
  for (const layer of [-1,1]) for (let row=0; row<3; ++row) {
    const count=[17,21,24][row];
    for (let j=0; j<count; ++j) {
      const f=(j+random()*.49)/(count-1);
      const z=mix(56,285-min(2,row)*5,f);
      const [lead,rear,h,thick]=section(wingSection,z);
      const wrist = smooth(176,317,z);
      const reach = [116,87,61][row]*(1-.27*wrist-.10*f);
      const start=lead-(1-row*.42)*28;
      const end = lead - reach + (random()-.5)*(row?15:11)+4.46*sin(1.46*j+row);
      const tz = z + mix(10,45,wrist)*(1-row*.18) + (random()-.5)*6;
      const baseY = h + thick*layer*(.71-.21*row);
      const ty = h - wrist*4 + layer*(thick*(.34+row*.35)+.6);
      const col = layer===1 ? [[124,106,92],[158,128,103],[169,144,123]][row]
        : [[196,141,107],[218,156,115],[234,169,124]][row];
      vane(b,random,s,[start,baseY,z],[end,ty,tz],([14,12.3,11][row]+2*wrist+random()*1.3),
        layer*(row+3),col,-2,layer*(4.2-1.2*wrist));
    }
  }
  // The carpal fan follows the hand rather than the forearm. Its narrow,
  // overlapping coverts round over the last joint and hide the hard change
  // in direction between the leading edge and the long primary shafts.
  const carpal=rng(s>0?8134:8177);
  for(const layer of [-1,1])for(let k=0;k<7;k++){
    const f=k/6,offset=carpal()-.5;
    const z=271-42*f+offset*4;
    const root=[57-36*f,42+layer*(6.4+2.2*f),z];
    const tip=[43-79*f+1.96*offset,37+layer*(3.67+.92*f),348-63*f+offset*8];
    const color=layer<0?lerp3([169,115,81],[202,147,112],f):
      lerp3([92,78,68],[142,116,95],f);
    vane(b,carpal,s,root,tip,9.74+f*1.84,layer*4,color,2.74-5.23*f,layer*3.49);
  }
  // Small projecting alula by the wrist.
  for (let i=0;i<3;i++)
    vane(b,random,s,[61-i*6,45,221],[73-i*12,49-i*3,257+i*8],3.7,6,[71,58,47],1,1);
  // Axillaries taper into the flank, below the innermost secondaries.
  for(let j=0;j<6;++j) {
    const f=j/5,a=sin(2.18*j+.27*s);
    vane(b,random,s,[41+4.2*a-8*f,33+1.7*a+4.1*f,46+34*f],
      [-126+71*f+3*a,21+10*f,76+53*f+1.68*a],
      12.1,-7,lerp3([85,62,47],[179,124,94],f),-4,-4.2);
  }
  // A shorter tract covers the junction of the axillaries and the warm
  // underwing. Its tips turn back and out from the fold of the shoulder.
  for(let j=0;j<7;j++){
    const f=j/6,r=carpal()-.5;
    vane(b,carpal,s,[58-15*f+2*r,33+5*f,49+69*f+4*r],
      [-41+27*f+11*r,19+13*f+3*r,64+76*f+4*r],
      11.8+2*r,-6,lerp3([96,62,41],[204,149,113],f),-3.3,-4.5);
  }
  // The wrist bulge and the crescent of feathers over the leading edge
  // follow the elbow. These short vanes sit outside the deeper coverts.
  for(let j=0;j<18;++j) {
    const z=51+11.3*j+random()*4.8;
    const [lead,,h,thick]=section(wingSection,z);
    const tz=z+mix(4,13,smooth(148,245,z));
    const len=25+random()*12;
    const shoulder=1-smooth(61,133,z);
    vane(b,random,s,[lead-4-5.2*shoulder,h-(.11-.15*shoulder)*thick,z],
      [lead-len-4.1*shoulder,h-thick*(.96-.054*shoulder),tz],
      9.2+2.8*random(),-8,lerp3([191,137,106],[219,164,123],random()),1.2,-4.1);
  }
  // Scalloped lesser coverts follow the elliptical leading edge all the
  // way around the carpal joint, including its convex dorsal surface.
  for(let k=0;k<23;k++){
    const id=random(),root=31+k*12.1+2.6*(id-.5);
    const length=.163+.08*random()+.19*smooth(156,283,root);
    const span=8.7+random()*2.7,drift=6.1+smooth(102,253,root)*9.7;
    const hue=lerp3([123,103,86],[164,137,114],random());
    b.grid(5,4,(t,v)=>{
      const u=2*v-1,along=t*(1-.082*u*u*t*t);
      const z=root+drift*along+u*span*(.8+.29*sin(t*2.81))*(1-.52*t**6);
      const [lead,rear,h,thick]=section(wingSection,z);
      const f=length*along*along,w=1-f;
      const x=mix(rear,lead,w)-.48*(along-1);
      const y=h+2*sqrt(w*f)*thick*(.68+.48*w)+3*(w-.5)+
        (.86+.62*sin(along*Math.PI)+.39*u)*(1-.43*along);
      return [[x,y,s*z],QUILL,hue,u,t,.934+.17*id,id,8];
    });
  }
  // Tertial coverts slide under the scapulars at the wing root.
  for(let j=0;j<7;j++){
    const f=j/6;
    vane(b,random,s,[38+f*17,60+2*f,37+48*f],[-111+f*47,46+8*f,68+65*f],
      13.5,4,lerp3([109,94,83],[141,122,102],f),-4,12.1+2.7*f);
  }
}

// A shared, mipmapped noise tile supplies sub-pixel barb and down detail.
// It deliberately averages to a neutral value when the bird is far away.
let grain;
function noiseTile() {
  if (grain) return grain;
  const r=rng(391), data=new Uint8Array(256*256*4);
  for (let i=0;i<data.length;++i) data[i]=r()*256;
  // A periodic relief field in alpha: overlapping, irregular little blade tips,
  // with a dark vane edge and a raised margin. Mipmaps filter the finest rows.
  for (let i=3;i<data.length;i+=4) data[i]=128;
  for(let i=0;i<13;i++) for(let j=0;j<17;j++) {
    const x=256*(i+.48*(r()-.5))/13, y=256*(j+.51*(i%2)+.42*(r()-.5))/17;
    const len=15+10*r(),half=8+5*r(),tilt=(r()-.5)*.51,tone=(r()-.5)*46;
    for(let u=-25;u<19;u++) for(let v=-20;v<=20;v++) {
      const f=u/len,g=(v-u*tilt)/half;
      const d=sqrt(min(0,f)**2+g*g);
      if(d>1||f>.75) continue;
      const index=(((Math.round(y+v)&255)*256+(Math.round(x+u)&255))<<2)+3;
      const edge=smooth(.58,.88,d)*(1-smooth(.88,1,d))*(.41+.59*smooth(.04,.73,g));
      const vane=.5+.5*cos(34*f-11*abs(g));
      const shaft=1-smooth(.016,.149,abs(g));
      const profile=102+tone+edge*91-57*smooth(.85,1,d)+vane*34+shaft*28;
      const alpha=(1-smooth(.18,.75,f))*(1-smooth(.964,1,d));
      data[index]=min(255,max(0,mix(data[index],profile,alpha)));
    }
  }
  grain = new THREE.DataTexture(data,256,256,THREE.RGBAFormat);
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.magFilter=THREE.LinearFilter;
  grain.minFilter=THREE.LinearMipmapLinearFilter;
  grain.generateMipmaps=true;
  grain.needsUpdate=true;
  return grain;
}

const common = `
uniform bool held;
varying vec3 vMM;
varying vec3 vN;
varying vec3 vView;
varying vec3 vDorsal;
varying vec4 vParams;
varying vec4 vColor;
varying vec2 vCoord;
varying float vShade;
varying vec2 vContact;
`;

const vertexShader = common+`
attribute vec4 info;
attribute vec3 pigment;
${featherShape}
uniform mat4 rig[8];
uniform vec3 flex;
uniform vec3 motion;
uniform vec3 thorax;
uniform vec3 localSun;
uniform mat4 neckFrame;
uniform mat4 headFrame;
uniform mat4 tailFrame;
uniform vec4 mouth;
uniform vec4 face;
uniform vec4 legs[2];
uniform vec4 flow[2];

// Soft shadow of a moving proximal wing projected into its own local plane.
float shadeWing(vec3 p, mat4 pose, float side) {
  vec3 q=(p-pose[3].xyz)*mat3(pose);
  vec3 d=localSun*mat3(pose);
  float h=45.-q.y;
  float t=h*d.y/(d.y*d.y+.004);
  q+=t*d;
  float softness=5.7+max(0.,t)*.086;
  // The shadow narrows at the elbow, then broadens under the wrist.
  // Its leading and trailing margins have different curves.
  float span=side*q.z;
  float elbow=smoothstep(61.,112.,span)*(1.-smoothstep(112.,161.,span));
  float front=76.-18.*elbow;
  float back=-127.+59.*smoothstep(72.,217.,span);
  float edge=max(max(back-q.x,q.x-front),abs(span-121.)-75.);
  return (1.-smoothstep(-softness,softness,edge))*smoothstep(0.,13.,t);
}
void airbornePose() {
  vec3 p=position*1000.;
  vMM=p;
  smoothDown(p);
  vec3 n=normal;
  vec3 up=vec3(0.,1.,0.);
  vShade=0.;
  vContact=vec2(0.);
  if(info.x>1.5 && info.x<3.5) {
    // Blend the shoulder, elbow, wrist and distal hand transforms using
    // anatomical span stations. The same skinning moves shafts and coverts.
    int k=p.z>0. ? 4 : 0;
    float z=abs(p.z);
    float e=smoothstep(109.,190.,z);
    float w=smoothstep(221.,295.,z);
    float d=smoothstep(300.,384.,z);
    mat4 pose=(1.-e)*rig[k] + (e-w)*rig[k+1] + (w-d)*rig[k+2] + d*rig[k+3];
    // Loose shoulder skin forms a rounded fillet into the body at high lift.
    float shoulder=smoothstep(9.,58.,z);
    pose=(1.-shoulder)*mat4(1.)+shoulder*pose;
    vec4 air=p.z>0.?flow[1]:flow[0];
    float drag=smoothstep(268.,463.,z);
    float longVane=1.-smoothstep(1.2,3.,abs(info.w));
    float freeEnd=uv.y*uv.y*longVane*step(info.x,2.5);
    // Spanwise bend and torsion in the primary shafts. The pressure bends
    // the trailing webs more than the leading edge, including in a glide.
    float flexion=air.x*(.49+drag*.58);
    float twist=drag*air.z;
    p.y+=drag*drag*air.x*.52+freeEnd*(flexion*(.53-.0026*p.x)
      +uv.x*twist*10.+drag*(info.z-.5)*air.w);
    p.x+=drag*air.y*(p.x-6.);
    n.x-=(freeEnd*twist-.0026*flexion)*n.y;
    n.z-=sign(p.z)*drag*air.x*.009*n.y;
    p=(pose*vec4(p,1.)).xyz;
    n=mat3(pose)*n;
    up=mat3(pose)*up;
    // Ellipsoidal body volume against the sun seen from either wing.
    vec3 ellipsoid=vec3(181.,72.,77.);
    vec3 q=(p+vec3(42.,4.,0.))/ellipsoid;
    vec3 ray=localSun/ellipsoid;
    float t=max(0.,-dot(q,ray)/dot(ray,ray));
    vShade=1.-smoothstep(.77,1.16+t*.001,length(q+t*ray));
  } else {
    float aft=smoothstep(139.,287.,-p.x);
    p.y+=aft*flex.x;
    p.z+=aft*flex.z;
    if(info.x<1.5){
      float breast=smoothstep(-134.,8.,p.x)*(1.-smoothstep(47.,139.,p.x));
      float keel=breast*(1.-smoothstep(-52.,53.,p.y));
      p.y+=thorax.x*breast+thorax.y*keel*p.y;
      p.z+=keel*(thorax.y*p.z+thorax.z*p.y);
      n.y-=keel*thorax.z*n.z;
    }
    if(info.x>3.5 && info.x<4.5) {
      p.z*=1.+motion.y*aft;
      p.y+=p.z*aft*motion.z;
      p.y+=aft*aft*flex.y*(info.z-.5);
      p=mix(p,(tailFrame*vec4(p,1.)).xyz,aft);
      n=mix(n,mat3(tailFrame)*n,aft);
    } else if(info.x>4.5 && p.x< -170.) {
      p.y+=motion.x*smoothstep(170.,244.,-p.x)*sign(p.z);
    }
    if (info.x>4.5 && p.x< -116.) {
      vec4 leg=p.z>0.?legs[1]:legs[0];
      float ankle=smoothstep(121.,165.,-p.x);
      float toes=smoothstep(167.,227.,-p.x);
      vec2 pivot=vec2(-134.,-43.);
      mat2 kick=mat2(leg.x,leg.y,-leg.y,leg.x);
      vec2 heel=vec2(-59.,sign(p.z)*47.);
      float tilt=leg.w*toes;
      mat2 web=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt));
      p.yz=web*(p.yz-heel)+heel;
      n.yz=web*n.yz;
      // The web folds along the middle toe when the feet trail the tail.
      // The same fold keeps the claw, toe pads and web seams connected.
      float tuck=toes*(1.-clamp(leg.z,0.,1.));
      p.y+=.142*abs(p.z-heel.y)*tuck;
      p.z+=(p.z-heel.y)*(leg.z*toes*.34-.174*tuck)+sign(p.z)*leg.z*ankle*9.6;
      p.xy=mix(p.xy,kick*(p.xy-pivot)+pivot,ankle);
      n.xy=mix(n.xy,kick*n.xy,ankle);
    }
    // Vestibular compensation keeps the visual plane nearly level through a
    // bank. Spread rotation along the cervical column to preserve the collar.
    if(p.x>65.) {
      p.x-=.185*max(0.,p.x-281.);
      if(info.x<1.5) {
        float throat=smoothstep(143.,195.,p.x)*(1.-smoothstep(210.,253.,p.x));
        p.y-=throat*mouth.w*(1.-smoothstep(1.,29.,p.y));
        p.z+=throat*mouth.w*p.z*.011;
      } else if((info.x>5.5 && info.x<6.5 && info.w>.5) || info.x>8.5) {
        float weight=1.;
        if(info.x>8.5) {
          weight=info.w>.5?uv.y:1.;
          if(info.w<.5) p.y-=2.95*(1.-mouth.z);
        }
        mat2 jaw=mat2(mouth.x,mouth.y,-mouth.y,mouth.x);
        vec2 hinge=vec2(277.,8.);
        p.xy=mix(p.xy,jaw*(p.xy-hinge)+hinge,weight);
        n.xy=mix(n.xy,jaw*n.xy,weight);
      } else if(info.x>7.5 && info.x<8.5) {
        p.z-=sign(p.z)*face.x*(2.17-.84*dot(uv,uv));
      }
      p.y+=11.5*smoothstep(65.,177.,p.x)+
           6.*smoothstep(65.,165.,p.x)*(1.-smoothstep(165.,239.,p.x));
      float a=smoothstep(87.,168.,p.x);
      float b=smoothstep(191.,249.,p.x);
      mat4 neck=(1.-a)*mat4(1.)+(a-b)*neckFrame+b*headFrame;
      p=(neck*vec4(p,1.)).xyz;
      n=mat3(neck)*n;
    }
    if(p.x < 147.) {
      vShade=max(shadeWing(p,rig[0],-1.),shadeWing(p,rig[4],1.));
      // Signed distance to the innermost flight feathers, evaluated in the
      // moving shoulder frame. A folded wing casts a thinner contact shadow.
      mat4 shoulder=p.z<0. ? rig[0] : rig[4];
      vec3 q=(p-shoulder[3].xyz)*mat3(shoulder);
      float z=abs(q.z);
      float lower=19.9+13.3*pow(clamp((q.x+119.)/176.,0.,1.),2.74)+.17*max(0.,z-68.);
      float proximity=smoothstep(42.,61.,z)*(1.-smoothstep(95.,131.,z))*
        smoothstep(-144.,-95.,q.x)*(1.-smoothstep(46.,78.,q.x));
      vContact=vec2(lower-q.y+1.15*sin(q.x*.135),proximity);
    }
  }
  if(hen) p.x-=7.2*smoothstep(112.,246.,vMM.x);
  vec4 world=modelMatrix*vec4((hen?.000946:.001)*p,1.);
  vN=mat3(modelMatrix)*n;
  vDorsal=mat3(modelMatrix)*up;
  vView=cameraPosition-world.xyz;
  vParams=info;
  vColor=vec4(pigment,info.y);
  vCoord=uv;
  gl_Position=projectionMatrix*viewMatrix*world;
}
${carriedVertex}
void main(){
  if(held) retrievePose();
  else airbornePose();
}
`;

const fragmentShader = common+`
${cinema?biteShader+cloudFieldGLSL:''}
uniform sampler2D grainMap;
uniform vec2 wingLift;
uniform vec4 face;
uniform vec4 mouth;
uniform vec3 sun;
vec3 noiseAt(vec2 a) { return texture2D(grainMap,a/256.).rgb-.5; }
float sat(float x) { return clamp(x,0.,1.); }
float band(float a, float b, float v, float w) {
  return smoothstep(a-w,a+w,v)*(1.-smoothstep(b-w,b+w,v));
}
${plumageFunctions}
void main() {
  float kind=vParams.x, part=vParams.w, id=vParams.z;
  vec3 p=vMM;
  vec2 uv=vCoord;
  float u=uv.x, t=uv.y;
  vec3 V=normalize(vView);
  vec3 N=normalize(vN)*(gl_FrontFacing?1.:-1.);
  vec3 H=normalize(V+sun);
  float nv=sat(dot(N,V)), nl=dot(N,sun), nh=sat(dot(N,H));
  float rim=pow(1.-nv,3.);
  float sky=sat(.5+.5*N.y);
  vec3 albedo=vColor.rgb, gloss=vec3(0.);
  float occlusion=1., translucence=0., gain=vColor.w, shadow=vShade;

  if(kind<1.5) {
    float neck=smoothstep(124.,179.,p.x);
    float y0=mix(-4.,26.,smoothstep(96.,226.,p.x))-11.2*smoothstep(265.,296.,p.x);
    float arc=atan(abs(p.z),p.y-y0);
    float across=arc*49.;
    vec2 a=vec2(p.x+2.6*sin(arc*3.8),across+.082*p.x+1.52*sin(p.x*.067));
    // At the bridge the cylindrical texture would converge to a point.
    // Turn the grain up the forehead before the facial section closes.
    float bridge=smoothstep(257.,289.,p.x)*smoothstep(.059,.943,cos(arc));
    a=mix(a,vec2(267.+.63*(p.x-264.)-.79*(p.y-45.),23.+1.68*abs(p.z)),bridge);
    vec3 fleck=noiseAt(a*vec2(.64,2.85));
    vec3 tufts=noiseAt(a*vec2(.264,.44));
    vec3 fine=noiseAt(a*vec2(1.34,3.2)+tufts.xy*.42);
    float relief=texture2D(grainMap,(a*vec2(2.21,2.98)+tufts.xy*1.7)/256.).a;
    float fuzz=texture2D(grainMap,(a*vec2(4.52,3.73)+fleck.rg*.85)/256.).a;
    relief=mix(relief,fuzz,neck)-.51;
    float jitter=tufts.r*2.4+fleck.r*1.5;
    float x=p.x + jitter;
    float side=abs(p.z);
    float wing=smoothstep(24.,66.,side)*band(-128.,62.,x,32.);
    if(held) wing*=.32;
    float lift=mix(wingLift.x,wingLift.y,step(0.,p.z));
    occlusion*=1.-wing*(.36+.31*smoothstep(-.5,1.,lift))*smoothstep(-28.,34.,p.y);
    float reach=1.-.31*smoothstep(.04,.92,abs(lift));
    float seam=band(-5.,5.,vContact.x,6.3);
    float shade=band(-8.,12.,vContact.x,10.4);
    occlusion*=1.-vContact.y*reach*(.59*seam+.29*shade);
    float legRoot=length((vec3(p.x,p.y,side)-vec3(-148.,-49.,57.))*vec3(.79,1.,1.1));
    occlusion*=.49+.51*smoothstep(5.,21.,legRoot);
    if(hen) {
      albedo=henBody(p,arc,fleck,tufts,relief);
      gain*=1.+.22*fleck.r+.18*fine.g+.24*relief;
      if(kind>.5) gain*=.963+.079*id+.106*smoothstep(.84,1.,t);
      float tips=smoothstep(.079,.315,relief+.189*tufts.b);
      gloss=vec3(.149,.098,.057)*tips*sat(.123+nl*.72);
      gloss+=vec3(.952,.81,.627)*(.018*pow(nh,14.)+.089*rim*sat(nl+.27));
    } else {
    float ventral=1.-smoothstep(-62.,34.,p.y);
    float tract=smoothstep(19.,61.,p.y);
    float white=smoothstep(78.,139.,-x+abs(p.z)*.29);
    float black=smoothstep(176.,195.,-x+5.*sin(across*.11)+jitter*1.8);
    // Follow the arc of the keel. The pigmented breast feathers overlap the
    // flank in loose tracts, each with a slightly irregular edge.
    vec3 clusters=noiseAt(a*vec2(.062,.105));
    float bib=61.-18.*smoothstep(.42,1.76,arc)-14.*smoothstep(1.79,2.71,arc)+7.*sin(arc*2.2+.67);
    float ends=(kind>.5 ? t*(1.-u*u*.24)*13.-6.+(id-.5)*13. : 0.);
    float bronze=smoothstep(-11.,14.,x-bib+ends+clusters.r*18.+tufts.g*12.+relief*16.);
    float sweep=1.74*sin(2.39*arc+.31)-1.48*sin(arc*4.12-.78);
    float lineX=x+(p.y-16.)*.248+sweep+.98*clusters.g+1.74*relief;
    float edgeVar=1.33*tufts.b+.72*fleck.r+.46*sin(arc*12.+p.z*.11);
    float collar=band(156.51+edgeVar,162.64+.78*clusters.b,lineX,1.49);
    float emerald=smoothstep(157.,161.81,lineX);
    if(kind>.5&&part>1.08){
      float lay=smoothstep(.092,.52,t)*(1.-.32*u*u)*sat(.87+.49*tufts.g+.38*fleck.r+.39*relief);
      lay*=1.-smoothstep(.74,1.,t)*(.269+.234*abs(u));
      if(part<1.31){
        collar*=1.-lay;
        emerald=mix(emerald,1.,lay);
      }else{
        collar=max(collar,lay*sat(.812+.213*id+.126*tufts.g));
      }
    }
    collar*=1.-smoothstep(32.,40.,p.y+tufts.r*4.4);
    float pen=smoothstep(.08,.48,tufts.b+.5*fleck.r);
    vec3 ash=mix(vec3(.491,.431,.39),vec3(.702,.546,.462),ventral);
    float flank=smoothstep(27.,49.,abs(p.z))*smoothstep(-71.,-29.,p.y);
    ash=mix(ash,vec3(.994,.962,.879),white*(.37+.63*flank));
    float thigh=smoothstep(15.,44.,abs(p.z))*band(-166.,-76.,x,16.);
    float shag=jitter*2.23+clusters.r*6.4+relief*9.67;
    float patchY=p.y-.206*(x+135.)+shag;
    float cuff=band(-164.,-91.,x+shag,13.)*smoothstep(12.,32.,abs(p.z));
    float rear=1.-smoothstep(-147.,-108.,p.x+clusters.r*11.);
    cuff*=band(-72.,-57.+23.*rear,p.y-.056*(x+115.)+shag,6.37);
    float spot=max(thigh*smoothstep(-44.,-31.,patchY),.96*cuff);
    ash=mix(ash,vec3(.99,.948,.847),spot);
    ash=mix(ash,vec3(.246,.198,.142),tract);
    ash=mix(ash,vec3(.101,.089,.093),black);
    if(held) ash+=vec3(.134,.14,.142)*flank*(1.-black);
    vec3 chest=mix(vec3(.117,.047,.04),vec3(.552,.236,.137),pow(ventral,1.39));
    chest+=vec3(.192,.091,.064)*pen;
    chest*=.93+.19*clusters.b+.11*sin(.092*x+arc*.91);
    albedo=mix(ash,chest,bronze);
    // The crown reflects cyan at grazing angles. Face-on the short feathers
    // are deep bottle green. A directional flash travels along the nape.
    float sheen=smoothstep(-.17,.81,nl+.27*nh-.17*(1.-nv));
    float flash=pow(nh,14.);
    float phaseHue=.64*nh+.368*nv+.132*tufts.g+.134*relief+.041*sin(x*.092+arc*.4);
    vec3 oil=mix(vec3(.138,.064,.238),vec3(.028,.398,.391),smoothstep(.31,.59,phaseHue));
    oil=mix(oil,vec3(.107,.532,.227),smoothstep(.54,.86,phaseHue));
    vec3 head=mix(vec3(.038,.087,.081),oil,sheen);
    head+=vec3(.071,.161,.096)*flash;
    float socket=length((p.xy-vec2(265.,40.5))*vec2(.83,1.14));
    float cheek=mix(.56,1.,smoothstep(2.,24.,p.y))*(1.-.55*smoothstep(233.,287.,x));
    cheek*=smoothstep(7.,22.,socket)*.55+.45;
    head*=cheek;
    float brow=band(243.,283.,p.x,9.)*band(35.,51.,p.y+tufts.b*3.,5.6);
    head*=1.-.51*brow;
    float cap=smoothstep(227.,262.,x)*smoothstep(30.,58.,p.y);
    head*=1.-.55*cap;
    albedo=mix(albedo,head,emerald);
    albedo=mix(albedo,vec3(.987,.952,.882)*(.961+.077*tufts.r),collar);
    float hairs=dot(fleck,vec3(.23,.18,.17))+.23*fine.g+.277*tufts.r;
    gain*=1.+hairs*(.78+neck*.48)+relief*(.29+.28*bronze);
    float pencil=sin(a.x*3.2+arc*8.+sin(across*.71+a.x*.21)+tufts.g*.87);
    gain+=(held?.023:.068)*pencil*flank*(1.-bronze)*(1.-smoothstep(.45,1.2,fwidth(a.x)));
    if(kind>.5) {
      float edge=smoothstep(.74,1.,abs(u));
      float tip=smoothstep(.73,.999,t);
      float stripe=noiseAt(vec2(u*3.+id*215.,t*29.-abs(u)*6.)).r;
      gain*=1.+(id-.5)*.044 + stripe*.18 + tip*.022 - edge*.035;
      gain+=smoothstep(.935,.999,t)*(.016+.047*bronze)*(1.-neck);
    }
    gain+=spot*.084;
    shadow*=1.-.33*spot;
    float sparkle=smoothstep(.17,.48,tufts.r+fleck.g*.46);
    gloss=vec3(.92,.87,.77)*(.014*pow(nh,8.) + .078*rim*smoothstep(-.21,.71,nl));
    gloss+=vec3(1.,.655,.352)*sparkle*sat(nl*.78+.15)*(.031+bronze*.126)*(1.-emerald);
    gloss+=emerald*(1.-collar)*vec3(.58,.91,.68)*cheek*
      (flash*(.085+.194*fleck.b+.24*tufts.g)+sparkle*.097*sat(nl+.33));
    gloss+=emerald*(1.-collar)*vec3(.006,.011,.013)*(.35+.65*nh);
    gloss+=vec3(.064,.029,.015)*smoothstep(.148,.34,relief)*sat(nl+.4)*(1.-neck);
    float nape=1.-smoothstep(.016,.437,abs(arc-1.22-.093*sin(x*.125)-.114*tufts.b));
    gloss+=vec3(.061,.213,.109)*nape*emerald*pow(nh,5.)*(1.-collar)*
      (1.-smoothstep(237.,266.,x))*(.77+fleck.g+fuzz*.55);
    float crown=band(.47,1.08,arc,.24)*(1.-smoothstep(239.,261.,x));
    gloss+=vec3(.021,.043,.105)*crown*emerald*(1.-collar)*sat(nl+.24)*(.61+tufts.g+fleck.r*.72);
    vec2 cheekAxis=vec2((p.x-242.)/36.,(p.y-23.-.12*(p.x-240.))/12.);
    float malar=1.-smoothstep(.27,1.03,length(cheekAxis)+tufts.b*.31+fleck.r*.19);
    gloss+=vec3(.025,.126,.082)*malar*emerald*sat(nl+.64)*sqrt(nv)*
      max(.08,.61+fleck.r*.76+tufts.g+fuzz*.59);
    // Small rows of bronze tips catch the sun. In shade the short neck
    // feathers return a broken reflection of the sky through the green.
    float covert=texture2D(grainMap,(a*vec2(3.75,4.19)+tufts.xy*1.8)/256.).a-.5;
    float chestTip=bronze*(1.-neck)*smoothstep(.092,.281,covert+tufts.g*.118);
    if(held)chestTip*=.348+.512*smoothstep(-.13,.271,clusters.g+fleck.g*.57);
    gloss+=vec3(.161,.076,.036)*chestTip*(.29+.54*sky+.34*max(0.,nl));
    float skyLight=band(.46,1.97,arc,.43)*(1.-smoothstep(.0,.73,nl))*sqrt(nv);
    float vane=sat(.44+1.64*covert+.52*tufts.r+.37*fleck.g);
    gloss+=vec3(.006,.083,.036)*emerald*(1.-collar)*skyLight*(.21+vane)*
      (.29+.71*(1.-smoothstep(242.,277.,x)));
    // A tilted layer of glossy barbules carries a second reflection of
    // the open sky. The peak travels across the tract when the drake banks.
    vec3 reflected=reflect(-V,N);
    float tractAngle=arc-.091*sin(.071*x)-.156*tufts.b+.059*fleck.r;
    float lightArc=tractAngle-1.21+.264*V.y-.306*reflected.y-.137*V.x;
    float shift=sat(.284+.659*nv+.164*reflected.y+.19*fleck.g+.41*relief);
    vec3 metallic=mix(vec3(.032,.042,.117),vec3(.005,.144,.176),smoothstep(.15,.585,shift));
    metallic=mix(metallic,vec3(.046,.294,.062),smoothstep(.49,.763,shift));
    float facets=sat(.487+.64*tufts.g+.49*relief+.226*fleck.b+covert);
    float luster=exp(-lightArc*lightArc*5.19)*(.096+facets*1.48);
    float curtain=.148+.701*sky+.47*nv+.36*reflected.y;
    float g=emerald*(1.-collar)*smoothstep(6.,23.,socket)*(1.-smoothstep(229.,283.,x));
    gloss+=metallic*g*luster*max(.064,curtain)*(.723+.308*beam.w)*(1.-.628*crossing);
    // A second row of short barbules at the nape breaks the broad sheen.
    // Its pitch runs tangentially around the cheek and into the eye stripe.
    float crest=band(.56,1.54,arc+.127*tufts.b+.09*fleck.r,.36);
    float chip=smoothstep(.057,.339,covert+.37*tufts.r+.18*fleck.b);
    gloss+=g*crest*(.28+.72*chip)*sat(.35+nh)*vec3(.028,.084,.036)*
      (1.-.66*fill.a)*(1.-.74*crossing);
    // Soft light returned by the cream flank and the edge of the collar.
    float edgeLight=sat(.51+.46*sky+.26*nl+.14*nv);
    gloss+=vec3(.211,.167,.121)*spot*edgeLight*(.42+.59*vane+.093*fleck.r);
    gloss+=vec3(.155,.104,.061)*cuff*sat(.369+vane+.26*fine.b)*(.25+.75*beam.w);
    gloss+=vec3(.117,.109,.089)*collar*(.32+.48*edgeLight+.37*facets);
    if(!held){
      // Broad sky reflection between the emerald nape and the hollow below
      // the eye. Scattered light from the field warms the ventral plumage.
      float cheekLight=band(.621,1.64,tractAngle,.34)*g*nv;
      float clear=beam.w*(1.-.75*crossing);
      gloss+=vec3(.019,.139,.094)*cheekLight*clear*(.13+.71*facets+.29*chip);
      float bibBounce=bronze*(1.-neck)*ventral*(.19+.51*facets+.31*chip);
      gloss+=vec3(.117,.036,.012)*bibBounce*clear;
      gloss+=vec3(.139,.119,.089)*spot*clear*(.156+.694*facets);
    }
    // Short, overlapping tips on the bib and flank give the small tracts
    // a separate grain from the large wing feathers, even in open shade.
    float bibLight=sat((1.-neck)*bronze+.49*flank*(1.-bronze)*(1.-black));
    vec2 scale=vec2(a.x*.139+.18*clusters.r,across*.111+.282*clusters.g+.008*x);
    scale+=.51*clusters.rg+.136*tufts.xy;
    float cell=fract(scale.y)-.5;
    float tractTip=fract(scale.x-.382*cell*cell*4.+.517*floor(scale.y)+.153*tufts.b);
    float grain=band(.715,.923,tractTip,.145)*(1.-smoothstep(.236,.485,abs(cell)));
    float aa=1.-smoothstep(.195,.68,length(fwidth(scale)));
    if(held)aa*=.41;
    else{
      // Irregular shafts interrupt the rows of pale tips on a stretched bib.
      float tuft=smoothstep(.054,.192,.639*relief+.486*covert+.248*fine.g);
      grain=mix(grain,tuft,.69);
      aa*=.41+.51*sat(.41+1.33*clusters.b+1.218*tufts.r+.713*fleck.b);
    }
    gain+=aa*bibLight*(.162*grain-.056+.177*tufts.r+.309*covert);
    gloss+=aa*grain*bibLight*mix(vec3(.053,.029,.013),vec3(.126,.078,.042),facets)*
      (.134+.433*sky+.36*max(.0,nl));
    // White filaments at the tips of the short russet feathers catch small
    // points of sun. Keep the form in one broad shadow under the shoulder.
    float bronzeTip=aa*bronze*(1.-neck)*grain*smoothstep(.03,.49,vane);
    float tawny=sat(.26+.88*nl+.081*sky);
    gloss+=vec3(.301,.166,.089)*bronzeTip*(.286+.721*facets)*tawny*beam.w;
    float belly=(1.-neck)*(1.-black)*(1.-spot)*(1.-.8*bronze);
    gloss+=vec3(.048,.018,.006)*belly*(.46+.54*facets)*(.25+.75*beam.w)*ventral*(held?.31:1.);
    if(held){
      // Away from the collar the bib folds into disordered, soft tufts.
      // Preserve the darkness of the lip contact and the wet central ridge.
      float bibDown=bronze*(1.-neck);
      vec3 nap=noiseAt(a*vec2(.154,.668)+tufts.rg*1.126);
      float feather=sat(.467+.81*nap.g+.41*tufts.g+.49*relief);
      float cover=smoothstep(52.,117.,p.x)*(1.-smoothstep(133.,164.,p.x));
      float grey=band(-151.,71.,p.x,16.)*(1.-bronze)*(1.-black)*(1.-spot);
      float vermiculation=1.41*a.x+across*.274+1.13*sin(a.x*.121+across*.51)+nap.r*.86;
      float detail=1.-smoothstep(.589,2.27,fwidth(vermiculation));
      vec3 pearl=mix(vec3(.397,.367,.319),vec3(.744,.739,.716),ventral);
      albedo=mix(albedo,pearl,grey*.903);
      gain+=grey*(.061*sin(vermiculation)*detail+.193*nap.g+.135*covert);
      gloss*=1.-.537*bibDown;
      gain*=1.+cover*(.075+.277*nap.b+.177*tufts.r);
      gloss+=vec3(.059,.024,.012)*bibDown*(.234+feather)*(.36+.392*sky+.336*sat(nl));
      gloss+=vec3(.015,.017,.011)*cover*feather*sat(.39+nl+.21*nv);
      gloss+=vec3(.026,.036,.048)*grey*(.35+.59*feather)*sat(.44+sky);
    }
    gloss*=1.-.51*cap-.26*brow;
    }
    // On a low pass beside the canopy, the open sky forms a narrow
    // reflection along the crown. Keep eye sockets and shadowed chin dark.
    if(crossing>.001 && p.x>160.){
      float line=arc-.151*sin(.068*p.x+.43)-.126*tufts.r-.072*fleck.g;
      float skyArc=.34*band(.32,1.69,arc,.41)+.91*(1.-smoothstep(.07,.64,abs(line-1.17)));
      float angle=sat(.71*N.y+.78*nv);
      float opening=.16+.84*angle*angle+.54*rim*sky;
      float feather=sat(.56+.52*tufts.g+.39*fleck.r+.82*relief);
      float face=smoothstep(163.,194.,p.x)*(1.-smoothstep(264.,293.,p.x));
      face*=smoothstep(5.,16.,length(p.xy-vec2(265.,40.5)));
      vec3 reflection=hen?vec3(.163,.105,.056):vec3(.011,.205,.114)+rim*vec3(.004,.059,.112);
      gloss+=reflection*crossing*face*skyArc*opening*(.24+1.16*feather);
    }
    if(neck>.001){
      float barbs=noiseAt(a*vec2(3.43,6.75)+tufts.rg*1.26+.47*fine.gb).b;
      gain+=.141*neck*barbs;
      gloss+=vec3(.025,.034,.031)*neck*max(0.,.26*fleck.r+barbs-.221)*(.14+.86*sky);
    }
    if(!held){
      // Layers of down run around the sternum and splay across the
      // flanks. Feather roots remain in shadow during a wing sweep.
      float apron=band(-171.,145.,x,24.)*smoothstep(.66,2.31,arc);
      float tuck=band(-146.,18.,x,38.)*band(1.84,2.16,arc+.0026*x+.046*tufts.g,.142);
      float keelLine=band(-111.,77.,p.x,47.)*smoothstep(2.73,3.14,arc);
      float comb=smoothstep(.073,.248,relief+.24*tufts.b+.28*fleck.r);
      float lobe=kind>.5?smoothstep(.32,.96,t)*(1.-.66*u*u):.18;
      float fillLight=sat(.29+.61*nl+.17*sky);
      float breakUp=.63*fleck.g+.46*tufts.b+.39*relief;
      gain*=1.+apron*(.041*breakUp+.084*(lobe-.36)+.033*comb+.067*(id-.48));
      occlusion*=1.-tuck*(.21+.34*lobe+.17*breakUp)-.226*keelLine;
      gloss+=vec3(.121,.086,.057)*apron*fillLight*comb*sat(.26+.83*lobe+breakUp);
    }
    if(breed>1)bodyMarks(p,arc,fine,tufts,relief,nv,nl,albedo,gloss);
    ${cinema?`
    if(breed==0){
      // Broken iridescence along tracts of short nape feathers. Small
      // changes of tangent move separate groups in and out of reflection.
      float napeMask=smoothstep(162.,178.,p.x)*(1.-smoothstep(244.,278.,p.x));
      vec2 rows=vec2(p.x*.117,arc*6.8)+.34*tufts.xy+.14*fine.gb;
      vec2 coarse=noiseAt(floor(rows)+32.).gb;
      float fan=sin(4.83*rows.y+.93*rows.x+coarse.x*4.81+2.1*fleck.r);
      fan*=.51*(1.-smoothstep(.18,.81,length(fwidth(rows))));
      float tilted=sat(.43+.18*fan+1.23*coarse.y+.66*fleck.b+.74*relief);
      vec3 spectrum=mix(vec3(.007,.051,.074),vec3(.072,.213,.067),tilted);
      float angle=sat(.53+.48*dot(N,V)+.34*nl);
      gloss*=1.-napeMask*(.617-.43*tilted);
      gloss+=napeMask*spectrum*angle*angle*(.25+.65*tilted)*(.19+.81*sky);
      gain*=1.+napeMask*(.23*tilted-.139);
    }else if(breed==4||breed==5){
      float velvet=1.-smoothstep(.072,.238,albedo.g);
      float trace=sat(.49+.66*tufts.g+.75*relief+.56*fleck.b);
      gloss+=vec3(.074,.092,.137)*velvet*(.33+.67*sky)*(.39+.61*trace)*(.48+.52*nv);
      albedo+=vec3(.047,.044,.039)*velvet*(.39+.61*trace);
    }`:''}
    if(climate.x>.001) rainSheen(a,nh,nl,rim,sky,gloss,gain);
  } else if(kind<4.5) {
    float top=step(0.,dot(N,vDorsal));
    float span=abs(p.z);
    if(held&&kind<3.5) span=138.+abs(p.x)*.21;
    if (kind<2.5 || kind>3.5) {
      float prim=1.-step(.5,abs(part));
      float tail=step(3.5,kind);
      float edge=smoothstep(.68,1.,abs(u));
      float aa=fwidth(u);
      float width=mix(.062,.017,t);
      float shaft=(1.-smoothstep(max(0.,width-.5*aa),width+.58*aa,abs(u)))*
        min(1.,2.22*width/max(.02,aa));
      vec3 fine=noiseAt(vec2(2.5*u + 187.*id, t*mix(214.,71.,step(2.5,abs(part)))-abs(u)*18.));
      float side=smoothstep(-.09,.09,u);
      float small=smoothstep(2.7,5.,abs(part));
      float exposed=1.-smoothstep(1.6,4.2,abs(part));
      float widthScale=mix(.71,.986,exposed)*mix(.98,.616,side);
      float strands=mix(.278,.92,exposed)*(.85+.31*id);
      vec4 barb=texture2D(vaneMap,vec2(widthScale*abs(u),t*strands+id*3.3+u*.008));
      float fleck=barb.r-.5;
      float tint=.947 + .101*side - edge*.112 + .144*fine.r + .079*fine.g;
      float tip=smoothstep(.93,.999,t);
      gain*=mix(tint,.99+.087*fine.r,small*.87)+.09*shaft*(1.-t*.78)*(1.-small);
      gain*=.97+.064*id+fleck*(.167+.023*small)+.064*(barb.b-.5);
      if(tail>.5) {
        if(part<1.5) {
          float wear=t+.081*fleck+.024*fine.g+.084*(id-.5);
          float border=max(smoothstep(.704,.972,wear),smoothstep(.539,.913,abs(u)+.21*fleck));
          float overlap=smoothstep(.42,.81,t)*(1.-smoothstep(.14,.86,abs(u)));
          albedo=mix(albedo,vec3(1.,.954,.897),.936*border);
          gain+=.13*border-.08*overlap;
          translucence=.26+.234*border+.089*id+.19*barb.g;
          gloss=vec3(.263,.217,.159)*border*(.11+.23*barb.b+.24*barb.a)*sat(.21-nl);
        } else if(part>3.5) {
          albedo=mix(albedo,vec3(.771,.701,.552),smoothstep(.875,1.,abs(u))*.53);
          gloss=vec3(.017,.016,.013)*pow(nh,14.);
        } else { gloss=vec3(.026,.039,.041)*pow(nh,14.)+vec3(.003,.002,.003); }
      } else {
        if (part<.5 && part>-.5) {
          albedo=mix(vec3(.543,.348,.268),albedo,top);
          float distal=smoothstep(360.,449.,span)*(held?0.:1.);
          albedo*=1.-(.327+.258*distal)*smoothstep(.565,.995,t+.13*fleck);
          // A single open web glows. The overlapping roots and the hard
          // outer leading web stay dark even against the sun.
          float free=smoothstep(.37,.87,t-.118*abs(u)+.102*(id-.5));
          float clear=(1.-side)*(.11+.89*free)+side*.24;
          translucence=.078+.369*clear+.16*edge*free+.31*barb.g;
          gain*=.708+.253*smoothstep(.16,.56,t);
          gain*=.582+.521*smoothstep(-.68,.417,u);
          gain+=.054*shaft;
        } else if(part>.5 && part<1.5) {
          float blue=band(.483,.825,t,.017);
          float roots=0.;
          float start=.884+.058*(id-.46)+.014*sin(span*.173)+.016*u+.012*fine.r+.024*fleck;
          float lastBar=smoothstep(start,start+.045,t)*(1.-smoothstep(242.,266.,span));
          lastBar*=.715+.285*smoothstep(.054,.29,id);
          float ends=band(.384,.455,t,.014)+lastBar;
          if(held) {
            float crossWing=(part-1.)*5.;
            float strip=crossWing-.486-.188*smoothstep(-142.,-12.,p.x)+.034*(id-.5)+
              .012*fine.r+.019*fleck+.014*u*u-.021*u;
            // Each black border tapers into grey-brown beneath the shoulder
            // coverts. No exposed black seam at the front of the folded wing.
            float front=smoothstep(-78.,-13.,p.x);
            roots=max(1.-smoothstep(-.083,.023,strip),front*(1.-smoothstep(.01,.11,strip)));
            blue=band(.066,.284,strip,.031);
            ends=(band(.004,.045,strip,.018)+band(.338,.388,strip,.024))*(1.-.714*front);
            lastBar=ends;
          }
          float glint=sat(.81*pow(nh,2.1)+.23*nv+.096*(id-.5)+.074*fine.g);
          vec3 jewel=mix(vec3(.067,.074,.222),vec3(.068,.427,.862),glint);
          jewel=mix(jewel,vec3(.237,.121,.583),.37*rim+.193*side+.092*id);
          if(held){
            float gleam=sat(.12+.471*glint+.211*nv+.28*(id-.5)+.246*fleck+.23*u);
            jewel=mix(vec3(.089,.078,.143),vec3(.051,.294,.54),gleam);
            jewel=mix(jewel,vec3(.249,.123,.41),sat(.19+.36*rim+.21*id-.18*u));
          }
          vec3 dorsal=mix(vec3(.102,.098,.113),jewel,blue);
          dorsal=mix(dorsal,vec3(.97,.952,.854),ends);
          if(held) dorsal=mix(dorsal,vec3(.414,.328,.252)*(.89+.17*id+.09*fleck),roots);
          vec3 under=mix(vec3(.397,.259,.206),vec3(1.,.999,.961),lastBar);
          albedo=mix(under,dorsal,top);
          translucence=.27+.28*edge+.43*lastBar+.19*barb.g;
          gain+=.134*lastBar+.167*glint*blue*top*shaft;
        } else if(part>1.5 && part<2.5) {
          gain*=.94+.18*tip;
          translucence=.23;
        } else if(part>5.5) {
          translucence=.12;
        } else if(part< -6.5 && part> -7.5) {
          gain*=.74+.26*smoothstep(.17,.89,t);
          gain*=.79+.28*smoothstep(-.54,.58,u);
          gain*=.62+.36*smoothstep(60.,122.,span);
          translucence=.22;
        } else {
          vec3 fluff=noiseAt(vec2(p.x*.44,span*1.52+p.x*.125));
          gain*=.961+.056*t+.036*tip+.152*fluff.r+.083*fluff.g;
          gain*=1.-.121*band(.43,.67,t,.142)*(1.-small);
          albedo=mix(albedo,vec3(.813,.673,.561),small*(1.-top)*.71);
          if(part< -7.5) gain*=.985+.08*smoothstep(.41,.92,t);
          translucence=.291+.117*barb.g+.064*smoothstep(.3,.91,t);
          if(!held&&part< -2.5){
            float armpit=1.-smoothstep(52.,137.,span+.346*p.x+7.46*id);
            float bent=band(-6.39,-5.63,part,.21);
            albedo=mix(albedo,vec3(.366,.233,.168),armpit*(.68+.21*bent));
            gain*=1.-armpit*(.232+.205*bent+.089*t);
            translucence*=1.-.93*armpit;
          }
          if(!held&&part>2.5 && part<3.5) albedo=mix(albedo,vec3(.948,.911,.817),smoothstep(.884,.949,t));
        }
        occlusion*=.59+.41*smoothstep(40.,131.,span);
        gloss=vec3(.047,.035,.023)*pow(nh,12.)+vec3(.04,.026,.017)*rim;
        float ray=(1.-smoothstep(.055,.621,abs(u+.34)))*smoothstep(.15,.67,t);
        gloss+=vec3(.047,.028,.019)*ray*(.16+.84*abs(nl))*(.151+.77*prim);
        // Golden triangular windows between the darker overlapping feather
        // bases. Visible at a grazing angle, they close on the backstroke.
        float frost=smoothstep(359.,452.,span)*(held?0.:1.);
        float blade=band(.315,.91-.226*frost,t+fleck*.083+.07*(id-.5),.192);
        float open=smoothstep(-.338,.542,u+.091*fleck)*(1.-.56*smoothstep(.673,.993,u));
        float transmitted=beam.w*sat(.311-nl)*(.821+.32*id+.43*fleck);
        ${cinema?`
        // The outer vane admits warm sun. A second web and the rachis
        // strongly attenuate it. Narrow gaps are allowed to be much brighter.
        float split=smoothstep(.26,.91,t+.097*fleck+.137*(id-.5));
        float thin=mix(.08,1.,split)*(.17+.83*open)*(1.-.72*shaft);
        float window=thin*prim;
        float scatter=pow(sat(dot(-V,sun)*.5+.5),3.);
        float vein=pow(1.-abs(dot(normalize(vDorsal),V)),2.);
        float glancing=(.34+.66*sky)*(.59+.41*vein);
        float web=sat(prim+band(.52,1.49,part,.16));
        if(!held){
          vec3 ash=vec3(.64,.62,.59)*dot(albedo,vec3(.422,.829,.287));
          albedo=mix(albedo,ash,.46*prim+.16*(1.-top)*(1.-web));
          gain*=1.+prim*(.122-.104*thin)+.061*barb.b;
          translucence*=mix(.85,.34+1.35*thin,web);
          gloss*=.64+.29*glancing;
          gloss+=vec3(.285,.139,.055)*window*(.68+.8*scatter)*transmitted;
          gloss+=vec3(.04,.054,.073)*glancing*web*(.41+.36*fleck+.59*edge);
          float shelter=1.-smoothstep(82.,241.,span+.32*p.x+7.*fleck);
          float fold=sat(.48+fleck+.91*barb.g-.31*shaft);
          float layer=mix(.68,1.19,smoothstep(.231,.78,id+.32*fleck));
          float tipLight=window*(.13+.87*fold)*layer;
          float shadowBand=band(.25+.32*id,.72+.25*id,t+.19*u+.11*fleck,.137);
          translucence*=mix(.59,1.12,layer*.75)*(1.-.67*shelter);
          gain*=1.-.173*shelter-.145*shadowBand*prim;
          albedo=mix(albedo,vec3(.49,.473,.431),.34*shelter+.128*web*(1.-top));
          gloss+=vec3(.246,.151,.073)*transmitted*tipLight;
          gloss*=1.-.42*shelter;
          float shaftGlint=smoothstep(.3,.84,fold)*(.26+.71*id);
          gloss+=vec3(.158,.083,.027)*edge*transmitted*shaftGlint*web*split;
          translucence*=1.+.42*window;
        }`:`
        gloss+=vec3(.429,.205,.118)*blade*prim*open*(.041+.959*transmitted);`}
        // A bright, tapered rachis casts a narrow shadow on one web. Keep
        // the shaft visible from below even with strong transmission.
        float axillary=band(-7.37,-6.59,part,.19);
        float large=1.-smoothstep(1.7,5.,abs(part));
        float underside=1.-top;
        float bone=shaft*(.025+.038*large+.143*prim+.052*axillary)*(1.-.6*top)*(.614+.671*id);
        float valley=band(.046,.227,u,.085)*(.135*prim+.087*large+.12*axillary);
        gain*=1.-valley;
        gain*=1.-edge*sat(.211*large+.19*axillary);
        gloss+=vec3(.179,.112,.067)*bone*(.36+.64*abs(nl))*(1.-.84*smoothstep(.61,1.,t));
        gloss+=vec3(.069,.033,.019)*ray*(.32*large+.37*axillary)*underside;
        gloss+=vec3(.037,.023,.016)*barb.a*(.12+.39*abs(nl)+transmitted*ray);
        albedo=mix(albedo,vec3(.887,.754,.624),min(.47,bone*.67));
        if(held){
          float stack=smoothstep(.21,.78,-u)*(1.-smoothstep(.61,.993,t));
          float lip=smoothstep(.811,.979,t+.123*fleck+.061*u*u);
          float pale=lip*.74+.24*smoothstep(.617,.946,abs(u)+.14*fleck);
          float mirror=band(.62,.814,(part-1.)*5.-.175*smoothstep(-142.,-12.,p.x),.031);
          float vaneGlow=(.211+.46*sky+.36*nv)*(.67+.58*fleck+.41*id);
          gain*=1.-.16*stack+.122*fleck;
          if(part<.5){
            // The packed primaries scatter much less light than an open web.
            // A narrow, weathered margin remains at the tips and outer sides.
            gloss*=.274;
            translucence*=.249;
            vec3 soot=mix(vec3(.122,.098,.083),vec3(.287,.255,.226),id);
            albedo=mix(albedo,soot,.73);
            albedo=mix(albedo,vec3(.602,.518,.414),pale*.47);
          }else if(part>2.5){
            float shoulder=smoothstep(-24.,64.,p.x);
            vec3 umber=mix(vec3(.337,.283,.235),vec3(.584,.481,.387),id);
            albedo=mix(albedo,umber,.521);
            vec3 base=mix(vec3(.294,.151,.114),vec3(.129,.088,.071),smoothstep(-28.,27.,p.y));
            albedo=mix(albedo,base,.91*shoulder);
            albedo=mix(albedo,vec3(.713,.576,.419),pale*(.382-.19*shoulder));
            gloss+=vec3(.043,.032,.023)*vaneGlow*(.36+lip+.35*barb.g);
          }else if(part>1.5){
            albedo=mix(albedo,vec3(.714,.651,.535),.48*pale);
            gloss+=vec3(.031,.026,.018)*vaneGlow*pale;
          }else if(part>.5){
            float wrist=smoothstep(-73.,-8.,p.x);
            gain+=.169*wrist;
            gloss+=vec3(.021,.015,.011)*wrist*(.26+barb.b);
            gloss+=vec3(.006,.012,.037)*vaneGlow*mirror*top*(.84+.532*u);
          }
        }
      }
      // Air between separated barbules carries a little more direct light.
      // Keep this backlit, broken and concentrated near the loose ends, so
      // it dies away on the dorsal surface and never outlines the whole bird.
      float loose=max(smoothstep(.81,1.045,abs(u)+.135*fleck),
        smoothstep(.912,1.03,t+.045*fleck+.012*fine.r));
      float sunward=sat(.126-.985*nl+.173*rim);
      float gaps=(.217+.781*barb.g+.66*barb.a)*(.831+.368*id);
      float hair=smoothstep(.994,1.078,abs(u));
      float heat=(loose+.41*hair)*gaps*sunward*smoothstep(.51,.876,t);
      float margin=mix(.196,.833,exposed)*(.734+.266*prim);
      margin*=1.-.68*prim*smoothstep(372.,449.,span);
      if(held) margin*=.35;
      if(tail>.5) margin=part<1.5?.61:.022;
      gloss+=mix(vec3(.537,.288,.142),vec3(.63,.225,.078),climate.w)*
        heat*margin*beam.w*(1.-.64*climate.x);
      translucence+=.43*loose*margin;
    } else {
      vec3 fine=noiseAt(vec2(span*.8,(p.x+p.y)*2.2));
      albedo=mix(vec3(.883,.659,.474),albedo,top);
      gain*=1.+fine.r*.16+fine.g*.09;
      occlusion*=.59+.41*smoothstep(40.,131.,span);
      translucence=.112;
      if(!held){
        float axilla=(1.-smoothstep(42.,123.,span))*(1.-top);
        albedo=mix(albedo,vec3(.396,.234,.161),.69*axilla);
        gain*=1.-.244*axilla;
      }
      gloss=vec3(.027)*pow(nh,10.);
    }
    if(hen)albedo=henVanes(albedo,p,kind,part,uv,id,top);
    if(breed>1){
      albedo=vaneMarks(albedo,kind,part,uv,top,id,span);
      gloss*=.61;translucence*=breed==4?.32:.61;
    }
    if(climate.x>.001){
      vec2 surface=vec2(p.x,abs(p.z)+.22*p.y);
      if(held)surface=vec2(p.x,p.y+.42*abs(p.z));
      rainSheen(surface,nh,nl,rim,sky,gloss,gain);
      translucence*=1.-.22*climate.x;
    }
    float thin=1.-smoothstep(.019,.082,abs(u));
    float silver=(1.-thin)*smoothstep(.54,1.,t)*sat(-nl);
    translucence*=1.+(.18+.34*climate.z+.37*climate.w)*silver;
  } else if(kind<5.5) {
    gloss=vec3(.025)*pow(nh,28.);
  } else if(kind<6.5) {
    vec3 pores=noiseAt(vec2(.63*p.x,.72*p.y+.94*abs(p.z)));
    float nail=smoothstep(350.7,354.9,p.x-abs(p.z)*.43+pores.r*1.57);
    if(hen){
      vec3 dapple=noiseAt(vec2(p.x,p.z)*vec2(.298,.477));
      float saddle=smoothstep(.43,.723,t+dapple.g*.25+.19*abs(p.z)*.029)*
        (1.-smoothstep(313.,341.,p.x+dapple.r*8.));
      float freckles=smoothstep(.27,.452,dapple.b)*band(286.,319.,p.x,10.);
      albedo=mix(vec3(.974,.562,.155),vec3(.361,.204,.121),.43*part);
      albedo=mix(albedo,vec3(.252,.147,.086),max(saddle,freckles*.58)*(1.-part));
    }else{
      // The soft margin is paler than the olive-yellow bridge. The nail
      // remains dense, with a very narrow line of worn keratin at its lip.
      float root=1.-smoothstep(285.,322.,p.x+2.8*pores.g);
      vec3 keratin=mix(vec3(.967,.712,.234),vec3(.671,.491,.169),root*.61);
      albedo=mix(keratin,vec3(.602,.341,.166),part);
      albedo=mix(albedo,vec3(.891,.731,.52),.57*band(.086,.211,t,.071)*(1.-part));
      gain*=1.-root*.092+.089*pores.b;
    }
    albedo=mix(albedo,vec3(.126,.092,.061),nail);
    if(part<.5) {
      albedo=mix(albedo,vec3(.29,.165,.076),1.-smoothstep(.017,.10,t));
      vec2 q=vec2(p.x-299.1,abs(p.z)-12.6);
      q.y+=q.x*(.195+.034*q.x);
      float d=length(q/vec2(4.86,max(1.,2.24+.092*q.x)))+.046*pores.b;
      float margin=band(.856,1.36,d,.247);
      albedo=mix(albedo,vec3(.828,.452,.154),margin*(hen?.271:.178));
      gain+=margin*(.038+.182*sat(.43+.47*q.y)+.238*pores.g);
      vec3 pore=mix(vec3(.064,.032,.021),vec3(.432,.22,.091),smoothstep(.312,.869,d-.123*q.y));
      albedo=mix(pore,albedo,smoothstep(.736,1.08,d));
      float dots=smoothstep(.274,.441,pores.r);
      gain*=1.-.35*dots*(1.-smoothstep(284.,307.,p.x));
    }
    gain*=1.+.087*noiseAt(vec2(p.x,p.z)*1.41).r+.053*pores.g;
    gloss=vec3(.192,.161,.101)*pow(nh,39.)+vec3(.069)*rim;
    gloss+=vec3(.388,.301,.216)*band(.104,.214,t+.028*pores.g,.062)*(1.-part)*sat(nl+.82)*
      band(283.,342.,p.x,7.)*(.857+.26*pores.r);
    gloss+=vec3(.336,.191,.095)*band(.592,.79,t,.075)*part*band(305.,342.,p.x,8.);
    gloss+=vec3(.162,.105,.034)*crossing*(1.-nail)*(.19+.81*sky)*(.34+.66*nv);
    if(breed>1){
      vec3 slate=mix(vec3(.264,.37,.462),vec3(.482,.607,.716),float(breed==5));
      float dark=breed==3||breed==5?smoothstep(333.,349.,p.x):.81;
      albedo=mix(slate,vec3(.064,.079,.093),dark+.1*nail)*(.88+.194*pores.b);
      gloss*=vec3(.41,.6,.81);
    }
    if(climate.x>.001) rainSheen(p.xz,nh,nl,rim,sky,gloss,gain);
    float inside=part*smoothstep(.874,.953,t)+(1.-part)*(1.-smoothstep(.015,.086,t));
    if(!held&&inside>0.){
      // The flat inner planes are darker than the exposed keratin. Alternating
      // cream and amber ridges follow the comb-like edges of both jaws.
      float edge=smoothstep(11.,17.,abs(p.z));
      float comb=(.57+.43*cos(2.9*p.x-.574*abs(p.z)))*edge*
        band(286.,347.,p.x,6.)*(1.-smoothstep(.67,2.3,fwidth(p.x)));
      vec3 oral=mix(vec3(.326,.108,.081),vec3(.76,.406,.22),edge*.53+comb*.42);
      albedo=mix(albedo,mix(oral,vec3(.132,.071,.039),nail),inside);
      occlusion*=1.-inside*(1.-(.21+.79*mouth.z)*smoothstep(278.,350.,p.x)*.72);
      gloss=mix(gloss,vec3(.102,.072,.063)*(comb*.18+pow(nh,39.)),inside);
    }
  } else if(kind<7.5) {
    vec3 skin=noiseAt(vec2(p.x,p.z)*vec2(.837,1.46));
    float ridges=sin(p.x*2.31+p.y*.86+.51*skin.b)*.053;
    gain*=1.+ridges*(1.-part)+skin.r*.118+.072*skin.g;
    occlusion*=.66+.34*smoothstep(129.,183.,-p.x);
    translucence=.391-.083*part;
    gloss=vec3(.379,.256,.181)*pow(nh,21.)+vec3(.076,.056,.049)*rim;
    float wet=pow(sat(1.-abs(nv-.49)),9.)*sat(.69+N.y)*(1.-part);
    gloss+=wet*vec3(.362,.203,.112);
    if(breed==3||breed==5)albedo=vec3(.259,.292,.329);
    if(held) gain*=.93-.07*part;
    else gloss+=vec3(.169,.037,.011)*beam.w*sat(.49+.39*sky+.41*nl)*(.84+.36*skin.g);
  } else if(kind<8.5) {
    vec2 offset=uv-face.yz;
    vec2 eyeAxis=vec2(uv.x,uv.y*(1.+.151*uv.x*uv.x)+.067*uv.x+.044*(1.-uv.x*uv.x));
    float r=length(eyeAxis);
    float pupil=length(offset);
    float iris=smoothstep(.39-.095*face.w,.508-.093*face.w,pupil)*(1.-smoothstep(.687,.813,r));
    vec3 spokes=noiseAt(offset/max(.057,pupil)*28.+pupil*2.7);
    vec3 skin=noiseAt(uv*vec2(13.1,19.2));
    float amber=smoothstep(.14,.384,spokes.r*.74+skin.g*.42);
    vec3 umber=vec3(.299,.163,.069)*(.86+spokes.g*.58-.342*uv.y);
    umber+=vec3(.162,.091,.042)*amber*(1.-smoothstep(-.32,.41,uv.y));
    albedo=mix(vec3(.018,.014,.012),umber,iris);
    // A soft orbital rim, with a short, broken wet line at the lower lid.
    float arc=r+.029*skin.g;
    float lid=smoothstep(.79,.906,arc);
    float crease=band(.887,.952,arc,.061);
    float edge=smoothstep(.952,1.269,arc+.17*skin.b);
    vec3 eyelid=mix(vec3(.384,.238,.139),vec3(.103,.148,.098),smoothstep(-.73,.54,uv.y));
    vec3 orbital=vec3(.043,.117,.101);
    if(hen){
      eyelid=vec3(.311,.178,.104)*(.952-.41*uv.y);
      orbital=mix(vec3(.229,.146,.081),vec3(.384,.243,.137),abs(uv.y));
    }
    vec3 pad=mix(eyelid,orbital,edge)*(.907+.47*skin.r+.24*skin.b);
    albedo=mix(albedo,pad*(1.-.39*crease),lid);
    // Corneal reflections move with gaze and bank. The lower iris remains
    // visible behind the irregular canopy and the reflected sky above it.
    float shade=1.-smoothstep(.738,.901,r);
    vec3 skyRay=reflect(-V,N);
    float horizon=smoothstep(.225,.866,skyRay.y+.081*skin.g)*smoothstep(-.197,.273,uv.y+.127*uv.x-.072*skin.g);
    vec2 glint=uv-vec2(-.267+.114*V.x,.354+.086*V.y)+.18*face.yz;
    float w=min(.146,.44*fwidth(r));
    float catchLight=1.-smoothstep(.043,.147+w,length(glint*vec2(1.,1.36)));
    float echo=1.-smoothstep(.021,.066+.52*w,length(glint+vec2(.191,.013)));
    gloss=shade*(vec3(.041,.062,.087)*horizon+
      vec3(.984,.932,.861)*(.65*pow(nh,183.)+1.29*catchLight+.27*echo));
    gloss+=crease*vec3(.067,.052,.039)*pow(nh,18.);
    gloss+=shade*iris*vec3(.012,.005,.002)*sat(.71-.77*uv.y+.39*spokes.g);
    float damp=band(.795,.849,arc,.029)*(1.-smoothstep(-.81,-.471,uv.y));
    gloss+=vec3(.117,.102,.089)*damp*sat(.497+.41*uv.x+.59*skin.b);
    float lash=band(.986,1.164,arc+.072*skin.r,.092)*sat(.438-.55*uv.y+.463*skin.g);
    gloss+=vec3(.057,.036,.024)*lash*sat(.18+.43*sky+.51*nl+.21*nv);
    // Lower lid closes over a shifting iris. A translucent inner lid sweeps
    // ahead of it for the first part of a blink.
    if(breed==4||breed==5)albedo=mix(albedo,vec3(1.,.748,.169)*(.9+.24*spokes.r),iris);
    float shut=held?max(.935,face.x):face.x;
    float lower=mix(-1.18,-.038,shut)+.228*u*u;
    float upper=mix(1.13,-.101,shut)+.228*u*u;
    float cover=max(1.-smoothstep(lower-.037,lower+.052,uv.y),smoothstep(upper-.052,upper+.037,uv.y));
    float film=1.-smoothstep(2.37*shut-1.33,2.37*shut-.95,u);
    cover*=1.-smoothstep(.88,1.143,r);
    if(!held) albedo=mix(albedo,vec3(.211,.259,.237),film*.41*(1.-lid));
    float textureLid=.8+.19*noiseAt(uv*vec2(3.2,12.)).r;
    vec3 down=mix(vec3(.164,.201,.141),vec3(.036,.091,.073),smoothstep(.19,.87,r));
    if(hen) down=vec3(.212,.148,.094);
    albedo=mix(albedo,down*textureLid,cover);
    gloss*=1.-cover;
    gloss+=vec3(.019,.044,.042)*textureLid*cover*(.25+.68*max(nl,0.));
    gloss*=1.-cover*band(lower-.074,lower+.044,uv.y,.05);
    gloss+=vec3(.042,.031,.018)*band(lower-.188,lower-.119,uv.y,.068)*(1.-smoothstep(.59,.94,r));
    if(held){
      // Keep an arc of reflected sky on the lower lid, without the bright
      // specular point of the alert eye used in flight.
      float line=band(lower-.046,upper+.047,uv.y,.053)*(1.-smoothstep(.719,1.01,r));
      albedo=mix(albedo,vec3(.044,.025,.017),line*.9);
      gloss*=.73-.69*line;
      float seam=band(lower-.139,lower-.064,uv.y+.031*skin.r,.038)*(1.-smoothstep(.461,.856,r));
      gloss+=vec3(.037,.028,.017)*seam*sat(.36+.611*nv+.146*skin.b);
    }
  } else {
    occlusion=.33+.48*smoothstep(282.,339.,p.x);
    gloss=vec3(.061,.026,.019)*pow(nh,31.);
    if(part<.5) {
      float center=abs(sin(uv.y*6.283));
      gain*=.73+.22*center+.14*smoothstep(0.,.17,center)+.019*sin(p.x*2.1);
      gloss+=vec3(.06,.043,.033)*band(.46,.609,center,.19);
    }
  }
  vec3 amb=mix(vec3(.376,.134,.065),vec3(.224,.261,.317),sky)*fill.rgb;
  if(hen) amb+=vec3(.003,.076,.105)*(1.-sky)*fill.rgb;
  ${cinema?`
  // Hemispherical skylight plus a second bounce from the grass and wheat.
  // The warm horizon lifts the flanks, the zenith colours the speculum.
  amb=mix(vec3(.309,.217,.139),vec3(.255,.323,.416),sky)*fill.rgb;
  amb+=vec3(.057,.046,.029)*(4.*sky*(1.-sky));
  amb+=vec3(.052,.068,.089)*fill.a;
  if(held){
    // Skylight is reflected off the dog's warm white muzzle onto the
    // hanging plumage even when a low sun is entirely behind the head.
    amb+=mix(vec3(.157,.129,.087),vec3(.098,.137,.196),sky);
    float intercepted=retrieveShadow(cameraPosition-vView,N,nl);
    shadow=1.-(1.-shadow)*(1.-intercepted*.986);
    occlusion*=1.-.069*intercepted*(1.-fill.a);
  }`:''}
  float keyLight=${cinema?'.137+.863*cloudDirect(cameraPosition-vView)':'1.'};
  vec3 irradiance=amb+keyLight*beam.rgb*pow(max(0.,nl),1.18)*(1.-.91*shadow);
  vec3 pass=mix(vec3(1.52,.764,.372),vec3(1.926,.716,.237),climate.w);
  ${cinema?`
  pass=mix(vec3(1.15,.843,.591),vec3(1.724,.772,.354),climate.w);
  irradiance+=keyLight*beam.rgb*.061*smoothstep(-.52,.31,nl)*(1.-shadow);
  gloss*=mix(vec3(.95,.982,1.),vec3(.692,.78,.89),fill.a);
  `:''}
  irradiance+=pass*keyLight*beam.w*translucence*max(0.,-nl)*(1.-.84*shadow);
  gloss*=mix(vec3(1.),vec3(.702,.791,.928),fill.a);
  gloss*=(1.-.32*fill.a)*(.31+.69*keyLight);
  occlusion*=1.-shadow*${cinema?'(held?.153:.28)':'.28'};
  vec3 linearColor=pow(max(albedo*gain,vec3(.001)),vec3(2.2))*irradiance;
  gl_FragColor=vec4((linearColor+gloss*(1.-${cinema?'(held?.66:.81)':'.81'}*shadow))*occlusion,1.);
  #include <colorspace_fragment>
}
`;

// The same linked program handles both birds and the one in the retrieve.
// The per-draw branch avoids a second compilation on the first successful shot.
function plumage(uniforms,held=false) {
  return new THREE.ShaderMaterial({
    name:'Mallard plumage', vertexShader,fragmentShader,side:THREE.DoubleSide,
    uniforms:{...uniforms,...plumageUniforms(),...cloudUniforms(),...(cinema?biteUniforms():{}),held:{value:held},grainMap:{value:noiseTile()}}
  });
}

// wings[0] and wings[1] are live local-space points, in metres, sampled down
// the left and right wing from the shoulder to the longest primary.
export function createDuck(seed=1,geometry=null) {
  const random=rng(seed), bias=random()*TAU;
  if(!geometry){
    const b=new Skin();
    contour(b,random);
    filaments(b,rng(seed+439));
    collarTips(b,rng(seed+1339));
    head(b);
    stern(b,random);
    feet(b,bias);
    wing(b,random,-1); wing(b,random,1);
    geometry=b.geometry();
  }
  const pose=flightPose(bias);
  const mat=plumage(pose.uniforms);
  const group=new THREE.Group(), mesh=new THREE.Mesh(geometry,mat);
  selectDetail(mesh);
  group.name='Mallard';
  mesh.name='Drake';
  group.add(mesh);
  function update(t,dt,state={},measure=true) {
    if(measure)setPlumage(mat.uniforms,state);
    pose.update(group,t,dt,state,mat.uniforms.sun.value,measure);
  }
  update(0,0);
  // Both a grazing shot and the moving sun shadow only need coverage.
  // Share the current skin pose without shading every layer of the plumage.
  const coverage=new THREE.ShaderMaterial({
    name:'Mallard silhouette',uniforms:mat.uniforms,side:THREE.DoubleSide,vertexShader,
    fragmentShader:'void main(){gl_FragColor=vec4(1.);}',depthTest:false,depthWrite:false
  });
  function silhouette(renderer,camera){
    mesh.material=coverage;
    try{renderer.render(group,camera)}
    finally{mesh.material=mat}
  }
  return {group,update,wings:pose.wings,silhouette};
}

// Attach to the millimetre-scaled retrieval socket on the hound's jaw.
export function createQuarry(seed=1207,light) {
  const random=rng(seed), bias=random()*TAU;
  const b=new Skin(48*1024);
  contour(b,random,foldedProfile);
  filaments(b,rng(seed+439),foldedProfile);
  collarTips(b,rng(seed+1339),foldedProfile);
  ruffledDown(b,rng(seed+667));
  head(b,true);
  stern(b,random);
  feet(b,bias);
  // Overlapping undertail coverts fill the volume of the closed tail.
  b.grid(14,22,(t,v)=>{
    const x=mix(-167,-259,t), a=TAU*v;
    const r=(1-t*t);
    const p=[x,mix(-11,-31,t)+cos(a)*r*21,sin(a)*r*38];
    return [p,TAIL,[33,27,26],cos(a),t,.8+.18*sin(t*Math.PI),0,2];
  },true);
  for(const side of [-1,1]) foldedWing(b,random,side,section,QUILL,MANTLE);
  const geometry=b.geometry();
  const q=carriedDrake(geometry,plumage);
  q.partner=carriedDrake(geometry,plumage,true);
  q.restingBird=()=>{
    const bird=carriedDrake(geometry,plumage).group.children[0];
    bird.name='Folded wing in the grass';
    restFeathers(bird.material.uniforms,1,new THREE.Matrix4());
    bird.onBeforeRender=()=>geometry.setDrawRange(...geometry.userData.levels[0]);
    if(cinema&&light)shareBiteShadow(bird,light);
    return bird;
  };
  selectDetail(q.group.children[0]);
  selectDetail(q.partner.group.children[0]);
  if(cinema&&light){
    shareBiteShadow(q.group.children[0],light);
    shareBiteShadow(q.partner.group.children[0],light);
  }
  return q;
}
