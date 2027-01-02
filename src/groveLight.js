import {gustBand} from './gust-band.js';
import {cinema} from './edition.js';
import * as THREE from 'three';
import {cloudFieldGLSL} from './cloudLight.js';

// Bark and the canopy sky-occlusion field are built once, at plant scale.
// Direct light uses the moving sun projection shared with the field.
const { max, min, floor, sqrt, abs, exp } = Math;
const limit = x => max(0, min(x, 1));
function hash(x, y, seed = 19) {
  let k = Math.imul(x ^ seed, 961748941) + Math.imul(y, 982451653) | 0;
  k = Math.imul(k ^ (k >>> 16), 0x7feb352d);
  k = Math.imul(k ^ (k >>> 15), 0x846ca68b);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
}
// A bark texel samples these same periodic cells dozens of times. Compute
// the random lattice once instead of hashing every interpolation corner.
const lattice = new Float64Array(256*256);
const cellX = new Float64Array(32*32);
const cellY = new Float64Array(32*32);
for (let i = 0; i < lattice.length; ++i) lattice[i] = hash(i & 255,i >> 8);
for (let i = 0; i < cellX.length; ++i) {
  const h = hash(i & 31,i >> 5,821);
  cellX[i] = .12+.76*h;
  cellY[i] = .12+.76*((h*128)%1);
}
export function noise(x, y, periodX = 256, periodY = 256) {
  const i = floor(x), j = floor(y);
  const a = i & (periodX - 1), b = (j & (periodY - 1)) << 8;
  const c = (i + 1) & (periodX - 1), d = ((j + 1) & (periodY - 1)) << 8;
  const u = x - i, v = y - j;
  const f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  return ((1 - f) * lattice[a+b] + f * lattice[c+b]) * (1 - g)
       + ((1 - f) * lattice[a+d] + f * lattice[c+d]) * g - .5;
}

// Distance to the seam of a warped Voronoi cell. The tall, overlapping
// plates break the continuous longitudinal striae of old, torn bark.
function plate(x, y, u, v) {
  const ix = floor(x), iy = floor(y);
  let nearest = 20, second = 20;
  for (let j = iy - 1; j <= iy + 1; ++j) {
    const row = (j & (v-1)) << 5;
    for (let i = ix - 1; i <= ix + 1; ++i) {
      const k = row + (i & (u-1));
      const dx = x - i - cellX[k];
      const dy = y - j - cellY[k];
      const dist = dx * dx + dy * dy;
      if (dist < nearest) {
        second = nearest;
        nearest = dist;
      } else if (dist < second) second = dist;
    }
  }
  return min(.5, sqrt(second) - sqrt(nearest));
}

// Generate a full row where only the first noise coordinate varies.
function fillRow(dst,width,height,j,offset=0) {
  const dy=height/dst.length,y=dy*j;
  const a=floor(y),v=y-a,g=v*v*(3-2*v);
  const l=(a&(height-1))<<8,r=((a+1)&(height-1))<<8;
  const dx=width/dst.length;
  let k=0;
  while(k<dst.length){
    const x=offset+dx*k;
    const ix=floor(x),i=ix&(width-1),s=(ix+1)&(width-1);
    const end=min(dst.length,Math.ceil((ix+1-offset)/dx));
    const u=(1-g)*lattice[l+i]+g*lattice[r+i];
    const w=(1-g)*lattice[l+s]+g*lattice[r+s];
    for(;k<end;++k){
      const t=offset+k*dx-ix, f=t*t*(3-2*t);
      dst[k]=(1-f)*u+f*w-.5;
    }
  }
}

