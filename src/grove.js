import * as THREE from 'three';
import {canopyUniforms} from './canopyLight.js';
import {cloudUniforms} from './cloudLight.js';
import {branchWeather} from './groveWeather.js';
import {leafDrips} from './groveDrips.js';
import {
  skylight, gradeCrevices, makePeriderm, noise, timberMaterial, leafMaterial
} from './groveLight.js';

const V = THREE.Vector3;
const Y = new V(0,1,0);
const Z = new V(0,0,1);
const {max,min,abs,floor,sin,cos,sqrt,PI,exp} = Math;
const tau = 2 * PI;
const saturate = f => max(0,min(1,f));
const mix = (x,y,u) => x + (y-x)*u;
const bell = x => exp(-x*x);
const attr = (values,n) => new THREE.Float32BufferAttribute(values,n);
function cat(a,b,c,d,t) {
  return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*b-a+d-3*c)));
}
function curve(samples, t) {
  const i = min(samples.length-2,floor(t)), f = t-i;
  const p = samples[max(0,i-1)], q = samples[i], r = samples[i+1], s = samples[min(i+2,samples.length-1)];
  return q.map((v,j)=>cat(p[j],v,r[j],s[j],f));
}
function random(seed) {
  return (a=0,b=1) => {
    seed = Math.imul(1664525,seed) + 1013904223 | 0;
    return mix(a,b,(seed>>>0)/4294967296);
  };
}

// Most frame vertices are in the fine branches. Write straight into upload
// buffers to avoid keeping a second, double-precision copy during startup.
class Frame {
  constructor(capacity,thin=false) {
    this.count=this.elements=0;
    this.thin=thin;
    this.reserve(capacity);
  }
  reserve(capacity) {
    const expand=(old,components,type=Float32Array)=>{
      const array=new type(capacity*components);
      if(old)array.set(old);
      return array;
    };
    this.capacity=capacity;
    this.pos=expand(this.pos,3);
    this.uv=expand(this.uv,2);
    this.grain=expand(this.grain,4);
    if(this.thin)this.normal=expand(this.normal,3);
    this.index=expand(this.index,this.thin?1.5:6,capacity<65536?Uint16Array:Uint32Array);
  }
  vertex(x,y,z,u,v,ao,age,flex) {
    const i=this.count++;
    if(i===this.capacity)this.reserve(2*i);
    const {pos,uv,grain}=this;
    pos[i*3]=x;pos[i*3+1]=y;pos[i*3+2]=z;
    uv[i*2]=u;uv[i*2+1]=v;
    grain[i*4]=ao;grain[i*4+1]=age;grain[i*4+3]=flex;
    return i*3;
  }
  quad(a,b) {
    const k=this.elements;
    const idx=this.index;
    idx[k]=a;idx[k+1]=a+1;idx[k+2]=b;
    idx[k+3]=b;idx[k+4]=a+1;idx[k+5]=b+1;
    this.elements+=6;
  }
  finish() {
    this.pos=this.pos.subarray(0,this.count*3);
    this.uv=this.uv.subarray(0,this.count*2);
    this.grain=this.grain.subarray(0,this.count*4);
    this.index=this.index.subarray(0,this.elements);
    if(this.thin)this.normal=this.normal.subarray(0,this.count*3);
  }
}

function setDetail(uniforms,leaves,ridge,limits,distance) {
  return (renderer,scene,camera)=>{
    // Keep all attributes available to the CPU hit test. Only the visible
    // front bands are submitted, ordered from the eye into the canopy.
    const height=renderer.getRenderTarget()?.height || renderer.domElement.height;
    const pixels=height*camera.projectionMatrix.elements[5]*.5/distance;
    // A slow zoom should reveal a few hidden blades at a time. Keep the
    // total continuous while moving between quantized depth layers.
    const layer=saturate((pixels-135)/47)+saturate((pixels-194)/64)
      +saturate((pixels-277)/81)+saturate((pixels-393)/110);
    const i=min(3,floor(layer));
    const f=layer-i;
    leaves.instanceCount=Math.round(mix(limits[i],limits[i+1],f*f*(3-2*f)));
    const crease=saturate((pixels-168)/78);
    uniforms.uDetail.value=crease;
    // At inspection distance a second hinge gives the exposed
    // blades a bowed lamina. It grows out of the tip without a pop.
    const arch=saturate((pixels-298)/133);
    uniforms.uArch.value=arch*arch*(3-2*arch);
    if(ridge)leaves.setDrawRange(0,crease===0?6:arch===0?12:24);
  };
}

// Partition the viewing index range only after computing normals and
// visibility. The solar pass shares the full index buffer and still sees
// the far side of the bole at every aspect ratio.
function barkFacing(mesh,bush) {
  const g=mesh.geometry,p=g.attributes.position.array,index=g.index.array;
  const sorted=new index.constructor(index.length);
  const xMin=bush?-8:-.18,xMax=bush?.18:10.48;
  const yMin=.71,yMax=1.52,zMin=10.45,zMax=12.18;
  let front=0,back=index.length;
  for(let j=0;j<index.length;j+=3) {
    const a=3*index[j],b=3*index[j+1],c=3*index[j+2];
    const x=p[a],y=p[a+1],z=p[a+2];
    const u=p[b]-x,v=p[b+1]-y,w=p[b+2]-z;
    const l=p[c]-x,m=p[c+1]-y,n=p[c+2]-z;
    const nx=v*n-w*m,ny=w*l-u*n,nz=u*m-v*l;
    const bound=nx*((nx>0?xMax:xMin)-x)+ny*((ny>0?yMax:yMin)-y)+nz*((nz>0?zMax:zMin)-z);
    // Leave extra angular clearance at the flexible upper forks.
    const allowance=.79+.37*max(y,0);
    const hidden=bound<0 && bound*bound>allowance*allowance*(nx*nx+ny*ny+nz*nz);
    const k=hidden?(back-=3):front;
    if(!hidden)front+=3;
    sorted[k]=index[j];sorted[k+1]=index[j+1];sorted[k+2]=index[j+2];
  }
  index.set(sorted);
  const inverse=new THREE.Matrix4(),eye=new V();
  mesh.onBeforeRender=function(renderer,scene,camera) {
    inverse.copy(this.matrixWorld).invert();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
    const inPlay=eye.x>=xMin&&eye.x<=xMax&&eye.y>=yMin&&eye.y<=yMax&&eye.z>=zMin&&eye.z<=zMax;
    g.setDrawRange(0,inPlay?front:index.length);
  };
}