export function makePeriderm() {
  const n = 512;
  const heights = new Float32Array(n * n);
  const data = new Uint8Array(n * n * 4);
  const knotsRow=new Float64Array(n),wiggleRow=new Float64Array(n),chipsRow=new Float64Array(n);
  const fineRow=new Float64Array(n),curlRow=new Float64Array(n);
  for (let j = 0; j < n; ++j) {
    fillRow(knotsRow,4,4,j);
    fillRow(wiggleRow,16,16,j);
    fillRow(chipsRow,64,64,j);
    fillRow(fineRow,256,256,j);
    fillRow(curlRow,4,8,j,2.7);
    for (let i = 0; i < n; ++i) {
      const idx = j * n + i;
      const x = i / n, y = j / n;
      const knots = knotsRow[i],wiggle = wiggleRow[i],chips = chipsRow[i];
      const u = x + .076 * knots + .021 * wiggle + .008 * chips + .003 * fineRow[i];
      const v = y + .064 * curlRow[i] + .02 * chips;
      const trunk = noise(u * 16, v * 4, 16, 4);
      const fibre = noise(u * 128, v * 32, 128, 32);
      const grain = noise(u * 256, v * 128, 256, 128);
      const dust = hash(i, j, 541) - .5;
      const a = plate(u * 16, v * 4, 16, 4);
      const b = plate(u * 32, v * 16, 32, 16);
      const seam = (1 - limit(a * 8.0)) * (.71 + .48 * trunk);
      const rip = (1 - limit(b * 5.4)) * (.53 + .56 * wiggle);
      const cortex = noise(u * 8, v * 16, 8, 16);
      const longitudinal = u * 16 + .42 * trunk + .13 * grain;
      const fracture = abs(longitudinal - Math.round(longitudinal));
      const split = limit(1.11 - fracture * 13) * limit(.74 + 2.3 * cortex);
      const fray = limit(.96 - abs(fibre+.13*grain) * 14) * limit(.36 + 2.1 * wiggle);
      const bands = .49 * trunk + .37 * fibre + .20 * chips + .22 * grain + .21 * dust;
      heights[idx] = bands + .71 * sqrt(a) + .39 * sqrt(b) - seam * .28 - rip * .16 - split*.63 - fray*.22;
      data[4 * idx + 2] = limit(.56+.70*bands-.48*seam-.36*rip+.23*dust-.63*split-.28*fray)*255;
      data[4 * idx + 3] = limit(.36 + .6 * knots + .56 * cortex + .27 * dust) * 255;
    }
  }
  for (let j = 0; j < n; ++j) {
    for (let i = 0; i < n; ++i) {
      const idx = j * n + i;
      const dx = heights[(i + n - 1) % n + n * j] - heights[(i + 1) % n + n * j];
      const dy = heights[i + n * ((j + n - 1) % n)] - heights[i + n * ((j + 1) % n)];
      data[4 * idx] = limit(.5 + .96 * dx) * 255;
      data[4 * idx + 1] = limit(.5 + .86 * dy) * 255;
    }
  }
  const texture = new THREE.DataTexture(data, n, n);
  texture.name = 'Grove • fissures, grain and cambium';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Coarse optical density cache. Integrate sky and side light separately so
// the inner branches stay subdued even in holes in the solar projection.
export function skylight(bush) {
  const n = 40, m = bush ? 26 : 52, stride = n*n;
  const density = new Float32Array(m * stride);
  const barrier = new Uint8Array(m * stride);
  const light = new Float32Array(m * stride);
  const east = new Float32Array(m * stride), zenith = new Float32Array(m * stride);
  const frontSky = new Float32Array(m * stride);
  const scatter = bush ? new Float32Array(m*stride) : null;
  const veil = new Float32Array(m * stride).fill(80);
  const step = .13;
  function deposit(x, y, z, mass, solid = false) {
    const a = floor(x / step) + n/2, b = floor(y / step) + 2, c = floor(z / step) + n/2;
    if(a<0||a>=n||b<0||b>=m||c<0||c>=n)return;
    const i = a + n*c + stride*b;
    if (solid) barrier[i] = 1;
    else density[i] += mass / (step * step);
  }
  function integrate() {
    for (let i = 0; i < density.length; ++i) {
      if (barrier[i]) density[i] = 2;
    }
    // Integrate the thickness of foreground foliage as seen from three
    // possible camera directions. A branch visible from any view is kept.
    // Two rolling slices suffice for this front-to-back sweep.
    const front=new Float32Array(n*m), back=new Float32Array(n*m);
    const distance=bush?10.9:11.9;
    for(const slope of bush?[-.14,-.29,-.46]:[.17,.39,.62]) {
      let src=front,dst=back;
      src.fill(0);
      for(let z=n-2;z>=1;--z) {
        const k=1/(distance-(z-n*.5+.5)*step);
        for(let h=1;h<m-1;++h) {
          const dy=(1.12-(h-1.5)*step)*k, sy=h+dy;
          const y=floor(sy), v=sy-y;
          for(let x=1;x<n-1;++x) {
            const sx=x+(slope*distance-(x-n*.5+.5)*step)*k;
            const i=floor(sx), u=sx-i, j=i+y*n;
            const near=(1-u)*src[j]+u*src[j+1],far=(1-u)*src[j+n]+u*src[j+n+1];
            const d=near+(far-near)*v;
            const slot=x+z*n+h*stride;
            dst[x+h*n]=d+density[slot];
            veil[slot]=min(veil[slot],d);
          }
        }
        const swap=src;src=dst;dst=swap;
      }
    }
    for (let h = 1; h <= m - 2; ++h) {
      for (let z = 2; z < n - 2; ++z) {
        for (let x = 2; x < n - 2; ++x) {
          const idx = x + n*z + stride*h;
          let l = 0, r = 0, f = 0, b = 0, t = 0, d = 0;
          for (let j = 1; j <= 9; ++j) {
            const weight = 1 - j * .064;
            if (x>=j) l += density[idx - j] * weight;
            if (x+j<n) r += density[idx + j] * weight;
            if (z+j<n) f += density[idx + j*n] * weight;
            if (z>=j) b += density[idx - j*n] * weight;
            if (h+j<m) t += density[idx+j*stride] * weight;
            if (h>=j) d += density[idx-j*stride] * weight;
          }
          l=exp(-l);r=exp(-r);f=exp(-f);b=exp(-b);t=exp(-.88*t);d=exp(-d);
          light[idx]=(.33*t+.15*l+.15*r+.25*f+.12*b)*exp(-.20*density[idx]);
          // First angular moment of the sky openings. A whole spray
          // receives a coherent bounce as the true solar direction changes.
          east[idx]=r-l; zenith[idx]=t-d; frontSky[idx]=f-b;
        }
      }
    }
    // A short multiple-scattering path through the small overlapping
    // leaves of the hedge. Smooth the irradiance, never the silhouette.
    if(bush)for(let h=2;h<m-2;++h)for(let z=3;z<n-3;++z)for(let x=3;x<n-3;++x) {
      const k=x+n*z+stride*h;
      let total=0;
      for(let j=-1;j<=1;++j)for(let a=-1;a<=1;++a) {
        const i=k+j*stride+a*n;
        total+=(light[i-1]+2*light[i]+light[i+1])*(j===0?2:1)*(a===0?2:1);
      }
      scatter[k]=total/64;
    }
  }
  function sample(x, y, z, p=light) {
    const a = x / step + n/2 - .5, b = max(1, y / step + 1.5), c = z / step + n/2 - .5;
    const i = floor(a), h = floor(b), j = floor(c);
    if (i < 2 || i >= n-3 || j < 2 || j >= n-3 || h >= m-2) return p===light ? .72 : 0;
    const u = a-i, v = b-h, w = c-j;
    const k = i + j*n + h*stride;
    const k2 = k + stride;
    return (1-v)*((1-w)*((1-u)*p[k]+u*p[k+1])+w*((1-u)*p[k+n]+u*p[k+n+1]))
        + v*((1-w)*((1-u)*p[k2]+u*p[k2+1])+w*((1-u)*p[k2+n]+u*p[k2+n+1]));
  }
  return {deposit, integrate, sample, veil,east,zenith,frontSky,scatter};
}

// Compact near-field occlusion for the bark. The sky grid is deliberately
// coarse, so it cannot distinguish a raised root from its contact seam.
// Probe the surface normal at a few centimetres above each wood vertex.
export function gradeCrevices(geometry) {
  const pos=geometry.attributes.position.array;
  const grain=geometry.attributes.grain.array;
  const normal=geometry.attributes.normal.array;
  const row=80, slab=row*64;
  const voxels=new Uint8Array(slab*103);
  const X=40, Z=31, scale=22;
  function index(x,y,z) {
    return floor(x*scale+X)+floor(z*scale+Z)*row+floor(y*scale+3)*slab;
  }
  for(let k=0;k<pos.length;k+=3) {
    const y=pos[k+1];
    if(y<0||y>4.43)continue;
    voxels[index(pos[k],y,pos[k+2])]=1;
  }
  for(let k=0,i=0;k<pos.length;k+=3,i+=4) {
    const x=pos[k],y=pos[k+1],z=pos[k+2];
    if(y<.01||y>4.11)continue;
    const a=normal[k], b=normal[k+1], c=normal[k+2];
    let occlusion=0;
    for(let j=1;j<=4;++j) {
      const stride=.048*j+.007;
      const s=index(x+a*stride,y+b*stride,z+c*stride);
      // A downward-facing root can sample below the bottom layer.
      if(s<slab || s>=voxels.length-slab)continue;
      const hit=voxels[s];
      const surrounding=j===1?0:voxels[s-1]+voxels[s+1]+voxels[s-row]+voxels[s+row]
                        +voxels[s-slab]+voxels[s+slab];
      occlusion+=min(1,.85*hit+.18*surrounding)*(1.08-.15*j);
    }
    const cavity=limit(.66*occlusion);
    grain[i]*=1-.41*cavity;
    grain[i+2]*=1-.48*cavity;
  }
}

const wind = /* glsl */ `
  ${gustBand}
  uniform float uClock, uBush;
  uniform vec4 uBend, uFlow, uWater;
  uniform sampler2D uAir;
  uniform mat4 treeMatrix, hedgeMatrix;
  uniform int uHits;
  uniform vec4 uHitPoint[3], uImpulse[3];
  varying vec3 vRest, vEye, vSolar, vWorld;
  struct BranchState {vec4 sway;vec4 flow;vec4 water;float time;};
  BranchState present(){return BranchState(uBend,uFlow,uWater,uClock);}
  vec3 bend(BranchState state, vec3 p, float compliance, out float shake, out vec3 air) {
    // A moving air parcel meets twigs at different heights and depths. The
    // same field is evaluated at all stem joints and leaf attachment points.
    vec2 uv=p.xy*vec2(.193,.154)+p.z*vec2(.058,-.087)+state.flow.xy;
    uv+=uBush*vec2(.712,.138);
    air=texture2D(uAir,uv).rgb*2.-1.;
    // Pin the soil line and a short collar above it. Bending starts
    // beyond the root flare even when a gust hits its peak.
    float h=max(0.,p.y-.264)*mix(.187,.482,uBush);
    float h2=h*h;
    float support=mix(.016+.068*h,.063+.031*h,uBush);
    float lean=h2*support*(state.sway.x+.32*state.sway.y*air.x);
    float stroke=.46+.88*air.x+.47*air.y+.17*air.z*compliance;
    // Eddies arriving from behind first part the outer spray, then
    // carry it over the lower, heavier bough. Depth matters on the lee.
    float surge=state.sway.y*(.45*air.x-.49*air.y+.18*state.sway.w);
    float tip=state.sway.y*compliance*(.085+.029*compliance)*stroke;
    vec3 stand=(modelMatrix*vec4(p,1.)).xyz;
    float front=gustBand(stand.xz,state.time-.39+.27*compliance+.061*p.y);
    // A cane rolls over in the gust, springs past neutral on release,
    // then damps out. Drive the flexible shaft as well as its leaves.
    // Anchor the trunk. Exposed bough and thorn leaders carry more sail.
    float extension=smoothstep(.56,1.66,length(p.xz));
    float sail=mix(.38,1.,max(extension,uBush))*smoothstep(.25,.79,h);
    sail*=.81+.19*air.y;
    float flex=sail*(.546+.269*compliance+.146*h);
    float gust=front*(1.-.45*state.water.z);
    float carry=state.sway.x*(.19+.29*air.x)+state.flow.z+.53*state.flow.w;
    float bow=flex*(.182*gust+(.091+.044*uBush)*carry);
    float shift=lean+tip+bow+state.water.z*compliance*(.018+.019*air.y);
    shift+=front*(.186*compliance+.093*h2)*(.64+.38*state.sway.y);
    shift-=state.water.z*.60*max(0.,shift-.248);
    float sag=clamp(p.x+.12,-.75,1.1)*.21+.06;
    float roll=state.sway.w*.30+.54*air.y-.26*air.z;
    vec3 drift=vec3(shift,-shift*sag+.017*compliance*air.z*state.sway.z,
                    lean*roll+.071*state.sway.y*compliance*roll+.092*surge*(.28*h2+compliance));
    drift.y-=bow*(.19+.51*max(.0,p.x))+.069*gust*flex;
    drift.z+=bow*(.23+.46*state.sway.w)+flex*.049*state.flow.w;
    air.z+=flex*(.72*front+.49*carry);
    drift.y-=state.water.x*(.019+.022*state.water.y)*(.23*h2+.88*compliance*compliance);
    shake=0.;
    if(uHits>0 && compliance>0. && state.time==uClock) {
      vec3 world=(modelMatrix*vec4(p,1.)).xyz;
      vec3 recoil=vec3(0.);
      for(int i=0;i<3;++i) {
        if(i>=uHits)break;
        vec3 delta=world-uHitPoint[i].xyz;
        float w=max(0.,1.-dot(delta,delta)*uHitPoint[i].w);
        w=w*w*(3.-2.*w)*min(1.,1.58*compliance);
        vec4 pulse=uImpulse[i];
        recoil+=w*(pulse.xyz+vec3(delta.xy,.0)*(.52*pulse.w));
        shake+=w*pulse.w;
      }
      drift+=recoil*inversesqrt(1.+5.5*dot(recoil,recoil));
      shake=clamp(shake,-1.35,1.35);
    }
    return drift;
  }
  void projectPlant(vec3 rest, vec3 moving) {
    vRest = rest;
    vec4 world=modelMatrix*vec4(moving,1.);
    vWorld=world.xyz;
    // The two solar tiles track the plants independently when the camera
    // changes aspect. Blocker programs only consume gl_Position.
    vSolar=(uBush>.5 ? hedgeMatrix*world : treeMatrix*world).xyz;
    vec4 v = modelViewMatrix * vec4(moving, 1.);
    vEye = cameraPosition-world.xyz;
    gl_Position = projectionMatrix * v;
  }
`;
const sunLight = cloudFieldGLSL + /* glsl */ `

  uniform vec3 uRay,uReflection;
  uniform vec4 uWater,uBeam,uSkylight;
  uniform float uClock,uBush,groveGain;
  uniform sampler2D uAir,treeFilm;
  varying vec3 vRest, vEye, vSolar, vWorld;
  float sat(float x){return clamp(x,0.,1.);}
  float cloudWindow(vec3 r){
    // Resolve a wide lobe looking out of the canopy into incident light.
    vec3 skyPatch=vWorld+vec3(23.*r.x,0.,18.*r.z);
    return .39+.58*textureLod(uCloudPrint,cloudFoot(skyPatch),4.).r;
  }
  // A leaf is a translucent blocker. Filter its coverage separately from
  // depth to preserve openings where the wind separates two sprays.
  float occluder(vec2 uv,float depth,float lod,float bias,float width) {
    vec2 film=textureLod(treeFilm,uv,lod).rg;
    float separation=(depth-film.r/max(.0001,film.g))*12.95;
    return film.g*smoothstep(bias,bias+width,separation);
  }
  float sunlight(float sky) {
    float open=.32+.68*cloudDirect(vWorld);
    float diffuse=.19+.68*sky;
    if(groveGain<.01)return open*diffuse;
    vec2 uv=vec2(.25+.5*uBush,.5)+vec2(.25,.5)*vSolar.xy;
    float d=.5+.5*vSolar.z;
    float edge=1.-smoothstep(.94,.99,max(abs(vSolar.x),abs(vSolar.y)));
    float contact=occluder(uv,d,.44,.014,.056);
    float volume=occluder(uv,d,2.35,.047,.164);
    #ifdef BARK
      float cover=mix(contact,volume,.32);
      float light=1.-min(.95,cover*1.14);
    #else
      float cover=mix(contact,volume,.26);
      float light=(1.-min(.961,cover*1.05))*(.38+.62*smoothstep(.018,.57,sky));
    #endif
    // The light-space pass may sleep in deep overcast. Cross-fade
    // before that cut so a changing sky cannot switch a shadow on or off.
    return open*mix(diffuse,mix(1.,light,edge),groveGain);
  }
`;
const finish = /* glsl */ `
    gl_FragColor = vec4(max(vec3(0.),rgb),1.);
    #include <colorspace_fragment>
  }
`;

export function timberMaterial(uniforms, twig = false) {
  return new THREE.ShaderMaterial({
    name:twig ? 'Grove • shoots' : 'Grove • weathered wood',
    uniforms,
    side:twig?THREE.DoubleSide:THREE.FrontSide,
    defines: twig ? {TWIG:1} : {BARK:1},
    vertexShader: wind + /* glsl */ `
      attribute vec4 grain;
      #ifdef BARK
        uniform vec3 uRay;
        varying vec3 vReturn;
      #endif
      varying vec4 vGrain;
      varying vec3 vNormal;
      varying vec2 vUV;
      void main(){
        vUV=uv;
        vGrain=grain;
        #ifdef TWIG
          vNormal=mat3(modelMatrix)*normal;
        #else
          vNormal=(normalMatrix*normal)*mat3(viewMatrix);
        #endif
        float shake;
        vec3 air;
        #ifdef TWIG
          vec3 drift=bend(present(),position,grain.w,shake,air);
        #else
          vec3 drift=bend(present(),position,0.,shake,air);
        #endif
        projectPlant(position,position+drift);
        #ifdef BARK
          // Nearby sunlit ground and bark return a warm diffuse lobe.
          // Probe just outside the bole, using the same moving blockers.
          vec2 toward=uRay.xz*(.47*inversesqrt(max(.0001,dot(uRay.xz,uRay.xz))));
          vec3 probe=vWorld+vec3(toward.x,-.17,toward.y);
          vReturn=(treeMatrix*vec4(probe,1.)).xyz;
        #endif
      }
    `,
    fragmentShader: sunLight + /* glsl */ `
      varying vec4 vGrain;
      varying vec3 vNormal;
      varying vec2 vUV;
      uniform sampler2D uBark;
      #ifdef BARK
        varying vec3 vReturn;
      #endif
      void main(){
        vec3 V=normalize(vEye);
        vec3 N=normalize(vNormal);
        float sky=vGrain.z;
        float ao=vGrain.x*(.49+.59*smoothstep(.39,.91,vGrain.x));
        float young=vGrain.y;
        float direct=sunlight(sky);
        #ifdef TWIG
          vec3 base=mix(vec3(.105,.047,.023),vec3(.46,.29,.141),young);
          vec2 grainUV=vec2(vRest.x+.26*vRest.z,vRest.y-.78*vRest.z)*1.72;
          base*=.56+.81*texture2D(uBark,grainUV).b;
          float wrap=sqrt(max(0.,1.-vUV.x*vUV.x));
          vec3 front=normalize(V-N*dot(V,N));
          vec3 tube=front*wrap+N*vUV.x;
          float light=.06+.94*max(0.,dot(tube,uRay));
          vec3 rgb=base * (direct*vec3(2.47,2.06,1.62)*light*uBeam.rgb
                   + vec3(.25,.28,.27)*(.14+.88*sky)*(.33+.67*wrap)*uSkylight.rgb);
          rgb*=1.-.192*uWater.x;
          float openSky=smoothstep(.27,.98,uSkylight.w)*sky;
          rgb+=base*openSky*(.24+.81*max(tube.y,0.))*uSkylight.rgb;
          rgb+=uReflection*uWater.x*(.005+.051*sky)*max(.0,tube.y);
        #else
          if(dot(N,V)<0.) N=-N;
          vec4 large=texture2D(uBark,vUV*vec2(.80,.56),-.41);
          vec4 fine=texture2D(uBark,vUV*vec2(1.96,1.73) + .017*large.rg,-.54);
          vec4 ridge=texture2D(uBark,vUV*vec2(.389,.27)+vec2(.319,.175));
          vec3 dx=dFdx(vWorld);
          vec3 dy=dFdy(vWorld);
          vec2 stx=dFdx(vUV), sty=dFdy(vUV);
          vec3 U=normalize(dx*sty.y-dy*stx.y);
          vec3 B=normalize(dy*stx.x-dx*sty.x);
          float hand=sign(stx.x*sty.y-stx.y*sty.x);
          vec2 ripples=(large.rg-.5)*1.13 + (fine.rg-.5)*.56+(ridge.rg-.5)*.74;
          vec3 n=normalize(N+hand*(U*ripples.x+B*ripples.y));
          float edge=sat(dot(N,uRay)*1.48+.81);
          float relief=max(0.,large.b*.68+fine.b*.47+ridge.b*.31-.151);
          float fracture=1.-smoothstep(.187,.42,.38*ridge.b+.56*large.b+.06*fine.b);
          float tooth=smoothstep(.51,.74,.35*ridge.b+.43*large.b+.22*fine.b);
          ao*=1.-.55*fracture;
          relief*=.94+.15*tooth;
          float amber=sat(large.a*.54+fine.a*.22+ridge.a*.26+young*.52);
          vec3 base=mix(vec3(.109,.057,.031),vec3(.297,.135,.063),amber);
          base=mix(base,vec3(.412,.273,.168),smoothstep(.48,1.0,relief)*.65+young*.21);
          float lichen=smoothstep(.646,.849,.67*ridge.a+.51*large.a+.22*fine.a-.32*young);
          base=mix(base,vec3(.247,.224,.145),lichen*.67);
          base *= (.049+relief*(.616+1.95*relief))*(1.-.57*uBush);
          float under=smoothstep(.213,.58,vWorld.y);
          float skyFactor=(.25+.75*sky)*(.69+.68*max(n.y,0.));
          // Cool open sky between forks, a narrower amber return from
          // the meadow below. Both attenuate inside the root junctions.
          float skyWrap=sat(.34+.46*N.y+.19*N.z);
          float grassWrap=sat(.49-.34*N.y+.19*N.z);
          vec3 indirect=vec3(.358,.493,.675)*(skyFactor+.243*skyWrap) +
                        vec3(.346,.214,.131)*grassWrap*(.61+.64*sky);
          indirect*=mix(.211,1.,under)*(.86+.48*max(n.y,0.));
          // Diffuse sky inside the high split. Very small crevices
          // remain dark even when the whole buttress faces the opening.
          float plate=smoothstep(.21,.71,relief+.34*large.b-.12);
          float lip=max(0.,dot(n,vec3(-.49,.58,.62)));
          indirect+=vec3(.53,.484,.38)*lip*plate*under*(.21+.81*sky)*ao;
          float film=0.,runnel=0.;
          if(uWater.x>.0001) {
            // Rain follows the grain and is retained by the deeper grooves.
            // The sealing layer smooths the short-scale bark normal.
            vec2 path=vec2(vUV.x*2.76+.114*large.a+.042*ridge.g,
                           .173*vRest.y+.187*vUV.x);
            vec3 trail=texture2D(uAir,path+vec2(.0,.092*uClock)).rgb;
            runnel=smoothstep(.58,.91,.58*trail.b+.42*trail.g+.14*large.r)*uWater.y;
            float face=sat(.66+.42*N.y-.31*N.x+.23*runnel);
            film=uWater.x*face*sat(.908-.327*relief+.23*sky+.44*runnel);
            base*=1.-film*vec3(.32,.36,.389);
            n=normalize(mix(n,N,film*(.19+.13*runnel)));
          }
          float nl=dot(n,uRay);
          // Water darkens the coarsest, most absorbent bark. The broad
          // return is weakest when the wet surface is already directly lit.
          float facing=smoothstep(.02,.81,dot(uRay,V))*uWater.x;
          float soak=film*facing;
          float brokenShade=facing*(1.-smoothstep(.10,.81,direct));
          base*=1.-soak*vec3(.33,.28,.22);
          float lit=direct*max(.0,.81*nl+.19)*edge*ao;
          // Light returning through the open side of the fork reaches
          // the high points of the bark, even with the sun behind them.
          float ground=smoothstep(.14,.73,vWorld.y)*(1.-smoothstep(1.64,2.51,vWorld.y));
          float returnLight=sat(.17+.70*dot(N,uRay)+.31*n.y+.56*sky);
          indirect+=vec3(.69,.41,.226)*returnLight*(ground+.39)*
                     smoothstep(.24,.76,ao)*(.41+1.23*relief)*uBeam.rgb*(1.-.64*brokenShade);

          // Bark plates stand proud of the cork. Their upward lips can
          // catch the same low sun that projects the moving foliage here.
          if(uBush<.5 && groveGain>.01){
            vec2 uv=vec2(.25,.5)+vec2(.25,.5)*vReturn.xy;
            float d=.5+.5*vReturn.z;
            float inTile=1.-smoothstep(.94,.99,max(abs(vReturn.x),abs(vReturn.y)));
            float pool=1.-inTile*occluder(uv,d,1.78,.028,.113);
            float light=pool*pool*smoothstep(-.51,.41,.67*nl+.33*dot(N,uRay)+.13*n.y);
            float cork=smoothstep(.16,.69,large.b+.21*ridge.b-.16*fine.g);
            float end=smoothstep(.23,.53,vWorld.y)*(1.-.82*smoothstep(1.72,2.82,vWorld.y));
            float exposed=(.81+.19*smoothstep(.14,.71,direct))*
              groveGain*(1.-.73*facing)*(.46+.54*smoothstep(.035,.59,direct));
            indirect+=light*end*vec3(2.28,1.78,1.09)*(.18+1.22*cork)*exposed*uBeam.rgb;
          }
          float fiber=smoothstep(.26,.68,.77*large.b+.23*ridge.b);
          float parched=smoothstep(.36,.79,relief)*fiber;
          float footing=smoothstep(.207,.32,vWorld.y+.031*large.b);
          float contact=mix(.39,1.,footing)*mix(.58,1.,under);
          float power=mix(.95,1.49,parched)*contact*(1.-.586*facing);
          vec3 key=vec3(4.87,4.01,3.02)*uBeam.rgb;
          float cloudy=smoothstep(.22,.96,uSkylight.w);
          vec3 rSky=reflect(-V,n);
          float skylobe=0.;
          if(cloudy>.001){
            skylobe=cloudWindow(rSky);
            // Rain sinks into the seams. The broken side of the cork
            // catches the broad opening above the field. Retain warm
            // wood on the front faces rather than turning all of it grey.
            float rim=sat(.34+.46*n.x+.57*n.y+.14*n.z);
            float crown=smoothstep(.19,.76,relief+.17*sky);
            float returnSky=(.47+.53*skylobe)*(.14+.86*rim);
            indirect+=cloudy*vec3(.47,.51,.56)*returnSky*contact*
                      (.37+1.24*sky)*(.21+1.19*crown);
          }
          ${cinema?`
          float cavity=(1.-smoothstep(.22,.94,sky+.11*relief))*(1.-cloudy);
          indirect*=1.-.67*cavity;
          `:''}
          vec3 rgb=base*(indirect*ao*uSkylight.rgb + key*lit*power);
          float hspec=max(0.,dot(normalize(V+uRay),n));
          float sheen=pow(hspec,8.)*.073;
          rgb += vec3(1.,.84,.56)*sheen*lit*power*uBeam.rgb;
          rgb += vec3(.034,.039,.046)*max(n.y,0.)*sky*ao*relief*relief*uSkylight.rgb;
          rgb/=1.+.52*max(.0,dot(rgb,vec3(.26,.66,.08))-.41);
          if(uWater.x>.0001){
            float reflected=smoothstep(-.18,.54,rSky.y);
            float fresnel=1.-sat(dot(n,V));
            float wetSky=(.008+.046*fresnel*fresnel+.024*runnel)*reflected;
            float bead=cloudy*skylobe*smoothstep(.145,.69,rSky.y+.23*rSky.x);
            wetSky+=bead*(.017+.044*runnel+.069*fresnel*fresnel)*(.38+fiber);
            rgb+=uReflection*film*ao*wetSky*(.35+.92*sky);
            float gloss=pow(hspec,45.)*(.39+1.17*runnel);
            rgb+=uBeam.rgb*film*lit*(.50+.53*power)*gloss;
            ${cinema?`
            // Saturated bark absorbs light below a thin reflective film.
            // Wet raised fibres catch the sky, crevices remain dark and cool.
            float saturated=uWater.x*(.28+.72*cloudy);
            rgb*=mix(vec3(1.),vec3(.639,.721,.819),saturated);
            rgb+=uReflection*saturated*ao*reflected*(.002+.019*runnel)*(.12+.88*sky);
            `:''}
          }
        #endif
    ` + finish
  });
}

// Beads use precisely the same swept frame as their supporting blade.
export const bladeMotion = wind + /* glsl */ `
  uniform float uDetail,uArch;
  float shoulder(){return 1.-.47*uArch;}
  float bowHeight(float y,float len,float ridge,vec4 tone,float wet) {
    float mid=shoulder();
    float t=min(y/mid,(1.-y)/max(.0001,1.-mid));
    return t*ridge*uArch*len*(.045+.043*tone.y+.029*(1.-tone.z)+.024*wet);
  }
  vec3 bladePose(BranchState state,vec4 iBase,vec4 iAlong,vec4 iWidth,vec4 iTone,vec2 coord,
                 out vec3 rest,out vec3 air,out vec3 forward,out vec3 across,out vec3 N) {
    vec3 root=iBase.xyz,a=iAlong.xyz,b=iWidth.xyz;
    vec3 normalUp=normalize(cross(b,a));
    float shake;
    vec3 motion=bend(state,root,iAlong.w,shake,air);
    float axisLength=length(a),halfWidth=length(b);
    float fold=(.16+.32*iTone.y)*iWidth.w*uDetail*abs(coord.x)*halfWidth;
    float depth=bowHeight(coord.y,axisLength,iWidth.w,iTone,state.water.x)-fold;
    rest=root+coord.y*a+coord.x*b+normalUp*depth;
    float cycle=(5.41+3.57*iTone.y)*state.time+1.61*air.z;
    float flutter=.65*sin(cycle+iBase.w+root.y*15.8)
                 +.35*cos(1.63*cycle-iBase.w*1.77+root.z*23.);
    flutter*=state.sway.z*(.28+.61*iAlong.w)*(.93+.51*air.x+.29*air.y);
    flutter+=shake*(.41+1.18*iTone.z);
    float opening=.408*flutter+state.sway.y*(.35*air.y+.295*air.z);
    // A short downward stroke after a drop lands. The blade slowly
    // bends farther under accumulated water, even as the gust subsides.
    float pulse=fract(state.time*(.61+.89*iTone.y)+iBase.w*1.31);
    float tap=max(0.,1.-abs(pulse-.081)*12.);
    opening-=state.water.x*(.045+.103*iTone.x)+state.water.y*tap*.206;
    float roll=.527*flutter+.511*air.z*state.sway.z;
    forward=normalize(a+normalUp*(axisLength*opening));
    vec3 span=b+normalUp*(halfWidth*roll);
    across=normalize(span-forward*dot(span,forward));
    N=cross(across,forward);
    return root+motion+coord.y*axisLength*forward+coord.x*halfWidth*across+N*depth;
  }
`;

export function leafMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    name:'Grove • olive and thorn leaves',
    uniforms,
    side:THREE.DoubleSide,
    alphaToCoverage:true,
    vertexShader: bladeMotion + /* glsl */ `
      attribute vec4 iBase, iAlong, iWidth, iTone;
      attribute vec4 iOpening;
      varying vec4 vOpening;
      varying vec2 vLeaf;
      varying vec3 vN, vAlong, vAcross;
      varying vec4 vTone;
      void main() {
        float x=position.x, y=position.z<-.5?shoulder():position.y;
        if(uDetail==0. && x==0.)x=1.;
        vec3 rest,air;
        vTone=iTone;
        vOpening=iOpening;
        vLeaf=vec2(x,y);
        vec3 moving=bladePose(present(),iBase,iAlong,iWidth,iTone,vLeaf,rest,air,vAlong,vAcross,vN);
        // The landscape layout broadens the plants slightly. Shade in
        // world space after this scale, exactly as for the solar projection.
        vAlong=normalize(mat3(modelMatrix)*vAlong);
        vN=normalize(cross(mat3(modelMatrix)*vAcross,vAlong));
        vAcross=cross(vAlong,vN);
        projectPlant(rest,moving);
      }
    `,
    fragmentShader: sunLight + /* glsl */ `
      uniform float uDetail;
      varying vec4 vOpening;
      varying vec2 vLeaf;
      varying vec3 vN, vAlong, vAcross;
      varying vec4 vTone;
      void main(){
        // Tiny, edge-on triangles can extrapolate the centre of an
        // MSAA pixel far outside the blade. Bound shading inputs before
        // the square root and the microfacet denominator see them.
        float roll=vTone.y;
        float stalk=mix(.042,.066,uBush)*uDetail*(1.18-.53*vTone.z);
        float y=clamp((vLeaf.y-stalk)/(1.-stalk),0.,1.);
        float arch=4.*y*(1.-y);
        float x=clamp(vLeaf.x,-1.4,1.4)+(roll-.5)*.21*arch;
        float shape=mix(.56,.78,uBush)+.24*(roll-.5);
        float oval=arch*(shape+2.*(.95-shape)*y);
        oval*=1.-(.22-.19*uBush)*(1.-arch);
        vec2 mottling=vec2(0.);
        if(uDetail>0.) {
          // Each side follows the branching veins. Older blades can have
          // small irregular bite marks where their wax coating is broken.
          vec2 leafUV=vec2(x*.22,y*.53)+vec2(roll+vTone.z,vTone.x-roll)*3.74;
          mottling=(texture2D(uAir,leafUV).gb-.5)*uDetail;
          float tip=smoothstep(.59,1.,y);
          float serration=abs(fract(y*(6.+3.*roll)+x*.179+.08*mottling.x)-.5);
          float wear=smoothstep(.71,.92,fract(roll*7.24+vTone.x*4.795))*(1.-vTone.z*.82);
          float side=x*sign(fract(vTone.z*2.63+roll)-.5);
          float bite=1.-smoothstep(.012,.09,abs(y-(.24+roll*.48)));
          float nick=wear*bite*smoothstep(.39,.81,side);
          oval*=1.+(.018-(.074+.087*uBush)*serration-(.56-.27*uBush)*tip*tip-.65*nick)*uDetail
                    +.138*mottling.y;
          oval=max(oval,(.0072-.0036*uBush)*(1.-smoothstep(.01,.041,y)));
        }
        float d=oval-x*x;
        float width=max(.005,min(.72,fwidth(d)));
        float opacity=smoothstep(-.32*width,.32*width,d);
        float hue = vTone.x;
        float age = vTone.z;
        float sky = vTone.w;

        // Side veins start on the midrib and curve forward. At small
        // projected sizes integrate each line across the pixel footprint.
        float span=abs(x), draw=max(.006,min(1.,fwidth(x)));
        float mid=mix(.079,.027,y);
        float rib=(1.-smoothstep(mid-.57*draw,mid+.57*draw,span))*(1.-.46*y);
        float relief=(y-span*(.304-.103*span+.027*sign(x)*roll))*(5.+3.*roll)
                    + .14*sign(x)*(.35+roll)+.081*mottling.x;
        float pitch=fwidth(relief);
        float vein=(1.-smoothstep(.032,.128+.23*pitch,abs(fract(relief)-.5)))*
          (1.-smoothstep(.22,.62,pitch))*smoothstep(.018,.231,span);
        if(opacity<.01) discard;
        float edge = smoothstep(oval-.15,oval,x*x);
        float fold=(.18+roll*.42)*x+sign(x)*.127+.068*vein*sign(x);
        fold+=(y-.45)*(age-.52)*.91+.182*mottling.y;
        float curve=(y-.46)*(.69+roll*.54)+.13*x*x;
        vec3 n=normalize(vN+vAcross*fold+vAlong*curve);
        vec3 V=normalize(vEye);
        bool back=dot(vN,V)<0.;
        if(back)n=-n;
        float nl=dot(n,uRay);
        float direct=sunlight(sky);

        float glint=sat(dot(n,normalize(V+uRay)));
        float cloud=uSkylight.w*uSkylight.w;
        float wet=uWater.x*sat(.56+.46*sky+.21*n.y-.16*age);
        // A shoot has one colour family. Sunlit hairs on olive undersides
        // scatter broadly, the thicker and rounder briar blades transmit less.
        hue=smoothstep(.14,.93,hue);
        vec3 cool=mix(vec3(.074,.128,.021),vec3(.069,.124,.023),uBush);
        vec3 warm=mix(vec3(.344,.321,.066),vec3(.282,.269,.039),uBush);
        vec3 base=mix(cool,warm,hue)*(.65+.38*age+.26*y);
        if(uDetail>0.) {
          base*=1.+.235*mottling.x+.309*mottling.y;
          float spot=smoothstep(.22,.51,-mottling.y-.37*mottling.x)*(1.-.79*age);
          base=mix(base,vec3(.212,.091,.023),spot*.68);
        }
        float edgeLight=vein*(.17+.075*uDetail)+rib*(.42+.20*uDetail)+edge*.071;
        base=mix(base,vec3(.427,.384,.169),edgeLight);
        if(y<=.001)base*=vec3(.79,.71,.61);
        if(back)base=mix(base,vec3(.263,.304,.176),.23-.16*uBush);
        // Light from the opening above a spray reaches several blades
        // together. Occlusion and orientation separate it from the lee.
        float sideLight=smoothstep(-.48,.72,dot(vOpening.xyz,uRay));
        float skyWindow=smoothstep(.12,.75,sky)*(.13+1.22*sideLight);
        float sprayLight=smoothstep(.04,.79,sky)*(.19+.81*sideLight);
        float aperture=smoothstep(.06,.73,direct)*smoothstep(.12,.69,sky);
        float opening=sat(.51+.58*dot(vN,uRay)+.08*n.y);
        float exposure=(.008+.39*sky)*(.68+.32*n.y)*(.56+.73*sideLight);
        exposure+=cloud*(.006+.079*sky);
        exposure*=mix(.92,.77,uBush);
        float upward=sat(.48+.49*n.y);
        vec3 ambient=mix(vec3(1.14,.94,.61),vec3(.756,.94,1.32),upward)*exposure*uSkylight.rgb;
        // The thorn canopy is less transparent. Its diffuse return
        // follows the opening of the whole spray, with much less angular
        // contrast between immediately neighbouring sunlit leaves.
        float bounce=mix(skyWindow*opening,.79*sprayLight+.21*skyWindow*opening,uBush*.65);
        ambient+=vec3(.84,.76,.52)*bounce*uBeam.rgb*(1.-.46*wet*max(0.,uRay.z)*(1.-aperture));
        // A storm hides the small solar disc. The bright face of a
        // spray is now determined by the *opening* towards overcast sky
        // and a soft transmission lobe through the leaf's underside.
        float covered=smoothstep(.21,.96,uSkylight.w);
        float exposureToSky=0.;
        vec3 reflectedRay=reflect(-V,n);
        if(covered>.001){
          float window=smoothstep(-.34,.83,dot(vOpening.xyz,vec3(.34,.87,.39)));
          float cluster=smoothstep(.062,.82,sky)*(.24+.91*window);
          float side=sat(.39+.46*n.y+.21*n.x);
          float membrane=.27*max(0.,-n.y)*(1.-.63*rib-.33*vein);
          float canopy=.24*sky+cluster*(.33+1.16*side+membrane);
          ambient*=1.-covered*.34;
          vec3 openAir=mix(vec3(.87,1.01,.68),vec3(.73,.85,.92),side);
          openAir*=mix(vec3(.617,.698,.857),vec3(.68),uBush);
          ambient+=covered*canopy*openAir*(.44+.29*y);
          exposureToSky=(.082+.48*sky+.64*cluster)*cloudWindow(reflectedRay);
        }
        ${cinema?`
        // Extra light paths are lost deep inside dense forks. Retain
        // direct transmission and reflected light from an open rain sky.
        float closed=(1.-smoothstep(.21,.83,sky+.09*sideLight))*(1.-covered);
        ambient*=1.-.68*closed;
        `:''}
        float key=max(nl,0.);
        float trans=max(-nl,0.)*(.71+.22*span)*(1.-.61*rib-.22*vein);
        trans*=mix(.67,.34,uBush)+mix(.33,.52,uBush)*aperture;
        vec3 radiance=vec3(3.09,2.92,2.03)*key +
          vec3(3.46,3.18,1.31)*trans*(1.-.23*uBush);
        vec3 sunlightOnLeaf=direct*(.78+.58*sideLight)*uBeam.rgb;
        sunlightOnLeaf*=1.-.24*wet*smoothstep(.15,.89,dot(uRay,V));
        radiance*=1.-uBush*(.28-.115*aperture);
        vec3 rgb=base*(1.-.18*wet)*(sunlightOnLeaf*radiance+ambient);
        // Broad, energy-limited cuticle reflection. Broaden it further
        // when an entire blade is smaller than a few screen pixels.
        float rough=.237+.123*roll+.063*(1.-age)+.115*width;
        rough=mix(rough,.123+.092*roll+.096*width,.76*wet);
        float lobe=1.+(rough-1.)*glint*glint;
        float reflectance=(.034+.018*wet)*rough/(lobe*lobe)*sat(nl*1.37+.079);
        // On sunward sprays pale leaf hairs give the lit reverse
        // a satin band. It follows the entire blade, without a hot pin.
        float hair=smoothstep(.49,.94,abs(nl))*smoothstep(.33,.87,opening);
        float silver=hair*skyWindow*(.145-.063*uBush)*(.36+.64*age)*aperture;
        rgb+=vec3(1.,.971,.781)*silver*uBeam.rgb*(1.-.26*rib);
        float scatter=trans*(.217+.102*edge)*(1.-.46*rib)*(1.-.4*uBush);
        // Waxy film on olive leaves. The moving highlight travels across
        // the folded lamina, with variance added for subpixel normals.
        float film=max(.028,.016+.047*roll+.108*width);
        float sharp=1.+(film-1.)*glint*glint;
        float shine=(1.-uBush)*sat(.27+nl)*(.14+.81*age)*film/(sharp*sharp);
        rgb+=vec3(1.,.965,.891)*sunlightOnLeaf*(reflectance+.50*shine)*(back?.39:1.);
        rgb+=vec3(.84,.75,.31)*sunlightOnLeaf*scatter;
        float grazing=1.-sat(dot(n,V));
        rgb+=vec3(.047,.089,.124)*sky*(.12+grazing*grazing*.85)*sat(.32+n.y)*uSkylight.rgb;
        float skyStrip=smoothstep(.15,.76,reflectedRay.y+.36*reflectedRay.x);
        rgb+=vec3(.072,.092,.113)*sky*(.111+.87*aperture)*skyStrip*
          (.29+grazing*grazing)*(1.-uBush)*uSkylight.rgb;
        ${cinema?`
        // Vein density breaks the transmitted stripe. A waxy upper
        // surface mirrors the cool sky instead of the green pigment.
        float thinPatch=(.24+.76*span)*sat(1.-.57*rib-.51*vein);
        float warmEdge=trans*thinPatch*(.13+.71*edge);
        rgb+=sunlightOnLeaf*warmEdge*vec3(.42,.303,.072);
        rgb+=vec3(.029,.047,.082)*sky*aperture*(.21+.79*grazing)*uSkylight.rgb;
        rgb+=vec3(.068,.042,.021)*sky*direct*(1.-cloud)*max(0.,n.y)*aperture;
        rgb*=mix(vec3(.933,1.,1.049),vec3(1.063,1.,.911),sat(sky-.16+trans));
        `:''}
        float diffuseSky=cloud*(.23+.77*uBush);
        if(uWater.x>.0001) {
          float highSky=smoothstep(-.09,.62,reflectedRay.y);
          float glaze=wet*(.045+.88*sky)*(.024+.153*grazing*grazing);
          rgb+=uReflection*glaze*highSky*(1.-diffuseSky*vec3(.31,.178,.43));
          float wetFacing=smoothstep(.014,.59,reflectedRay.y+.17*reflectedRay.x);
          float glancing=grazing*grazing*(.17+.83*grazing);
          rgb+=uReflection*wet*covered*exposureToSky*wetFacing*
              (.033+.175*glancing)*(.86+.27*roll)*mix(1.,.72,uBush);
          if(uDetail>.0) {
            // Small beads cling to a blade before running to its free tip.
            float progress=fract(uClock*(.242+.25*roll)+7.1*age+1.73*roll);
            float travel=smoothstep(.52,.97,progress);
            float drain=.41-.698*smoothstep(-.35,.32,vAlong.y);
            vec2 bead=vec2((roll-.5)*.93*(1.-.87*travel)-.19*vAcross.y*travel,
                           .32+.23*age+drain*travel);
            vec2 r=(vec2(x,y)-bead)*vec2(3.72,10.7-.64*uBush);
            float disk=1.-smoothstep(.29,.93,dot(r,r));
            float lens=wet*disk*uDetail*smoothstep(.01,.44,progress)*(.52+.48*uWater.y);
            vec2 pin=r-vec2(-.24,.22);
            float spark=max(0.,1.-4.5*dot(pin,pin));
            rgb*=1.-.36*lens;
            rgb+=lens*(.129*uReflection+spark*(.41+1.04*sunlightOnLeaf))*(1.-.38*diffuseSky);
          }
        }

        if(uBush>.5) {
          // Reflected light between leaves survives even behind a thin
          // blocker. Neighbouring leaves share colour and brightness at
          // distance, but separate cleanly when inspected through the lens.
          float reach=smoothstep(.052,.64,vOpening.w);
          vec3 broad=base*((.022+.26*reach)*uSkylight.rgb
             + vec3(1.2,1.04,.63)*reach*(.13+.78*sideLight)*uBeam.rgb);
          rgb=mix(rgb,broad*(1.-.17*wet),.32-.11*uDetail);
        }
        ${cinema?`
        rgb*=1.-.36*closed*(1.-smoothstep(.012,.33,direct));
        float damp=sat(wet*cloud);
        rgb*=mix(vec3(1.),vec3(.661,.792,.913),damp);
        rgb+=damp*sky*vec3(.013,.017,.028)*sat(.43+n.y)*exposureToSky;
        `:''}
        // Preserve vein and colour contrast through overexposure.
        float energy=dot(rgb,vec3(.23,.69,.08));
        rgb/=1.+(.54+.56*uBush)*max(0.,energy-(.51-.255*uBush));
        gl_FragColor=vec4(clamp(rgb,vec3(0.),vec3(8.)),opacity);
        #include <colorspace_fragment>
      }
    `
  });
}