function makePlant(bush, common,drips) {
  const group = new THREE.Group();
  group.name = bush ? 'Briar' : 'Ancient olive';
  let rnd = random(bush ? 3018 : 9849);
  const ambient = skylight(bush);
  const uniforms = {...common,uBush:{value:+bush},uDetail:{value:1},uArch:{value:0}};
  const wood = new Frame(bush?1536:40960);
  const twig = new Frame(bush?49152:69632,true);
  // Four vec4s per leaf, in the same order as the GPU instance layout.
  let foliage = new Float32Array((bush?45056:53248)*16), total=0;
  const limbs=[];

  // Hand-drawn branch paths are laid out on a vertical drawing board.
  // The third coordinate is depth in metres toward the viewer.
  const distance = bush ? 10.9 : 11.9;
  const f = 650/Math.tan(20*PI/180), tan = Math.tan(.056), c = Math.cos(.056);
  const origin = ((bush?799:114)-519)*distance*c/f;
  const unit = distance/f;
  const eye = new V(-origin,1.12,distance);
  const point = (x,y,z=0) => {
    if (bush) {
      // Two stools rooted on opposite lips of a shallow ditch. One has
      // fallen across the bank, and roots again at the tip of its cane.
      // Bend the skeleton before growing side shoots or integrating light.
      const lift = saturate((937-y)/202);
      const s = Math.tanh((x-758)*.033);
      const fall = .5*(1-s)*lift;
      const fan = .5*(1+s)*lift;
      const old = bell((x-767)/39);
      x += (50*s+16)*lift - 19*fall + 15*fan*sin(y*.034+3*z);
      z += .34*fall-.23*fan-.33*old;
      y += fall*(49+(690-y)*.39+22*cos(z*6+x*.029))
        +fan*(9*bell((x-921)/35)-29*bell((x-980)/42)-24*bell((x-903)/29)*bell((y-625)/75))
        +old*lift*51;
    } else {
      const exposed=saturate((647-y)*.004);
      // The lower arm has split and sagged under load. A younger
      // branch high up leans back towards the light.
      const droop=bell((y-478)/109)*saturate((x-158)/125);
      const tip=bell((y-209)/94)*saturate((x-113)/225);
      x += 33*droop-17*tip + 15*exposed*sin(.022*y+z*3.4);
      y += 20*droop-18*tip+exposed*(6+16*sin(.028*x+.005*y+z));
      z += .149*droop +exposed*.17*sin(.026*x+.007*y) - .28*tip;
    }
    const h = (650-y)/f, d = distance-z;
    return new V((x-519)*d/(f*c*(1-h*tan))-origin, 1.12+d*(h+tan)/(1-h*tan),z);
  };
  function node(x,y,z,r) {
    const p = point(x,y,z);
    return [p.x,p.y,p.z,r*unit*(bush?.68:1)];
  }
  function connect(offset,sides) {
    for(let j=0;j<sides;++j) {
      const i=offset+j, k=i+sides+1;
      wood.quad(i,k);
    }
  }

  // Swept, twisting heartwood with buttresses, undercut fissures and
  // individually shaped cavities. Front-facing angles have finer spacing.
  function heartwood() {
    const profile = [
      [145,946,-.06,113], [145,902,-.05,96], [151,863,-.01,77],
      [147,839, .01,69], [143,813, .01,61], [135,791,.00,57],
      [122,772, .01,58], [118,747, .00,60], [116,721,-.01,64],
      [115,700,-.02,68], [114,677,-.01,69], [112,658,.01,73],
      [110,638, .01,76], [102,617,.02,76], [88,598,.00,76],
      [80,572,-.04,69], [77,546,-.04,58], [63,517,-.09,45],
      [53,488,-.11,31], [50,463,-.15,10], [48,439,-.18,.3]
    ];
    const sides=152, subdivisions=9, rows=(profile.length-1)*subdivisions;
    const ring=[];
    for(let j=0;j<=sides;++j) {
      const q=(j/sides-.5)*tau;
      const a=q-.48*sin(q);
      if((a > -1.79 && a < 2.02) || j%4===0)ring.push(a);
    }
    for(let i=0;i<=rows;i++){
      if((i<19 || i>149) && i%3)continue;
      const [cx,y,z,r] = curve(profile,i/subdivisions);
      const center=point(cx,y,z);
      const bottom=saturate((y-654)/186);
      const spiral=.23*sin(y*.023)+.14*sin(y*.041+.8)+.036*sin(y*.081);
      const grow=(y-677)*.0036;
      const w1=1.1-.28*cos(y*.022);
      for(let j=0;j<ring.length;j++) {
        const a=ring[j];
        const ax = r*a, ang=a+.222;
        const whorl = spiral + .23*noise(4*a,y*.026);
        const cortex = a + .036*sin(a*7+y*.041) + whorl*.25;
        const flute = cortex - grow*.54;
        const coarse = noise(5*flute,y*.013);
        const grain = noise(16*cortex,y*.047);
        const flake = noise(41*cortex,y*.16);
        const rib = .082*sin(flute*7+y*.0027)+.055*sin(a*4+spiral*2-y*.008)
                  + (bottom*.073+.032)*sin(flute*12+coarse*2.1+1.7);
        const seams = abs(sin(flute*8.5+coarse*1.8+grain*.63-.25));
        const furrow = (1-saturate(seams*2.8))**2;
        const scar = bell((a-.40+spiral*.84-(y-722)*.002+grain*.036)/.084)*bell((y-726)/125);
        const fold = bell((a+.58+whorl*.41-.0037*(y-682))/ .083)*bell((y-650)/106);
        let radius=1+rib+.16*coarse+.071*grain+.036*flake-.129*furrow-.187*scar-.158*fold;
        let ao=(.95+.24*coarse+.17*grain-.46*furrow)*(1-.81*scar)*(1-.82*fold);
        let age=.035+.12*coarse;
        function hollow(x0,y0,w,h,lean,depth) {
          if(abs(y-y0)>h*2.45)return;
          const u=(ax-(x0-cx)-(y-y0)*lean)/w;
          const v=(y-y0)/h;
          const d=sqrt(u*u+v*v) + .21*grain + .12*flake + .10*sin(y*.41);
          const wall=bell((d-1.39)/.42);
          const gap=saturate((1.12-d)*2.8);
          const neck=bell(d/1.16);
          radius+=depth*(wall*.35-neck*.37-gap*.64);
          ao*=1-.97*saturate(gap*.91+neck*.72);
          age+=wall*.13;
        }
        hollow(124,636,7.5,19,-.065,.44);
        hollow(118,691,6,9,.35,.29);
        hollow(167,671,4,11,-.29,.18);
        hollow(151,755,5,25,.14,.26);
        hollow(185,831,8,18,.22,.38);
        hollow(94,646,4,6,.15,.22);
        hollow(101,735,3.8,11,.32,.16);
        hollow(68,700,4.5,10,.15,.21);
        hollow(125,781,3,11,.44,.28);
        hollow(94,811,5,14,-.19,.28);
        const burl=bell((ax-11)/27)*bell((y-630)/26);
        const lobe=bell((ax-55)/16)*bell((y-633)/19);
        const cut=bell((ax+71)/19)*bell((y-715)/43);
        radius+=burl*.18+lobe*.19+cut*(.075+.031*sin(y*.20)+.025*grain);
        age+=.41*cut+.09*burl;
        const rr=unit*r*radius;
        const disturbance = (grain*1.16+coarse*.72)*.022 + .029*sin(flute*4+.6);
        const x=center.x+sin(ang)*rr;
        const h=center.y+disturbance*min(1,r/32);
        const d=center.z+cos(ang)*rr*(.80+.06*w1);
        const twist=(1-.36*bottom)*.05*sin(a*5+y*.019)+.11*burl+.06*lobe;
        wood.vertex(x,h,d,(a+twist+.39*whorl-grow*.39)*.66,
               h+.037*sin(cortex*6)+.095*burl, max(.009,ao),age,0);
        if(!(i%3 || j%4))ambient.deposit(x,h,d,1,true);
      }
      if(i)connect(wood.count-2*ring.length,ring.length-1);
    }
  }

  // Parallel-transport frames keep the grain continuous around a crooked
  // bough, even where its tangent becomes horizontal.
  function bough(path, sides=10, steps=3, options={}) {
    const {young=.12, rough=.8, roll=rnd(0,tau), gap=0} = options;
    const data = options.metric ? path : path.map(a=>node(...a));
    const sections=(data.length-1)*steps;
    const pts=[];
    for(let i=0;i<=sections;i++)pts.push(curve(data,i/steps));
    for(let i=0;i<sections;i++){
      const p=new V().fromArray(pts[i]), axis=new V().fromArray(pts[i+1]).sub(p);
      limbs.push({p,axis,inverse:1/max(1e-8,axis.lengthSq()),r0:pts[i][3],r1:pts[i+1][3]});
    }
    const cap=(a,b,atStart)=>{
      const axis=new V().fromArray(a).sub(new V().fromArray(b)).normalize();
      const p=new V().fromArray(a);
      for(const [r,t] of [[.63,.46],[.025,.74]]) {
        const q=p.clone().addScaledVector(axis,t*a[3]);
        if(atStart)pts.unshift([q.x,q.y,q.z,r*a[3]]);
        else pts.push([q.x,q.y,q.z,r*a[3]]);
      }
    };
    cap(data[0],data[1],true);
    cap(data[data.length-1],data[data.length-2],false);
    const count=pts.length-1;
    let U=new V(1,0,0);
    const D=new V(), B=new V();
    // The buttress roots start thin inside the heartwood and broaden as
    // they emerge. Anchor UV scale to the mature section of each limb.
    const mature=data.reduce((r,p)=>max(r,p[3]),0);
    const circumference = max(.042,data[0][3]*tau,.84*mature*tau);
    let run=0;
    for(let i=0;i<=count;i++) {
      const a=pts[max(0,i-1)], b=pts[min(count,i+1)];
      const [x,y,z,rad]=pts[i];
      if(i)run+=sqrt((x-a[0])**2+(y-a[1])**2+(z-a[2])**2);
      D.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
      if(abs(U.dot(D))>.985)U.set(0,0,1);
      B.crossVectors(D,U).normalize();
      U.crossVectors(B,D).normalize();
      const t=i/count;
      const r=max(.00035,rad);
      const collar = 1+.13*rough*bell((t-.115)/.056);
      for(let j=0;j<=sides;j++) {
        const phi=tau*j/sides, twist=phi+roll+run*.74;
        const hook=.082*sin(twist*3+run*3.7)+.042*sin(6*phi+roll+run*1.84);
        const wave=noise(cos(phi)*3+run*.69,sin(phi)*2+run*8+roll);
        const split=max(0,sin(5*phi+run*1.3+roll+wave))**12;
        const mul=1+rough*(hook+.168*wave-.145*split);
        const angle=phi+.072*rough*sin(run*4+phi*3);
        const se=sin(angle)*r*mul*collar, co=cos(angle)*r*mul*collar;
        const X=x+U.x*co+B.x*se,H=y+U.y*co+B.y*se,Z=z+U.z*co+B.z*se;
        const shadow=1-.24*split*rough+.12*wave-.55*gap*(1-t);
        wood.vertex(X,H,Z,(j/sides+run*.09+.018*wave)*circumference,run+roll,shadow,
               young+.09*wave,0);
        if(r>.058 && j%3===0)ambient.deposit(X,H,Z,1,true);
      }
      if(i)connect(wood.count-2*(sides+1),sides);
    }
  }

  function oldWood() {
    heartwood();
    // Root flare. The buried ends all continue below the ground plane.
    const roots=[
      [[90,727,.14,6],[95,749,.266,11],[102,761,.34,15],[104,781,.39,17],[95,798,.46,22],
        [74,816,.54,17],[61,847,.60,16],[38,878,.79,11],[12,917,.88,4],[4,968,.98,1]],
      [[124,795,.26,12],[119,810,.38,19],[115,828,.49,18],[119,854,.59,22],
        [101,883,.72,24],[92,914,.85,10],[90,951,.96,1]],
      [[55,688,.04,13],[57,706,.13,15],[67,724,.20,12],[76,754,.20,13],
        [85,779,.27,14],[87,789,.27,10],[73,806,.29,15],[57,840,.34,9],[43,873,.41,2]],
      [[149,701,.16,17],[159,727,.25,15],[174,752,.28,19],[169,781,.34,19],
        [171,808,.43,19],[181,834,.54,21],[178,864,.62,18],[196,898,.82,16],[211,935,.97,4]],
      [[113,703,.157,8],[122,720,.282,15],[134,738,.34,17],[143,757,.38,16],[145,789,.42,14],
        [156,809,.51,14],[150,831,.56,13],[157,852,.62,11],[149,874,.73,14],[128,915,.94,9],[113,949,1,1]],
      [[165,694,.00,10],[181,712,.07,14],[185,738,.10,12],[196,757,.13,17],
        [217,780,.20,15],[222,806,.21,20],[226,822,.27,18],[236,850,.39,19],
        [279,873,.51,11],[311,897,.74,6],[326,949,.88,1]],
      [[173,754,.19,14],[187,774,.27,22],[207,800,.33,14],[204,822,.41,15],
        [218,845,.46,16],[237,860,.55,15],[249,885,.62,9],[268,896,.69,6],[284,936,.83,2]],
      [[198,794,.16,21],[210,826,.07,22],[239,839,.05,12],[252,859,-.03,9],
        [283,866,-.1,10],[313,881,-.12,5],[342,923,-.15,.2]],
      [[90,795,.18,14],[72,812,.15,13],[64,834,.12,12],[39,855,.05,8],
        [10,870,-.05,6],[-36,916,-.12,3]],
      [[137,688,.18,6],[135,706,.31,10],[143,720,.39,10],[153,733,.40,8],
        [165,750,.39,5],[171,769,.35,2]],
      [[54,682,.10,6],[51,697,.16,7],[55,705,.19,8],[62,710,.22,8],
        [72,719,.26,5],[79,744,.28,4],[86,759,.26,.5]]
    ];
    roots.forEach((r,i)=>bough(r,i<7?13:9,4,{rough:1.27,gap:.53,young:i===2?.53:.16}));
    // Low lateral roots: the crown leans into the wind while the
    // pedestals twist down and disappear at different depths.
    const spurs=[
      [[103,781,.37,11],[97,794,.52,15],[80,808,.61,14],[61,816,.68,12],
       [54,840,.78,9],[29,861,.87,8],[24,884,.92,6],[5,899,1.02,4],[-24,929,1.1,.8]],
      [[114,835,.55,11],[110,855,.71,15],[92,874,.84,11],[79,895,.96,8],[71,934,1.07,2]],
      [[168,829,.47,10],[182,853,.63,12],[208,862,.7,11],[217,873,.73,9],[221,881,.78,7],
       [229,887,.84,7],[247,889,.92,6],[264,893,1.04,5],[272,899,1.12,3],[281,925,1.18,.8]],
      [[222,804,.19,10],[234,819,.28,12],[246,842,.38,13],[270,851,.47,7],
       [291,869,.52,6],[309,878,.57,4],[321,881,.66,4],[337,899,.74,.6]],
      [[207,820,.24,6],[213,836,.29,8],[222,840,.42,7],[232,859,.54,6],[242,871,.67,6],
       [257,882,.78,5],[277,885,.85,4],[295,883,.93,3],[321,901,1.04,.9]]
    ];
    spurs.forEach(r=>bough(r,9,3,{rough:1.38,gap:.69,young:.17}));
    // Measured in metres against the same 21.8 cm soil as the field.
    // The roots at the edge of the path surface twice before diving below
    // it. Each starts inside a thicker root. No flat caps above the loam.
    const rootlets=[
      [[.71,.326,.794,.054],[.69,.273,.885,.041],[.717,.253,.971,.038],
       [.773,.239,1.017,.032],[.823,.227,1.094,.026],[.861,.231,1.156,.021],
       [.929,.223,1.192,.016],[.962,.177,1.217,.009],[.984,.089,1.27,.003]],
      [[.726,.248,.994,.022],[.675,.242,1.041,.017],[.662,.226,1.134,.015],
       [.631,.218,1.182,.01],[.614,.172,1.213,.006],[.571,.094,1.271,.002]],
      [[.985,.296,.936,.039],[1.057,.253,1.032,.031],[1.077,.231,1.107,.027],
       [1.137,.239,1.154,.021],[1.198,.251,1.19,.019],[1.259,.236,1.253,.013],
       [1.278,.193,1.276,.008],[1.292,.107,1.311,.004]],
      [[1.156,.238,1.166,.013],[1.198,.23,1.154,.011],[1.274,.219,1.159,.007],
       [1.329,.17,1.184,.004],[1.361,.113,1.166,.002]],
      [[.921,.332,.746,.041],[.996,.289,.836,.043],[1.011,.273,.875,.033],
       [1.064,.244,.942,.028],[1.123,.238,.986,.022],[1.161,.24,.99,.018],
       [1.193,.224,1.024,.015],[1.27,.189,1.06,.009],[1.31,.102,1.06,.003]],
      [[.384,.33,.766,.055],[.428,.268,.87,.041],[.472,.252,.896,.033],
       [.496,.236,.953,.029],[.507,.223,1.012,.018],[.548,.221,1.047,.014],
       [.588,.201,1.06,.01],[.611,.101,1.092,.004]]
    ];
    rootlets.forEach((r,i)=>bough(r,7,3,{rough:1.24,young:.21,metric:true,roll:i*2.4,gap:.71}));
    const ridges=[
      [[78,581,.24,19],[76,607,.34,18],[78,637,.38,16],[88,652,.41,14],
        [103,669,.42,12],[104,689,.39,11],[118,712,.37,10],[140,731,.32,8]],
      [[145,576,.05,13],[156,597,.16,16],[154,623,.22,15],[151,641,.26,12],
        [138,656,.36,9],[133,663,.33,3]],
      [[47,612,.07,13],[57,624,.17,13],[58,640,.23,14],[71,664,.25,10],
        [76,692,.30,9],[88,711,.27,4]],
      [[146,624,.24,7],[149,632,.36,7],[145,643,.40,6],[132,654,.45,5],
        [123,658,.43,4],[113,657,.37,.6]],
      [[191,604,-.1,7],[192,620,.02,9],[185,643,.09,11],[170,656,.23,10],[168,677,.23,8],
        [165,693,.26,11],[173,716,.22,8],[181,736,.14,4]],
      [[111,506,.19,15],[128,526,.27,15],[133,551,.33,17],[132,572,.33,19],
        [117,593,.37,16],[105,616,.37,12],[102,628,.35,4]]
    ];
    ridges.forEach(r=>bough(r,12,5,{rough:1.19,gap:.72,young:.10}));
    // The remnant of a lost limb, with callus pushing over the torn lip.
    bough([[83,768,.17,12],[80,749,.25,15],[71,736,.29,14],[55,720,.32,11],
      [52,703,.31,9],[58,697,.32,6],[50,690,.34,4],[52,681,.35,1]],11,4,{young:.25,gap:.66,rough:1.19});
    bough([[60,726,.23,9],[51,717,.29,8],[46,708,.31,6],[45,702,.32,4],
      [40,696,.33,1.7]],9,3,{young:.34,rough:1.33});
    const stubs=[
      [[37,581,.04,15],[33,609,.06,12],[24,620,.09,11],[18,623,.13,5],[17,625,.15,1]],
      [[55,637,.02,13],[49,649,.07,9],[43,664,.11,6],[38,665,.13,2]],
      [[60,688,.09,11],[54,700,.16,10],[48,700,.20,6],[44,701,.23,2]],
      [[50,630,.21,11],[53,624,.28,9],[57,622,.31,8],[60,617,.33,4],[64,616,.35,.6]],
      [[159,620,.09,18],[178,630,.10,14],[189,630,.14,11],[200,628,.16,8],[205,624,.20,1]],
      [[200,763,.13,7],[214,767,.17,9],[225,774,.12,6],[230,785,.14,2]]
    ];
    stubs.forEach(r=>bough(r,9,4,{rough:1.71,gap:.71,young:.36}));

    // Major forks. The middle gap and staggered negative spaces are intentional.
    bough([[98,662,.17,15],[74,631,.24,21],[52,596,.15,33],[29,539,.08,42],[1,499,.06,35],[-12,451,.01,29],
      [13,399,-.05,25],[6,352,-.14,21],[-3,312,-.17,14],[16,247,-.12,13],
      [8,208,-.17,9],[2,148,-.09,3]],14,4,{rough:1});
    bough([[71,584,-.01,24],[51,553,.02,31],[32,514,.09,30],[17,474,.13,24],[22,427,.18,21],
      [30,396,.19,14],[49,381,.17,12],[43,340,.15,7],[54,308,.23,3]],13,4);
    bough([[101,612,-.03,46],[128,575,-.03,46],[136,539,-.04,42],[129,496,-.09,35],
      [107,447,-.14,32],[107,398,-.10,30],[122,360,-.16,27],[114,308,-.17,23],
      [89,275,-.15,18],[85,228,-.11,16],[74,204,-.06,12],[62,166,-.03,6],[69,110,-.02,2]],16,4,{rough:1.08});
    bough([[111,619,-.05,29],[140,598,.04,28],[142,570,.07,26],[149,537,.08,19],
      [170,516,.11,19],[204,507,.06,15],[212,478,.02,14],[234,451,-.01,10],
      [252,439,-.01,8],[267,418,-.02,3]],13,4);
    bough([[163,540,-.04,22],[179,508,-.07,19],[180,462,-.09,18],[197,421,-.13,15],
      [201,385,-.10,13],[213,365,-.06,10],[242,351,-.11,6],[255,326,-.08,3]],11,4);
    bough([[136,579,-.09,17],[159,559,-.11,18],[166,537,-.16,16],[185,481,-.20,18],[175,446,-.19,15],
      [154,415,-.17,11],[154,382,-.20,9],[177,336,-.22,8],[197,308,-.21,2]],11,3);
    bough([[109,442,-.04,18],[91,415,.03,16],[63,396,.13,14],[71,366,.19,13],
      [82,336,.24,12],[79,318,.30,11],[78,294,.36,9],[89,270,.34,7],[79,230,.32,3]],11,5,{young:.29});
    bough([[120,357,-.12,19],[138,311,-.09,16],[146,281,-.07,15],[175,246,-.03,13],
      [197,245,-.06,11],[226,224,-.09,9],[228,191,-.12,3]],11,3);
    bough([[97,280,-.09,15],[116,250,.03,14],[132,226,.02,11],[150,209,.08,7],
      [158,164,.15,3]],10,3);
    bough([[111,492,.07,14],[89,471,.14,12],[88,442,.22,9],[69,418,.22,5],
      [43,416,.21,3],[17,402,.22,1]],10,3);

    const branches=[
      [[81,325,.30,7],[77,292,.39,6],[99,289,.42,6],[128,271,.46,3],[144,241,.48,1]],
      [[76,331,.22,5],[64,335,.34,4],[44,334,.41,3],[18,311,.46,2],[-9,307,.48,1]],
      [[89,302,.21,6],[97,290,.31,5],[115,291,.39,4],[128,298,.40,4],
        [132,309,.43,3.7],[144,319,.47,3.4],[149,334,.49,3],[157,341,.52,2.6],
        [160,352,.53,2.6],[172,359,.57,2],[178,355,.60,1.9],[194,353,.62,1.4],[209,342,.63,1]],
      [[121,352,.13,6],[147,324,.23,5],[168,320,.33,4],[197,300,.34,3],
        [219,297,.36,2],[245,285,.36,1]],
      [[211,373,-.04,6],[225,343,-.01,5],[248,319,.05,4],[267,297,.12,3],[281,273,.17,.8]],
      [[205,491,.04,7],[241,493,.11,5],[262,473,.11,3],[302,482,.21,2],[324,485,.22,1]],
      [[200,499,.06,6],[233,502,.14,5],[263,511,.20,3],[283,533,.24,2],[308,538,.29,.7]],
      [[175,544,.06,10],[188,527,.15,8],[193,491,.20,7],[219,482,.22,5],
        [242,462,.22,3],[258,455,.27,1.5]],
      [[185,630,.02,7],[197,621,.08,6],[205,606,.14,5],[202,578,.16,3],[214,561,.19,.8]],
      [[201,621,.12,5],[214,604,.19,4],[235,594,.25,2.5],[244,573,.31,1]],
      [[134,579,.08,13],[116,574,.21,10],[100,578,.31,8],[79,570,.45,6],
        [56,546,.58,4],[57,513,.61,3],[60,489,.61,1]],
      [[114,576,.23,8],[89,575,.44,6],[90,544,.63,4],[78,526,.68,3],[79,474,.72,2],[75,442,.70,.8]],
      [[96,575,.39,4],[109,559,.54,4],[115,532,.57,3],[148,508,.56,1]],
      [[94,573,.41,4],[84,548,.57,3],[91,508,.67,2],[104,475,.72,1]],
      [[15,559,.01,7],[3,536,.1,6],[4,508,.21,3],[-9,492,.22,1]],
      [[22,622,.06,5],[11,605,.1,2],[1,587,.12,1],[-4,545,.13,.4]]
    ];
    branches.forEach(r=>bough(r,7,3,{young:.46,rough:.76}));
    const callus=[
      [[93,604,.31,6],[98,601,.39,8],[103,610,.43,6],[114,613,.48,7],[118,618,.52,5],[117,625,.48,2]],
      [[147,621,.30,4],[146,634,.38,5],[140,647,.43,4],[132,653,.45,4],[127,659,.37,1]],
      [[135,657,.32,6],[151,649,.37,5],[157,638,.34,4],[158,629,.30,2]],
      [[45,669,.11,4],[48,680,.16,6],[52,688,.24,5],[62,693,.26,4],[64,701,.22,1]],
      [[54,680,.15,3],[60,682,.21,5],[64,687,.27,4],[75,698,.27,3],[76,710,.23,.5]],
      [[61,706,.15,3],[68,717,.24,6],[76,730,.29,3],[73,748,.26,4],[80,762,.27,3],[91,779,.20,1]],
      [[65,742,.11,4],[64,752,.16,4],[64,764,.19,5],[67,779,.19,3],[60,788,.16,.4]],
      [[114,787,.31,4],[99,797,.44,6],[95,803,.51,6],[82,813,.60,5],[72,827,.60,4],
        [73,842,.64,3],[67,858,.55,.5]],
      [[114,832,.38,6],[109,838,.59,8],[101,844,.71,8],[100,853,.76,7],[89,869,.77,3],[93,875,.69,.4]],
      [[201,799,.11,5],[211,801,.26,7],[224,801,.36,6],[228,807,.38,3],[228,815,.35,.4]],
      [[224,829,.16,7],[231,838,.27,8],[243,846,.33,6],[245,856,.35,4],[254,863,.30,1]]
    ];
    callus.forEach((r,i)=>bough(r,7,3,{young:i>=3&&i<7?.51:.23,rough:1.56,gap:.74}));
    // The bank meets one buttress higher on the uphill side.
    for(let i=0;i<wood.count*3;i+=3){
      const x=wood.pos[i],h=wood.pos[i+1],z=wood.pos[i+2];
      if(x>.17||h>.62||z<.18)continue;
      const w=saturate((.17-x)*2.34)*saturate((.62-h)*2.93)*saturate((z-.18)*2.6);
      wood.pos[i+1]-=.082*w;
    }
  }

  const twigDir=new V(),twigNormal=new V(),twigSide=new V();
  function strand(a,b,ra,rb,fa,fb,young) {
    const R=twigDir.subVectors(b,a);
    const normal=twigNormal.subVectors(eye,a);
    const axis=twigSide.crossVectors(R,normal).normalize();
    R.normalize();
    const k=twig.count;
    function pair(p,r,f,y) {
      const radius=max(bush?.00251:.0019,r);
      const overlap=(y-.5)*radius*.91;
      for(let sign=-1;sign<=1;sign+=2) {
        const s=sign*radius;
        const i=twig.vertex(p.x+s*axis.x+overlap*R.x,p.y+s*axis.y+overlap*R.y,
                p.z+s*axis.z+overlap*R.z,sign,y,1,young,f);
        axis.toArray(twig.normal,i);
      }
    }
    pair(a,ra,fa,0);
    pair(b,rb,fb,1);
    twig.quad(k,k+2);
  }
  function attach(p,radius) {
    const foot=new V(), q=new V();
    let nearest=Infinity;
    for(const {p:a,axis,inverse,r0,r1} of limbs) {
      const t=saturate(q.subVectors(p,a).dot(axis)*inverse);
      q.copy(a).addScaledVector(axis,t);
      const distance=p.distanceTo(q)-.81*mix(r0,r1,t);
      if(distance < .0005)return;
      if(distance<nearest) {
        nearest=distance;
        foot.copy(q);
      }
    }
    const joint=foot.clone().lerp(p,.53);
    joint.y-=nearest*.105;
    joint.x+=nearest*.062;
    strand(foot,joint,radius*1.33,radius*1.14,0,0,.31);
    strand(joint,p,radius*1.14,radius,0,0,.36);
  }
  const offset = (s,sy=s,sz=s)=>new V(rnd(-s,s),rnd(-sy,sy),rnd(-sz,sz));
  const shootDir=new V(),bx=new V(),bz=new V(),curl=new V(),shootMid=new V();
  const pos=new V(),along=new V(),across=new V(),side=new V(),up=new V(),axis=new V();
  function sprig(base,tip,age,hue,scale=1,start=.38,end=1) {
    const dir = shootDir.subVectors(tip,base);
    const len = dir.length();
    dir.multiplyScalar(1/max(.000001,len));
    bx.crossVectors(dir,abs(dir.y)<.91 ? Y : Z).normalize();
    bz.crossVectors(bx,dir);
    curl.set(rnd(-.123,.123),rnd(-.123,.123),rnd(-.123,.123)).multiplyScalar(len);
    curl.y -= .045 * len;
    const mid = shootMid.lerpVectors(base,tip,.54).add(curl);
    const flex=mix(start,end,.54), radius=rnd(.0031,.0056)*scale, amber=rnd(.33,.69);
    strand(base,mid,radius,radius*.64,start,flex,amber);
    strand(mid,tip,radius*.64,.0016,flex,end,amber+.11);
    const count = max(5,min(13,floor(len/(bush?.024:.028)+rnd(.8,2.8))));
    const phase = rnd(0,tau), increment = rnd(2.16,2.85);
    const baseSize = rnd(.81,1.11)*scale;
    const hueShift = rnd(-.13,.15), water = rnd(.68,.97);
    for(let j=0;j<count;j++) {
      // The thorn leaves alternate. Opposite pairs on an olive
      // rotate from node to node and part as a twig elongates.
      const pair=!bush && (j%2===1 || j+1<count);
      const stagger=pair ? (j%2 ? -.29 : .29) : 0;
      const t=(j+rnd(.27,.74)+stagger)/count;
      if(t<=.54)pos.lerpVectors(base,mid,t/.54);
      else pos.lerpVectors(mid,tip,(t-.54)/.46);
      const bearing=bush?j*increment:floor(j*.5)*(1.31+.79*(increment-2.16))+PI*(j%2);
      const a=phase+bearing+(bush?.49:.32)*rnd(-1,1);
      side.copy(bx).multiplyScalar(cos(a)).addScaledVector(bz,sin(a));
      const length = (bush?rnd(.045,.078):rnd(.050,.093))*baseSize*(1-.212*t*t);
      const width = length * (bush?rnd(.236,.397):rnd(.176,.257));
      const tilt = rnd(.22,1.07)+.56*t;
      along.copy(side).addScaledVector(dir,tilt).addScaledVector(Y,rnd(.034,.72));
      // New leaves on a cane turn up, the older tips along an olive
      // shoot hang just below the bearing of the parent twig.
      along.y+=(bush ? .17 : -.39)*t*(1-.57*dir.y);
      along.x+=.094*t;
      along.normalize();
      up.copy(Y).addScaledVector(dir,rnd(-.25,.38)).addScaledVector(side,rnd(-.54,.31));
      across.crossVectors(along,up).normalize();
      const r=rnd(-1.05,1.05)+.18*dir.x;
      axis.crossVectors(along,across);
      across.multiplyScalar(cos(r)*width).addScaledVector(axis,sin(r)*width);
      along.multiplyScalar(length);
      const gold = saturate(hue+hueShift+rnd(-.14,.14)+t*.118);
      const k=16*total++;
      if(k===foliage.length) {
        const grown=new Float32Array(k*2);
        grown.set(foliage);
        foliage=grown;
      }
      pos.toArray(foliage,k);
      foliage[k+3]=rnd(0,tau);
      along.toArray(foliage,k+4);
      foliage[k+7]=mix(start,end,t);
      across.toArray(foliage,k+8);
      foliage[k+12]=gold;
      foliage[k+13]=rnd();
      foliage[k+14]=saturate(1-age+rnd(-.32,.22)+t*.23)*water;
      ambient.deposit(pos.x+.5*along.x,pos.y+.5*along.y,pos.z+.5*along.z,length*width*.71);
    }
  }

  // The lateral briar canes arch under their own weight. Fresh shoots
  // on those old, horizontal stems turn upward in search of light.
  function archCane(p) {
    const tip=saturate((Math.abs(p.x)-.36)*1.27);
    p.y-=tip*tip*(.127+.117*saturate(-p.x))+.043*max(0,p.z);
    p.z+=tip*(.073-.065*p.x);
  }

  // A crown consists of asymmetrical sprays distributed around branch
  // junctions. Shoots on one twig inherit both leaf colour and orientation.
  function spray(root,x,y,z,rx,ry,rz,n,gold=.46,size=1,age=.39,flush=0) {
    const restore=rnd;
    rnd=random(Math.imul(x,17027)^Math.imul(y,9923));
    const anchor=point(...root);
    attach(anchor,.016);
    const center=point(x,y,z);
    const base=anchor.clone().lerp(center,rnd(.33,.59)).add(offset(.045));
    const drive=new V().subVectors(center,anchor).normalize();
    strand(anchor,base,.016,.011,0,.16,rnd(.17,.34));
    const density=bush?3.87:4.39;
    let remaining=n;
    while(remaining>0) {
      const family=min(remaining,floor(rnd(3,7)));
      remaining-=family;
      const bearing = rnd(0,tau);
      const v = rnd(-1,1), h = sqrt(1-v*v);
      const axis = new V(cos(bearing)*h,v,sin(bearing)*h);
      const r = rnd(.48,1.08);
      const target = new V(center.x+axis.x*rx*unit*r,center.y+axis.y*ry*unit*r,center.z+axis.z*rz*r);
      if(bush)archCane(target);
      const elbow = base.clone().lerp(target,.41).add(offset(.052));
      const fork = elbow.clone().lerp(target,.52).add(offset(.044));
      const tint=rnd(.23,.51);
      // On two sunlit canes dark older leaves remain beneath the spring flush.
      const mature=flush*saturate(.49-.68*v+.13*axis.z);
      strand(base,elbow,.0112,.008,.16,.20,tint);
      strand(elbow,fork,.008,.006,.20,.30,tint);
      for(let i=0;i<family;i++) {
        const breadth = rnd(.18,.46);
        const tip = target.clone().add(offset(breadth*rx*unit,breadth*ry*unit,breadth*rz));
        const out = axis.clone().multiplyScalar(.54).addScaledVector(drive,bush?.38:.49)
          .addScaledVector(Y,bush?.38:.23).add(offset(.35)).normalize();
        const branch = fork.clone().lerp(tip,.91).addScaledVector(out,-.058);
        if(bush)branch.y-=.038*max(0,abs(branch.x)-.54);
        strand(fork,branch,.0068,.004,.30,.39,tint+.07);
        const groupHue = saturate(gold+rnd(-.22,.18)-.82*mature);
        const count=floor(rnd(density-1.9,density+2.65));
        const scale=rnd(.81,1.13)*size*(bush?.91:.898);
        for(let j=0;j<count;j++) {
          const length = rnd(.128,.245)*scale;
          const dir = out.clone().multiplyScalar(rnd(.52,1.13)).add(offset(bush?.74:.62)).normalize();
          const end = branch.clone().addScaledVector(dir,length);
          sprig(branch,end,age+mature,groupHue,scale,.39,rnd(.72,1.07));
        }
      }
    }
    rnd=restore;
  }
  function shoots(list) {
    for(const [source,target,hue=.42,scale=.99] of list) {
      const b = point(...source), e = point(...target);
      attach(b,.007);
      const mid = b.clone().lerp(e,rnd(.36,.51)).add(offset(.027));
      strand(b,mid,.007,.005,0,.41,.38);
      sprig(mid,e,.21,hue,scale,.41,1.18);
      const count = floor(rnd(2,5));
      for(let k=0;k<count;k++) {
        const u=rnd(.19,.92), start=b.clone().lerp(mid,u);
        const end=start.clone().lerp(e,rnd(.41,.74));
        end.add(offset(.106,.078,.113));
        sprig(start,end,.31,hue+rnd(-.17,.13),scale*rnd(.68,.97),.41*u,.94);
      }
    }
  }

  function brushwood(paths) {
    const restore=rnd;
    rnd=random(881520);
    for(const path of paths) {
      const points=path.map(p=>point(...p));
      attach(points[0],.0072);
      const count=points.length-1;
      const age=rnd(.35,.71);
      for(let i=0;i<count;++i) {
        const a=points[i],b=points[i+1],u=i/count;
        const start=.277*u*u, end=.277*((i+1)/count)**2;
        const bend=a.clone().add(b).multiplyScalar(.5625)
          .addScaledVector(points[max(i-1,0)],-.0625)
          .addScaledVector(points[min(i+2,count)],-.0625);
        bend.x+=.0058*sin(16*b.y+5*a.z);
        bend.y+=.0061*cos(23*b.x+7*a.y);
        strand(a,bend,mix(.0063,.0021,u),mix(.0046,.0016,u),start,mix(start,end,.5),age);
        strand(bend,b,mix(.0046,.0016,u),mix(.0055,.0017,u),mix(start,end,.5),end,age);
        const unit=new V().subVectors(b,a).normalize();
        const off=new V(-unit.y,unit.x,unit.z*.2).normalize();
        for(let side=-1;side<=1;side+=2) {
          if(rnd()<.34)continue;
          const q=b.clone().addScaledVector(unit,rnd(.017,.081))
            .addScaledVector(off,rnd(.029,.095)*side).add(offset(.022));
          const p=q.clone().addScaledVector(unit,rnd(.018,.096)).add(offset(.034));
          q.lerp(b.clone().lerp(p,.55),.38);
          strand(b,q,.0036,.0023,end,end+.09,age+.07);
          strand(q,p,.0023,.0012,end+.09,end+.19,age+.08);
          if(rnd()<.42) {
            const v=q.clone().addScaledVector(off,rnd(.04,.08)*side).add(offset(.042));
            strand(q,v,.0025,.0015,end+.09,end+.2,age);
          }
          if(rnd()<.32) {
            const e=p.clone().addScaledVector(unit,rnd(.072,.154)).add(offset(.052));
            sprig(p,e,.29,rnd(.25,.63),rnd(.59,.93),end+.19,.71);
          }
        }
      }
    }
    rnd=restore;
  }

  function olive() {
    oldWood();
    // Crossing limbs are separated in depth, leaving a sightline between
    // the inclined leader and the drooping right fork as the wind turns it.
    bough([[146,281,-.07,10],[154,274,.05,8],[171,271,.15,7],[178,250,.19,6],
      [201,240,.27,4],[207,207,.31,3],[222,170,.35,.7]],8,3,{young:.35});
    bough([[248,319,.05,5],[269,316,.17,4],[288,325,.23,3],[306,311,.32,1.3],
      [319,287,.39,.4]],7,3,{young:.48});
    bough([[233,502,.14,5],[253,494,.25,5],[277,491,.35,4],[302,497,.40,3],
      [325,493,.48,2],[338,473,.51,.7]],7,3,{young:.52});
    bough([[43,340,.15,7],[26,335,.26,6],[13,325,.34,4],[-13,309,.43,3],
      [-29,275,.48,.8]],7,3,{young:.43});
    bough([[103,669,.42,7],[91,650,.45,5],[74,642,.47,4],[60,637,.56,2],
      [47,615,.62,1]],7,3,{young:.25});
    // The upper crown is broken into several different ages of growth.
    spray([63,151,-.03],30,103,-.13,81,37,.45,52,.52,.97,.25);
    spray([74,204,-.06],101,128,.06,54,46,.31,47,.54,.99,.23);
    spray([15,240,-.12],-15,197,-.26,83,70,.57,54,.34,.98,.51);
    spray([83,222,-.14],68,188,-.19,77,48,.56,44,.38,1,.39);
    spray([132,226,.01],149,179,.02,64,47,.39,53,.49,.94,.31);
    spray([185,246,-.03],214,196,-.07,45,39,.39,42,.46,.95,.33);
    spray([226,224,-.09],239,210,.09,23,24,.18,18,.47,.86,.29);
    spray([149,279,-.08],160,238,-.06,56,31,.37,28,.38,.94,.38);
    spray([70,263,.33],63,215,.55,48,35,.23,38,.52,1,.19);
    spray([2,312,-.13],-2,282,-.06,59,61,.49,39,.34,1,.51);
    spray([121,351,-.12],121,316,-.35,44,82,.31,33,.28,.95,.58);
    spray([14,399,-.06],8,379,-.10,41,47,.34,24,.35,.91,.52);
    spray([201,383,-.10],225,351,-.19,42,42,.31,29,.31,1.04,.55);
    spray([248,319,.05],259,323,.17,51,32,.28,36,.39,.97,.48);
    spray([256,318,.03],307,317,.18,23,26,.24,16,.37,.84,.48);
    spray([178,454,-.09],156,452,-.25,47,52,.34,29,.31,.94,.56);
    spray([232,449,-.03],227,444,-.19,43,38,.39,33,.27,.99,.60);
    spray([249,448,.14],281,483,-.05,53,49,.42,50,.31,.97,.55);
    spray([283,477,.17],322,464,.15,26,36,.24,17,.39,.86,.46);
    spray([218,474,.23],206,489,.32,36,28,.22,18,.33,.88,.46);
    spray([195,597,.12],216,564,.05,33,45,.22,18,.42,.91,.47);
    spray([156,555,.02],145,517,.10,31,31,.16,11,.35,.84,.68);
    spray([134,228,.03],154,162,.15,37,29,.23,24,.56,.92,.28);
    spray([165,310,-.17],176,291,-.32,35,42,.17,28,.27,.83,.51);
    spray([147,350,-.17],169,404,-.32,43,54,.27,25,.28,.90,.58);
    spray([168,445,-.11],169,447,.01,31,46,.16,16,.27,.84,.55);
    spray([214,395,-.10],235,382,-.32,27,21,.15,10,.31,.85,.44);
    spray([53,415,.17],27,407,-.19,45,52,.28,21,.48,.86,.54);
    spray([192,525,.15],219,553,.17,25,44,.24,15,.49,.77,.51);
    spray([96,281,.23],103,249,.49,45,29,.22,18,.41,.92,.32);
    spray([85,189,-.10],99,130,-.17,45,33,.38,16,.47,.94,.32);
    spray([72,181,-.09],87,150,-.26,52,57,.31,29,.39,1,.41);
    spray([42,328,.08],48,349,-.21,49,46,.34,27,.37,.87,.45);
    spray([182,510,.10],206,559,-.21,22,37,.22,16,.27,.97,.62);
    spray([205,606,.15],221,579,.17,28,35,.26,23,.36,.92,.48);
    spray([207,603,.15],194,577,-.23,25,32,.19,13,.37,.83,.39);
    spray([203,465,-.09],212,432,-.29,37,31,.34,19,.27,.88,.49);
    spray([249,447,-.01],282,483,-.24,42,38,.33,26,.29,.87,.57);
    brushwood([
      [[18,623,.13],[11,604,.14],[5,597,.15],[-4,566,.19]],
      [[54,549,.58],[44,530,.61],[21,522,.65],[6,508,.69]],
      [[77,570,.45],[60,574,.55],[47,556,.63],[46,543,.66],[28,531,.70]],
      [[79,570,.45],[89,583,.56],[110,575,.59],[121,561,.62],[141,558,.69]],
      [[96,575,.39],[106,547,.57],[103,521,.65],[115,499,.71]],
      [[56,546,.58],[64,532,.67],[59,504,.67],[42,481,.71]],
      [[55,507,.61],[43,491,.66],[38,467,.68],[19,456,.69]],
      [[82,512,.68],[93,497,.71],[109,492,.73],[132,476,.76]],
      [[193,491,.20],[180,500,.28],[164,506,.30],[145,529,.33]],
      [[233,502,.14],[260,505,.18],[272,496,.22],[301,510,.25]],
      [[263,511,.20],[263,536,.22],[275,548,.25],[272,564,.27]],
      [[189,630,.14],[191,599,.16],[205,580,.21],[221,536,.24]],
      [[209,607,.14],[224,613,.18],[236,623,.21],[227,642,.25]],
      [[201,621,.12],[214,600,.17],[244,586,.19],[254,567,.21]],
      [[77,292,.39],[62,280,.44],[53,255,.49],[37,242,.55]],
      [[115,291,.39],[131,287,.48],[155,280,.55],[177,260,.62]],
      [[132,309,.43],[155,319,.49],[173,314,.55],[182,295,.61]],
      [[160,352,.53],[176,344,.56],[190,324,.60],[211,314,.63]],
      [[178,355,.60],[186,366,.64],[211,359,.67],[239,342,.68]],
      [[64,335,.34],[53,352,.39],[35,356,.40],[14,346,.44]],
      [[72,354,.23],[83,334,.27],[98,317,.30],[103,298,.32]],
      [[42,396,.15],[59,403,.23],[80,400,.25],[103,402,.27],[132,397,.29]],
      [[89,416,.08],[103,393,.17],[123,381,.18],[134,359,.23]],
      [[91,415,.03],[104,410,.06],[133,409,.09],[164,386,.12]],
      [[201,385,-.10],[217,399,-.02],[231,409,.01],[257,418,.03]]
    ]);
    // Sparser, exposed shoots at the front and on the skyline.
    shoots([
      [[59,112,.08],[23,42,.18],.56], [[69,103,.11],[56,51,.2],.62],
      [[91,115,.17],[118,46,.27],.56], [[135,158,.18],[140,104,.23],.58],
      [[216,188,.22],[226,142,.28],.62], [[223,210,.12],[262,178,.16],.48],
      [[180,246,.13],[195,189,.25],.51], [[129,266,.45],[161,204,.56],.58],
      [[95,289,.42],[114,232,.56],.51], [[42,333,.41],[21,267,.59],.44],
      [[74,301,.39],[68,258,.55],.56], [[178,351,.54],[222,322,.62],.34],
      [[222,301,.36],[252,265,.37],.39], [[267,298,.1],[282,257,.18],.36],
      [[287,326,.08],[339,312,.13],.34], [[160,411,.07],[185,363,.15],.28],
      [[146,415,.17],[138,370,.21],.36], [[257,437,.13],[283,408,.22],.31],
      [[280,456,.15],[327,421,.30],.43], [[307,485,.21],[353,459,.25],.32],
      [[282,526,.25],[305,547,.33],.39], [[211,592,.15],[242,551,.20],.31],
      [[196,620,.16],[240,604,.24],.48], [[202,606,.14],[218,654,.14],.46],
      [[60,514,.62],[61,404,.76],.48,1.04], [[75,526,.70],[88,437,.78],.39,1.16],
      [[79,532,.54],[39,475,.69],.38], [[104,547,.61],[145,492,.72],.46],
      [[68,564,.53],[38,501,.67],.54], [[109,559,.58],[156,534,.66],.36],
      [[92,511,.68],[103,463,.77],.48], [[103,573,.37],[76,543,.66],.57],
      [[56,546,.58],[25,511,.68],.41], [[83,576,.51],[55,567,.71],.41],
      [[27,465,.11],[4,417,.18],.47], [[19,458,.18],[57,437,.22],.48]
    ]);
    spray([99,567,.43],95,524,.55,39,34,.10,6,.39,.84,.41);
    spray([81,548,.57],75,512,.64,29,37,.11,8,.35,.88,.48);
    spray([39,413,.14],46,437,-.28,26,24,.24,9,.31,.75,.58);
    spray([85,271,.38],92,246,.45,31,22,.16,10,.47,.89,.30);
    // Windward fan and an old lateral sucker lean toward the lens.
    spray([128,271,.46],123,207,.62,34,37,.22,27,.56,.96,.23);
    spray([207,207,.31],194,176,.38,41,27,.16,24,.47,.91,.27);
    spray([13,325,.34],16,291,.43,55,33,.26,31,.49,.97,.32);
    spray([89,270,.34],58,243,.48,27,21,.21,16,.36,.96,.45);
    spray([253,494,.25],271,473,.39,42,33,.18,22,.34,.91,.39);
    spray([60,489,.61],66,468,.74,24,33,.17,13,.55,.91,.27);
    spray([89,575,.44],85,530,.72,30,24,.12,12,.45,.88,.31);
    shoots([
      [[43,340,.15],[31,306,.23],.46,.91], [[13,325,.34],[-8,259,.56],.54,.91],
      [[66,474,.72],[72,421,.79],.61], [[92,500,.71],[139,442,.84],.52],
      [[60,637,.56],[26,593,.62],.43,.75], [[306,311,.32],[345,289,.45],.45,.88],
      [[277,491,.35],[313,454,.41],.39,.88], [[302,497,.40],[348,501,.51],.31,.86],
      [[189,335,.24],[216,294,.41],.36,.82], [[207,207,.31],[245,143,.39],.59,.92]
    ]);
    // Soft far foliage shows through the larger near fork, broken by a
    // few shafts of sky. Eccentric shoots cross in front at a different rate.
    spray([180,462,-.09],172,424,-.48,43,53,.21,21,.22,.89,.64);
    spray([242,351,-.11],267,398,-.33,46,32,.28,27,.29,.91,.51);
    spray([282,476,.17],313,452,-.12,34,37,.21,17,.36,.85,.48);
    spray([128,271,.46],133,285,.17,26,31,.21,17,.32,.78,.54);
    spray([107,398,-.10],87,376,-.36,34,42,.25,19,.26,.80,.63);
    spray([82,336,.24],64,326,.31,23,30,.14,11,.38,.81,.51);
    // The left side comes into view on landscape displays.
    bough([[8,406,-.09,13],[-22,372,-.19,10],[-32,359,-.21,9],[-59,351,-.27,7],
      [-66,337,-.28,5],[-81,320,-.31,2]],8,3);
    bough([[-4,473,.04,15],[-35,453,-.02,12],[-54,446,-.13,9],[-59,421,-.17,7],
      [-69,409,-.21,5],[-90,406,-.17,1]],8,3);
    bough([[4,332,-.13,13],[-13,290,-.16,12],[-32,277,-.19,10],[-68,274,-.22,8],
      [-71,254,-.20,6],[-85,221,-.17,4],[-98,217,-.18,1]],8,3);
    bough([[14,256,-.11,11],[1,221,-.17,8],[-31,203,-.13,7],[-42,181,-.16,5],
      [-45,151,-.17,3],[-61,139,-.19,1]],8,3);
    spray([-40,183,-.15],-30,142,-.30,53,44,.36,32,.48,.95,.35);
    spray([-68,263,-.2],-69,227,-.35,48,64,.36,48,.41,1.01,.39);
    spray([-65,277,-.2],-67,287,-.26,38,48,.31,37,.32,1,.47);
    spray([-43,353,-.2],-48,327,-.37,54,47,.35,32,.38,.89,.48);
    spray([-69,409,-.21],-66,402,-.29,41,52,.34,34,.39,.99,.44);
    spray([-35,453,-.02],-33,454,-.19,42,44,.37,23,.36,.86,.51);
    spray([-4,474,.04],-21,489,.10,28,31,.28,13,.43,.90,.46);
    shoots([
      [[-45,151,-.17],[-60,94,-.02]], [[-68,217,-.18],[-95,164,-.03]],
      [[-80,259,-.2],[-124,241,.01]], [[-23,301,-.12],[-67,286,.04]],
      [[-49,350,-.12],[-89,320,.06]], [[-36,444,.10],[-86,406,.16]],
      [[-6,513,.16],[-39,455,.20]], [[10,533,.18],[-12,491,.30]]
    ]);
  }

  function briar() {
    // Several generations of blackthorn. A pair of slim, upright whips
    // rises through the old, spreading canes. One of the oldest has
    // collapsed westward, throwing a low tongue of new growth.
    const stems=[
      [[811,967,.02,19],[793,875,.00,15],[788,826,-.15,11],[779,784,-.11,7],
       [798,756,-.13,4],[806,713,-.11,3],[796,694,-.07,1]],
      [[833,965,.05,20],[823,856,.05,14],[820,800,.06,10],[843,751,.07,8],
       [863,727,.14,6],[867,684,.15,4],[859,629,.16,2],[873,579,.18,.8]],
      [[802,964,.01,18],[806,866,-.07,13],[855,832,-.19,10],[881,797,-.17,9],
       [895,754,-.27,7],[927,714,-.21,4],[937,672,-.16,1]],
      [[811,961,.07,16],[825,872,.16,12],[899,837,.08,9],[948,809,-.04,6],
       [956,767,.01,4],[988,726,.04,1]],
      [[750,963,.02,17],[736,872,.04,14],[706,831,.06,9],[679,767,.14,6],
       [694,732,.16,5],[723,686,.11,3],[714,650,.17,1]],
      [[769,963,.09,18],[763,878,.14,15],[722,842,.24,10],[667,848,.29,7],
       [649,837,.30,5],[620,808,.39,4],[585,809,.43,1]],
      [[806,961,.09,19],[806,891,.24,16],[819,863,.29,12],[811,780,.41,7],
       [807,754,.46,5],[817,706,.55,1]],
      [[844,933,-.05,15],[881,864,.01,10],[894,831,.19,6],[886,795,.29,4],[870,753,.38,1]],
      [[753,904,.21,8],[751,861,.34,6],[730,815,.53,4],[723,779,.57,3],[709,756,.63,1]],
      [[833,796,.07,8],[816,776,.16,6],[815,729,.21,4],[837,682,.19,3],[839,636,.24,1]]
    ];
    stems.forEach(r=>bough(r,6,2,{rough:.74,young:.42}));
    // Deep cool foliage in staggered fans, with no common clipping dome.
    spray([710,715,-.09],703,699,-.24,54,48,.43,38,.29,.99,.53);
    spray([767,729,-.11],764,791,-.16,35,29,.27,17,.29,.94,.55);
    spray([793,676,-.01],815,712,-.23,25,31,.28,16,.41,.92,.34);
    spray([861,668,.12],856,659,.00,52,43,.48,48,.29,1.01,.41);
    spray([922,728,-.21],922,710,-.29,44,38,.38,25,.29,.94,.51);
    spray([957,756,-.03],978,781,.02,32,32,.31,19,.32,.91,.49);
    spray([929,814,-.03],930,824,-.08,61,39,.44,31,.21,.98,.60);
    spray([867,766,-.04],871,775,.02,83,78,.48,52,.17,1.08,.66);
    spray([788,771,.08],816,801,.07,42,46,.44,35,.27,1,.54);
    spray([714,779,.09],694,785,-.03,58,72,.34,44,.40,1,.45);
    spray([653,822,.27],649,823,.24,44,39,.31,41,.44,.99,.46);
    // Whips in front of the lower, heavier boughs catch light along
    // different arcs. An occasional leader overshoots the surrounding fan.
    spray([863,727,.14],879,694,.32,33,47,.25,28,.28,.97,.52);
    spray([722,692,.12],716,678,.29,38,37,.23,38,.56,1.01,.28,.39);
    spray([795,852,.29],820,825,.46,53,56,.31,35,.32,.95,.45);
    spray([697,768,.18],680,748,.36,31,38,.23,26,.41,.92,.39);
    spray([807,754,.46],814,750,.66,49,42,.18,35,.27,.93,.54);
    spray([730,815,.53],721,784,.69,29,49,.16,23,.59,.97,.19,.54);
    spray([807,728,.04],824,756,-.19,48,61,.44,27,.26,1.08,.58);
    spray([673,838,.17],703,848,.16,54,40,.33,32,.36,.95,.61);
    spray([881,818,.16],890,822,.40,42,53,.28,33,.29,.96,.55);
    spray([867,684,.15],882,642,.21,34,33,.27,24,.43,.83,.35);
    spray([679,767,.14],667,750,.13,24,39,.23,26,.51,.90,.38);
    spray([694,732,.16],684,708,.29,40,29,.24,21,.36,.86,.38);
    spray([839,636,.24],825,646,.18,42,32,.27,27,.49,.91,.28);
    spray([937,672,-.16],932,662,-.09,32,22,.19,13,.29,.82,.45);
    spray([948,809,-.04],967,733,.08,34,31,.21,19,.31,.83,.53);
    spray([956,767,.01],978,797,.12,39,35,.27,21,.28,.86,.58);
    spray([870,753,.38],876,758,.42,36,42,.21,27,.26,.91,.59);
    spray([696,827,.13],681,835,.53,43,36,.21,27,.42,1,.41);
    spray([723,801,.53],739,830,.71,34,37,.21,31,.57,.95,.24);
    spray([815,729,.21],779,752,.34,15,29,.23,13,.36,.89,.53);
    spray([867,684,.15],853,631,.14,35,28,.22,21,.46,.87,.35);
    spray([620,808,.39],604,811,.53,36,28,.25,19,.31,.88,.44);
    spray([723,686,.11],738,674,.33,31,25,.23,19,.26,.84,.46);
    spray([881,818,.16],855,781,.52,36,29,.24,19,.14,.89,.63);
    spray([895,754,-.27],901,663,-.17,37,29,.24,18,.23,.89,.59);
    spray([795,852,.29],786,822,.58,33,17,.27,18,.28,.85,.51);
    spray([649,837,.30],632,826,.56,28,21,.16,14,.37,.89,.38);
    // Bare, arched leading stem in silhouette against the field.
    bough([[927,714,-.21,4],[940,694,-.10,3.1],[963,685,-.03,2.2],
      [980,674,.03,1.9],[986,652,.07,.9],[997,647,.1,.35]],6,3,{rough:.89,young:.42});
    spray([988,726,.04],998,725,.14,26,18,.12,7,.29,.74,.47);
    spray([963,685,-.03],978,674,.08,15,21,.11,4,.33,.74,.47);
    brushwood([
      [[948,809,-.04],[962,784,.08],[981,760,.17],[1003,754,.20],[1028,731,.24]],
      [[956,767,.01],[967,755,.22],[976,718,.28],[983,706,.31]],
      [[940,694,-.10],[944,675,.06],[958,665,.13],[969,642,.17]],
      [[694,732,.16],[680,723,.12],[674,690,.13],[659,661,.09]],
      [[722,842,.24],[695,823,.40],[672,825,.51],[648,797,.55],[634,759,.57]],
      [[859,629,.16],[853,610,.24],[856,586,.18],[848,562,.23]],
      [[927,714,-.21],[940,687,-.08],[974,688,-.07],[994,677,-.06]],
      [[807,754,.46],[785,748,.53],[771,739,.61],[769,716,.72]],
      [[870,753,.38],[877,729,.45],[899,709,.39],[912,691,.38]],
      [[585,809,.43],[574,805,.46],[569,788,.53],[555,778,.56]]
    ]);
    shoots([
      [[859,629,.16],[844,538,.19],.45,.85], [[837,649,.19],[801,600,.24],.51,.83],
      [[839,636,.24],[824,568,.23],.51,.76], [[867,620,.18],[879,551,.22],.38,.83],
      [[893,694,.24],[914,621,.28],.37,.85], [[944,732,.02],[966,648,.07],.31,.89],
      [[988,726,.04],[1031,718,.15],.28,.77], [[970,747,.09],[1013,683,.24],.32,.83],
      [[719,706,.27],[693,608,.34],.53], [[736,708,.43],[739,624,.52],.33,.92],
      [[677,750,.36],[627,675,.46],.47], [[661,812,.29],[607,757,.38],.49],
      [[620,808,.39],[579,758,.49],.53,.89], [[620,808,.39],[563,822,.53],.49,.88],
      [[673,805,.32],[654,743,.50],.48], [[739,791,.46],[717,723,.64],.57],
      [[735,790,.66],[753,706,.81],.33], [[721,784,.61],[677,720,.80],.58],
      [[814,755,.67],[796,685,.79],.56], [[825,754,.67],[858,699,.84],.32],
      [[865,766,.56],[899,672,.73],.27], [[867,824,.57],[911,752,.79],.42],
      [[839,847,.63],[854,764,.87],.41], [[891,790,.47],[932,710,.72],.36],
      [[930,747,.38],[974,705,.61],.26,.88], [[953,779,.42],[1018,746,.57],.29,.93],
      [[949,717,.04],[967,648,.17],.34,.74], [[931,700,.17],[948,634,.21],.32,.72],
      [[701,706,.13],[674,645,.24],.45,.79], [[685,735,.16],[648,687,.26],.37,.81],
      [[815,774,.27],[837,731,.68],.21,.92], [[829,803,.35],[826,756,.72],.29,.82]
    ]);
  }

  function regrowth(){
    // The outer bough reaches into the sky. Its far sprays sit a full
    // metre behind the tips near the broken fork. Leave the crotch open.
    bough([[151,351,.04,16],[189,326,.14,11],[232,320,.25,9],
      [279,293,.18,6],[294,260,.24,4],[323,245,.26,2],[352,216,.39,.53]],9,3);
    bough([[241,313,.21,5],[285,287,.24,4],[327,278,.30,2.3],
      [364,247,.14,1.7],[383,244,.21,.57]],7,3);
    bough([[84,379,.37,9],[69,344,.54,6],[66,295,.79,4.6],[34,278,.93,3],
      [27,242,1.01,1]],7,3);
    const batches=[
      [[77,149,.13],54,103,.22,77,62,.42,53,.58,1.04,.34],
      [[109,132,.17],109,61,-.06,48,46,.38,36,.57,1.14,.29],
      [[154,156,.16],176,121,.39,66,64,.39,58,.48,1.07,.36],
      [[178,229,.3],179,189,.71,54,43,.33,42,.41,1.11,.42],
      [[60,232,.48],27,213,.88,72,48,.42,60,.5,1.09,.22],
      [[49,311,.51],54,313,.96,49,49,.29,42,.34,1.25,.48],
      [[66,295,.79],83,260,.97,41,47,.24,34,.61,1.11,.28],
      [[157,296,.13],166,274,-.26,41,48,.35,25,.23,1.12,.58],
      [[216,234,.18],234,198,-.25,72,40,.22,45,.49,1.17,.39],
      [[294,260,.24],301,218,.23,41,28,.28,34,.51,1.04,.31],
      [[352,216,.39],350,221,.42,31,31,.19,18,.58,1.1,.29],
      [[345,278,.3],359,278,.54,34,26,.21,21,.36,.90,.39],
      [[364,247,.14],388,246,.35,31,23,.19,14,.56,.96,.26],
      [[249,331,.28],217,309,.78,52,40,.35,33,.28,1.03,.49],
      [[275,459,.19],285,451,.05,45,39,.37,29,.29,.94,.42],
      [[290,505,.29],318,490,.53,58,47,.19,38,.48,1.1,.35],
      [[87,513,.6],52,489,.94,43,58,.21,31,.43,1.1,.41],
      [[61,400,.23],26,389,.58,63,57,.35,41,.4,1.14,.28],
      [[207,590,.26],225,601,.45,38,53,.19,19,.3,.89,.55]
    ];
    for(const c of batches)spray(...c);

    // Epicormic shoots on the face of the tree. Tips emerge well in
    // front of the old limbs. Keep stretches of the younger bark bare.
    bough([[111,612,.32,6.8],[103,603,.57,5.1],[79,571,.68,4.3],[67,543,.92,3.2],
      [51,533,1.06,2.5],[52,498,1.11,1.6],[72,451,1.08,.43]],7,3,{young:.69});
    bough([[66,543,.92,2.8],[83,538,1.05,2.3],[99,515,1.18,1.9],
      [143,501,1.3,1.2],[166,475,1.39,.51]],7,3,{young:.68});
    bough([[96,386,.31,7.3],[120,362,.65,5.3],[112,333,.82,4.1],
      [134,298,.95,2.9],[174,284,1.17,2],[202,241,1.18,.54]],8,3,{young:.45});
    bough([[134,298,.95,3.6],[128,270,1.03,3.1],[111,246,1.17,1.8],[115,221,1.27,.54]],7,3);
    spray([52,498,1.11],53,471,1.19,32,31,.22,13,.54,1.04,.18,.43);
    spray([99,515,1.18],109,502,1.26,27,23,.19,9,.43,.86,.35);
    spray([174,284,1.17],187,252,1.23,47,34,.19,19,.58,.99,.23,.46);
    spray([111,246,1.17],114,206,1.33,32,27,.21,18,.49,.94,.32);
    spray([345,278,.3],336,319,.66,22,33,.22,10,.37,.95,.31);
    spray([279,293,.18],284,264,.32,29,43,.24,28,.49,.97,.29);
    spray([364,247,.14],339,219,.61,21,36,.21,11,.39,.94,.31);
    spray([241,313,.21],226,343,.59,28,22,.22,9,.29,.94,.58);
    spray([338,473,.51],389,467,.41,41,26,.28,10,.31,.81,.41);
    spray([290,505,.29],344,522,.64,17,32,.27,9,.34,.84,.33);
    spray([207,590,.26],192,610,.48,21,34,.21,10,.43,.84,.59);
    shoots([[[52,498,1.11],[84,417,1.18],.61,1.14],
      [[83,538,1.05],[147,477,1.33],.39,.81],
      [[143,501,1.3],[177,431,1.42],.49,1.07],
      [[174,284,1.17],[234,243,1.29],.57,.92],
      [[174,284,1.17],[149,211,1.31],.51,1.04],
      [[111,246,1.17],[83,184,1.24],.67,1.03],
      [[250,207,-.15],[297,131,.13],.49,.88],
      [[350,221,.42],[432,195,.41],.42,.96],
      [[345,278,.3],[319,323,.74],.47,1.03],
      [[294,260,.24],[277,217,.61],.5,.8],
      [[290,505,.29],[371,556,.36],.35,.91],
      [[290,505,.29],[352,578,.41],.39,.87],
      [[275,459,.19],[329,377,.46],.31,.77],
      [[207,590,.26],[273,643,.37],.38,.83],
      [[61,400,.23],[21,464,.76],.41,.92]]);
    shoots([[[111,92,.18],[92,-8,.37],.72,1.01],
      [[179,147,.2],[218,76,.53],.62,.83],
      [[323,245,.26],[387,183,.27],.61,.98],
      [[357,284,.38],[417,285,.67],.34,.85],
      [[240,570,.37],[266,623,.51],.33,.81]]);
  }
  function bramble(){
    // Long canes lean through the opening. Unequal forks, lobes of
    // foliage and a few bare spurs break the tall central shaft.
    spray([779,784,-.11],783,762,.33,22,19,.24,14,.28,.85,.45);
    spray([798,756,-.13],782,713,.48,27,23,.26,14,.36,.92,.35);
    spray([815,729,.21],811,646,.24,33,29,.34,12,.59,1.04,.16,.33);
    spray([837,682,.19],842,675,.41,33,30,.24,24,.58,1.01,.17,.61);
    spray([881,797,-.17],941,732,-.04,45,46,.43,25,.26,1.12,.53);
    spray([894,831,.19],920,804,.71,41,47,.31,25,.29,1.12,.52);
    spray([894,831,.19],946,831,.98,26,36,.22,19,.37,.92,.41);
    shoots([[[806,713,-.11],[783,650,.01],.51,.83],
      [[811,780,.41],[789,751,.54],.46,.97],
      [[825,695,.22],[814,593,.13],.61,1.09],
      [[755,842,.34],[733,745,.72],.53,1.09]]);
    // Suckers spreading beyond the parent bush, with older matt leaves
    // on long drooping canes and a younger windward flush.
    spray([651,819,.18],588,801,.54,67,49,.35,38,.52,1.14,.33);
    spray([679,767,.14],634,714,.42,43,29,.32,26,.48,.988,.36);
    spray([705,731,.11],670,694,.61,42,25,.33,20,.43,1.07,.23);
    spray([807,754,.46],821,776,.9,58,39,.28,54,.17,1.08,.49);
    spray([896,764,.25],946,755,.71,65,78,.23,40,.28,.85,.28);
    spray([948,809,-.04],1018,814,.29,65,44,.26,27,.31,.97,.39);
    spray([922,710,-.03],961,670,.12,34,37,.33,25,.38,1.12,.27);
    spray([860,635,.3],844,626,.52,32,44,.31,11,.48,.96,.33);
    shoots([[[644,822,.27],[536,752,.86],.56,1.03],
      [[640,783,.44],[592,677,.71],.55,.92],
      [[721,679,.13],[688,592,.31],.46,.99],
      [[972,763,.22],[1023,676,.32],.36,.77]]);
  }
  if(bush){briar();bramble()}else{olive();regrowth()}
  ambient.integrate();
  wood.finish();
  twig.finish();
  function makeFrame(data,fine) {
    const geometry=new THREE.BufferGeometry();
    for(let i=0,j=2;i<data.pos.length;i+=3,j+=4) {
      data.grain[j]=ambient.sample(data.pos[i],data.pos[i+1],data.pos[i+2]);
    }
    geometry.setAttribute('position',new THREE.BufferAttribute(data.pos,3));
    geometry.setAttribute('uv',new THREE.BufferAttribute(data.uv,2));
    geometry.setAttribute('grain',new THREE.BufferAttribute(data.grain,4));
    geometry.setIndex(new THREE.BufferAttribute(data.index,1));
    if(data.normal)geometry.setAttribute('normal',new THREE.BufferAttribute(data.normal,3));
    else geometry.computeVertexNormals();
    if(!fine&&!bush)gradeCrevices(geometry);
    const mesh=new THREE.Mesh(geometry,timberMaterial(uniforms,fine));
    if(!fine)barkFacing(mesh,bush);
    mesh.name=group.name+(fine?' • twigs':' • trunk and branches');
    group.add(mesh);
  }
  makeFrame(wood,false);
  makeFrame(twig,true);
  // Shaded small leaves keep the same silhouette and shader. Larger,
  // exposed blades also get a folded central ridge in their geometry.
  let folded=0;
  const rank=new Uint16Array(total), bands=32;
  const hist=[new Uint32Array(bands*5),new Uint32Array(bands*5)];
  for(let k=0;k<total*16;k+=16){
    const x=foliage[k+4], y=foliage[k+5], z=foliage[k+6];
    const X=foliage[k]+x*.72,Y=foliage[k+1]+y*.72,Z=foliage[k+2]+z*.72;
    const sky=ambient.sample(X,Y,Z);
    const extent=sqrt(x*x+y*y+z*z);
    const ridge=sky>.33 && extent>.048 || sky>.56 || extent>.076;
    foliage[k+15]=sky;
    foliage[k+11]=ridge?1:0;
    const depth=ambient.sample(X,Y,Z,ambient.veil);
    const cover=depth<2.3?0:depth<3.5?1:depth<5.3?2:depth<8.2?3:4;
    const bin=cover*bands+max(0,min(bands-1,floor((1.24-Z)*12.5)));
    rank[k/16]=bin;
    ++hist[+ridge][bin];
    if(ridge)folded++;
  }
  const leafShader=leafMaterial(uniforms);
  function foliageMesh(ridge,count) {
    const leaves = new THREE.InstancedBufferGeometry();
    // Negative Z tags the moving middle row. The tip and that row
    // coincide at normal viewing distances, so the light pass and the
    // main pass share a single index buffer at all detail levels.
    leaves.setAttribute('position',attr(ridge ?
      [-1,0,0, 0,0,0, 1,0,0, -1,1,-1, 0,1,-1, 1,1,-1, -1,1,0, 0,1,0, 1,1,0] : [-1,0,0, 1,0,0, -1,1,0, 1,1,0],3));
    leaves.setIndex(ridge ? [0,1,3,3,1,4,1,2,4,4,2,5, 3,4,6,6,4,7,4,5,7,7,5,8] : [0,1,2,2,1,3]);
    leaves.boundingBox=new THREE.Box3().makeEmpty();
    const tmp=new V(), packed=new Float32Array(count*16);
    const open=new Int8Array(count*4);
    const offsets=hist[ridge], limits=[];
    let sum=0;
    for(let j=0;j<offsets.length;++j) {
      sum+=offsets[j];
      if((j+1)%bands===0)limits.push(sum);
      offsets[j]=sum-offsets[j];
    }
    for(let i=0;i<total*16;i+=16) {
      if(foliage[i+11]!==ridge)continue;
      const slot=offsets[rank[i/16]]++;
      const x=foliage[i]+.57*foliage[i+4],y=foliage[i+1]+.57*foliage[i+5],z=foliage[i+2]+.57*foliage[i+6];
      open[slot*4]=127*ambient.sample(x,y,z,ambient.east);
      open[slot*4+1]=127*ambient.sample(x,y,z,ambient.zenith);
      open[slot*4+2]=127*ambient.sample(x,y,z,ambient.frontSky);
      if(bush)open[slot*4+3]=127*ambient.sample(x,y,z,ambient.scatter);
      let cursor=16*slot;
      for(let k=0;k<16;k++)packed[cursor++]=foliage[i+k];
      leaves.boundingBox.expandByPoint(tmp.fromArray(foliage,i));
    }
    const buffer = new THREE.InstancedInterleavedBuffer(packed,16);
    ['iBase','iAlong','iWidth','iTone'].forEach((key,i)=>{
      leaves.setAttribute(key,new THREE.InterleavedBufferAttribute(buffer,4,i*4));
    });
    leaves.setAttribute('iOpening',new THREE.InstancedBufferAttribute(open,4,true));
    leaves.instanceCount=count;
    leaves.boundingBox.expandByScalar(.14);
    leaves.boundingSphere=leaves.boundingBox.getBoundingSphere(new THREE.Sphere());
    const canopy=new THREE.Mesh(leaves,leafShader);
    canopy.name=group.name+(ridge?' • outer foliage':' • undergrowth');
    canopy.userData.visibility=limits;
    canopy.onBeforeRender=setDetail(uniforms,leaves,ridge,limits,distance);
    if(ridge) {
      const runoff=leafDrips(packed,limits[0],bush,uniforms);
      canopy.add(runoff);
      drips.push(runoff);
    }
    group.add(canopy);
  }
  foliageMesh(1,folded);
  foliageMesh(0,total-folded);
  return group;
}

export function createGrove(shared={...canopyUniforms(),...cloudUniforms()},sky=null) {
  const group=new THREE.Group();
  group.name='Grove';
  const impacts=Array.from({length:3},()=>({x:0,y:0,z:0,power:0,age:1,side:1}));
  const breeze=branchWeather();
  let next=0;
  const common = {
    ...shared, ...breeze.uniforms,
    uBark:{value:makePeriderm()},
    uClock:{value:0},
    uWind:{value:.55},
    uHits:{value:0},
    uHitPoint:{value:impacts.map(()=>new THREE.Vector4())},
    uImpulse:{value:impacts.map(()=>new THREE.Vector4())},
    uShed:{value:impacts.map(()=>new THREE.Vector4())},
    uShedPower:{value:new THREE.Vector3()}
  };
  const drips=[];
  const tree=makePlant(false,common,drips), bush=makePlant(true,common,drips);
  group.add(tree,bush);
  // Evaluate only three damped responses per frame, in world space. The
  // shaders interpolate their compact support on compliant stems and blades.
  function reactions(dt) {
    let n=0;
    for(const hit of impacts) {
      if(hit.age>=.65)continue;
      const a=hit.age+=dt;
      if(a>=.65)continue;
      const gain=hit.power*exp(-5.2*a)*saturate((.65-a)*11);
      const ring=sin(34*a);
      const flick=sin(52*a);
      const thrust=(ring+.36*sin(17*a))*gain;
      common.uHitPoint.value[n].set(hit.x,hit.y,hit.z,1/(.45*.45));
      common.uImpulse.value[n].set(
        hit.side*.033*gain*(ring+.32*flick),
        -.053*gain*sin(28*a),
        -.199*thrust,
        gain*(.79*ring+.62*flick)
      );
      ++n;
    }
    common.uHits.value=n;
  }
  return {
    group,tree,bush,light:common,
    disturb(x,y,z,power=1) {
      if(!(power>0))return;
      const hit=impacts[next];
      if(common.uWater.value.x>.062) {
        common.uShed.value[next].set(x,y,z,common.uClock.value);
        common.uShedPower.value.setComponent(next,saturate(power));
      }
      next=(next+1)%impacts.length;
      hit.x=x; hit.y=y; hit.z=z;
      hit.power=saturate(power);
      hit.side=sin(16*x+5*y-7*z)>.0?1:-1;
      hit.age=.004;
      reactions(0);
    },
    update(t,dt,wind=.55,weather) {
      const drops=common.uShedPower.value;
      if(t<common.uClock.value||!weather?.wet)drops.setScalar(0);
      else if(drops.lengthSq()>0) {
        for(let i=0;i<impacts.length;++i)
          if(t-common.uShed.value[i].w>1.25)drops.setComponent(i,0);
      }
      common.uClock.value=t;
      common.uWind.value=wind;
      breeze.advance(t,dt,wind,weather);
      for(const runoff of drips)runoff.visible=common.uWater.value.x>.013;
      if(common.uHits.value)reactions(max(0,dt||0));
    }
  };
}
