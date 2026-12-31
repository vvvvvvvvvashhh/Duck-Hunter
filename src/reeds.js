import {createReedView} from './reedsVisibility.js';
import {createDew} from './reedsDew.js';
import {createReedWake} from './reedsWake.js';
import {willowherb} from './reedsHerb.js';
import {bankside,courses,plantsAt,fansByCourse} from './reedsBank.js';
import {midribs,contactShader} from './reedsContact.js';
import {bankPigment} from './reedsSoil.js';
import * as THREE from 'three';

// Rooted sedges with shared wind, contact and rainfall.
const TAU = Math.PI * 2;
const tanY = Math.tan(20 * Math.PI / 180);
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => (x = clamp(x), x*x*(3-2*x));

function randomStream(seed) {
  return () => {
    let x = seed = seed + 0x6d2b79f5 | 0;
    x = Math.imul(x ^ x >>> 15, 1 | x);
    x ^= x + Math.imul(x ^ x >>> 7, 61 | x);
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}

// Project each ribbon along the sun. At noon the receiver is the ground.
// At sunset the light is nearly horizontal. A vertical plane at z=-4.5
// preserves the resolution across the leaves without a larger shadow map.
function sunHeights(lowSun=false) {
  const w=lowSun?1920:3328,h=lowSun?432:1216;
  const data = new Uint8Array(w*h);
  const sky = lowSun ? null : new Float32Array(256*96);
  const texture = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  function triangle(x0,y0,d0, x1,y1,d1, x2,y2,d2) {
    let t;
    if (y0 > y1) {
      t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; t = d0; d0 = d1; d1 = t;
    }
    if (y1 > y2) {
      t = x1; x1 = x2; x2 = t; t = y1; y1 = y2; y2 = t; t = d1; d1 = d2; d2 = t;
    }
    if (y0 > y1) {
      t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; t = d0; d0 = d1; d1 = t;
    }
    const first = Math.max(0,Math.ceil(y0)), last = Math.min(h, Math.ceil(y2));
    if (last <= first) return;
    const ax = (x2-x0)/(y2-y0), ad = (d2-d0)/(y2-y0);
    const bx = (x1-x0)/(y1-y0), bd = (d1-d0)/(y1-y0);
    const cx = (x2-x1)/(y2-y1), cd = (d2-d1)/(y2-y1);
    for (let y = first; y < last; y++) {
      let a = x0+(y-y0)*ax, da = d0+(y-y0)*ad;
      let b = y < y1 ? x0+(y-y0)*bx : x1+(y-y1)*cx;
      let db = y < y1 ? d0+(y-y0)*bd : d1+(y-y1)*cd;
      if (a > b) {t=a; a=b; b=t; t=da; da=db; db=t;}
      const l = Math.max(0,Math.ceil(a)), r = Math.min(w,Math.ceil(b));
      const step = (db-da)/(b-a);
      let d = da + step*(l-a);
      for (let i = l+w*y, end = r+w*y; i < end; i++,d+=step) {
        if (d > data[i]) data[i] = d;
      }
    }
  }
  function bake(geometry) {
    const p = geometry.attributes.position.array, f = geometry.index.array;
    const proj = new Float32Array(p.length);
    for (let i=0; i<p.length; i+=3) {
      if(lowSun){
        const dz=p[i+2]+4.5;
        proj[i]=(p[i]-.78/.615*dz+6.18)*128-.5;
        proj[i+1]=(p[i+1]+.116/.615*dz+.5)*216-.5;
        proj[i+2]=.5+255*clamp((-p[i+2]-2.4)/4.4);
        continue;
      }
      proj[i]=(p[i]+p[i+1]*.73/.74+6.45)*256-.5;
      proj[i+1]=(p[i+2]+p[i+1]*.31/.74+7.)*256-.5;
      proj[i+2]=.5+Math.min(255,p[i+1]*255);
      const cell = (128+Math.round(p[i]*17))+256*(48+Math.round((p[i+2]+4.5)*17));
      if (p[i+1]>sky[cell]) sky[cell]=p[i+1];
    }
    for (let i=0; i<f.length; i+=3) {
      const a=f[i]*3, b=f[i+1]*3, c=f[i+2]*3;
      triangle(proj[a],proj[a+1],proj[a+2],proj[b],proj[b+1],proj[b+2],proj[c],proj[c+1],proj[c+2]);
    }
  }
  // A coarse height field estimates the fraction of sky each blade sees
  // through neighbouring plants, independent of the direct solar shadow.
  function occlusion(geometry) {
    const pos=geometry.attributes.position.array, axis=geometry.attributes.across.array;
    const ring=[2,-2,512,-512,257,255,-255,-257,769, -769,259,-259];
    for (let i=0,j=3; i<pos.length; i+=3,j+=4) {
      const cell=128+Math.round(pos[i]*17)+256*(48+Math.round((pos[i+2]+4.5)*17));
      let light=0;
      for(let k=0;k<ring.length;k++) light+=clamp(.41+3.45*(pos[i+1]-sky[cell+ring[k]]));
      axis[j]=32767*light/ring.length;
    }
  }
  return {bake, occlusion, texture};
}

// Two-scale pigment, long fibres, and a stipple channel for dry mottling.
function tissue() {
  const rnd=randomStream(131107);
  const n=256, bytes=new Uint8Array(n*n*4);
  const values = Float32Array.from({length:n*n},rnd);
  function sample(x,y) {return values[(x&255)+((y&255)<<8)];}
  function interp(x,y) {
    const u=x|0, v=y|0, a=smooth(x-u), b=smooth(y-v);
    return (1-b)*((1-a)*sample(u,v)+a*sample(u+1,v))
        + b*((1-a)*sample(u,v+1)+a*sample(u+1,v+1));
  }
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const i = 4*(x+n*y);
    bytes[i] = 255*(sample(x,2)*.48 + interp(x*.25,y*.016)*.33 + interp(x*.125,y*.035)*.19);
    bytes[i+1] = 255*sample(x,y);
    bytes[i+2] = 255*(interp(x/16,y/16)*.53 + interp(x/5,y/5)*.31 + interp(x/2,y/2)*.16);
    bytes[i+3] = 0;
  }
  // A scattering of salt flecks and fungal lesions. Let the mip chain
  // filter the tiny dark pits once they shrink below one pixel.
  for(let j=0;j<224;j++) {
    const cx=rnd()*n, cy=rnd()*n;
    const rx=.81+3.04*rnd()**4, ry=rx*(1+2.16*rnd());
    const strength=.34+.66*rnd();
    for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++){
      const q=1-((x-cx)/rx)**2-((y-cy)/ry)**2;
      if(q<=0)continue;
      const i=4*((x&255)+((y&255)<<8))+3;
      bytes[i]=Math.max(bytes[i],255*strength*q*(.75+.25*rnd()));
    }
  }
  const map = new THREE.DataTexture(bytes,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

function bankRow(index, spec, fieldRandom) {
  const [depth,spacing,height,width,leafCount,age,arch,type] = spec;
  const flattened=type===1, dryFringe=type===2, front=depth<4.1 && !flattened;
  const far=depth>4.64;
  const rng = randomStream(0x34fea08+index*64265);
  const random=(min,max)=>min+(max-min)*rng();
  const visible=[];
  const range = depth*tanY*2.35+.798;
  const clusters=[];
  for(let x=-range+fieldRandom()*spacing; x<range; x+=spacing*(.73+.54*fieldRandom())) {
    const xx = x+(fieldRandom()-.5)*spacing*.55;
    const zz = -depth+(fieldRandom()-.5)*.303
      +.08*Math.sin(2.51*xx-depth)+.04*Math.sin(5.1*xx+1.86*depth);
    clusters.push([xx,zz,Math.abs(xx)/(-zz*tanY)]);
  }
  clusters.sort((a,b)=>a[2]-b[2]);
  for(const fan of fansByCourse[index]??[])clusters.push([fan[0],-fan[1],0,fan]);
  // Allocate each visibility batch once. Folded and ribbon sections
  // share the same vertex storage and only written vertices reach the GPU.
  const capacity=clusters.length*(leafCount+5)*64;
  const p=new Float32Array(3*capacity), n=new Int16Array(3*capacity);
  const w=new Int16Array(4*capacity), uv=new Float32Array(4*capacity);
  const habit=new Int16Array(4*capacity), faces=new Uint16Array(4*capacity);
  let vertices=0, indices=0;
  const tri=(a,b,c)=>{faces[indices++]=a; faces[indices++]=b; faces[indices++]=c;};
  const buffers={p,n,w,uv,habit,tri};
  for (const [x,z,,rim] of clusters) {
    const start=vertices*3;
    const patch=.43*Math.sin(x*3.2+z*1.83)+.35*Math.cos(x*6.1-z*2.1)+.22*Math.cos(x*1.27+z*9.3);
    // A stand of leaves shares soil moisture, height and the angle of the
    // bank. Break up the strip in depth as well as across the horizon.
    const pool=.57*Math.cos(4.1*x-2.91*z)+.29*Math.sin(8.6*x+4.7*z)+.14*Math.sin(17.37*x+9.17*z);
    const scatter=(Math.sin(x*327.1+z*831.7)+1)*.5;
    const bed=plantsAt(x,z,index,scatter);
    if(!rim&&bed.sparse)continue;
    // Replace some grass rosettes by shoreline herbs. Each has a slim
    // petiole, then a folded blade with a broad base and a long apex.
    const herb=bed.sprout&&(type===3 ? pool*.61+scatter>1.039 : index===0 && scatter>.64);
    const sprig=bed.sprout&&index===0 && (scatter<.04 || scatter>.262 && scatter<.506);
    const rush=dryFringe || (index===11 && pool<-.22) || (far && scatter+.29*pool<.199);
    const straw=!rim&&(flattened && scatter<.317 || (!herb && !rush && pool<-.58 && scatter<.32));
    const scale=herb ? (type===3 ? 1.097:1.286) : rush ? (far ? 1.08:1.134) : straw ? .918:1;
    const H=rim ? rim[2] : Math.max(.31,height+bed.length)*scale*(1+random(-.094,.071)+.057*patch+.039*pool);
    const W=rim ? rim[6] : width*random(.83,1.16)*(herb ? 3.11 : rush ? .54 : straw ? .743 : 1.09);
    const tint=clamp(random(.17,.717)+bed.tone+.12*patch-.094*pool);
    const dry=age+bed.worn+random(-.36,.142)-patch*.099-.067*pool+(straw ? .617:0)
      +(rush ? .064:0)+(rim ? (rim[8]??(H<.68 ? .326:-.084)):0);
    const count=rim ? rim[3]:Math.max(3,Math.round(leafCount*bed.blades+random(-2,2)));
    const phase=random(0,TAU);
    const fan=rim ? Math.cos(rim[4])*.183 : random(-.103,.134)+bed.lean;
    const spread=random(.72,1.21);
    const leaves=herb ? Math.max(4,Math.round(.63*count)) : sprig ? 3:count;
    const rootDepth=z+(sprig||herb ? .19:0);
    const laid=rim?.[7]??bed.laid;
    const fallen=rim&&H<.39;
    if(sprig){
      const seed=.5+.5*Math.cos(x*53.7+z*2.8);
      vertices=willowherb(buffers,vertices,x,rootDepth,.592+.065*pool+.119*seed+bed.length*.46,seed,bed.buried);
      if(seed>.53){
        vertices=willowherb(buffers,vertices,x-.025,rootDepth+.028,.457+.083*pool,1.-seed,bed.buried);
      }
    }
    for(let j=0; j<leaves; j++) {
      // In a tussock the newest blades are upright, the older leaves
      // emerge around the perimeter and bend through a much larger arc.
      const out=(j+rng())/leaves;
      const phi = rim ? rim[4]+random(-.693,.731) :
        laid>rng() ? bed.fan+random(-.79,.79)+(bed.trail||j%3 ? 0:Math.PI) : phase+j*2.39996+random(-.3,.3);
      const rootR=.004+(front ? .017:.024)*out;
      const px=x+rootR*Math.cos(phi), pz=rootDepth+rootR*Math.sin(phi);
      const seed=rng();
      const dried = dry+out*.235+(rng()<.08 ? random(.17,.71) : random(-.13,.05));
      const variation = clamp(tint+random(-.2,.24)+.07*out);
      const length=H*random(.895,1.04)*(1-.2*out*out);
      const hw=.5*W*random(.68,1.2)*(rng()<.101 ? .47:1);
      const fold=random(.21,.49)*(herb ? .69:1);
      const tilt=(fallen ? .537:.032)+out*random(.085,.36)*spread+.08*Math.sin(11*seed);
      const curve=(arch>1.35 ? arch*random(.52,1.21) : arch*random(.18,1.23))+out*spread*random(.16,1.08);
      const droop=rng() < .32+arch*.27 ? random(.59,1.96) : random(.03,.52);
      const knuckle=random(.59,.87);
      const knee=.418+.185*Math.sin(seed*83+phase);
      const twist0=random(-1.15,1.15), twist1=random(-1.67,1.67), hook=random(-.7,.7);
      const snapped=!herb && (fallen ? seed>.395 : flattened ? seed>(rim ? .9:.61) : dryFringe ? seed>.78 : seed>.916 && dried>-.11);
      const ridged=herb || snapped || (hw>.0178 && fold>.31);
      let baseSteps=rim ? (far?8:14) : type ? (flattened?10:8) : depth>5.76 ? 7 : depth>4.68 ? 9 : arch>1.35 ? 10 : 11;
      baseSteps+=Math.round(Math.max(0,droop*1.6+curve*.65-.4));
      if(ridged && depth<4.1) baseSteps+=2;
      else if(ridged && curve+droop>1.28) baseSteps++;
      else if(!ridged && depth>4.1 && curve+droop<.92) baseSteps--;
      // The folded blades that drape over the near lip turn almost a
      // right angle at the knee. Add rings there for the tight close-up.
      const closeBend=depth<4.53 && ridged && !herb && hw>.011 && (laid>.38||curve+droop>1.146);
      if(closeBend)baseSteps+=5;
      if(rim&&!far)baseSteps+=3;
      // Narrow blades use the same optical fold but a flat cross-section.
      // Spend those vertices on the curve near the tip instead.
      const steps=herb ? 21 : ridged ? baseSteps : Math.min(36,2*baseSteps-3);
      const petiole=.348+.096*seed;
      const kneeAt=rim ? rim[5]+(seed-.5)*.16-.143*out : .243+seed*.265;
      let ax=px,ay=bed.buried,az=pz, lastT=0, lastX=0,lastY=0,lastZ=0;
      let prev=0;
      for (let k=0; k<=steps; k++) {
        const u=k/steps;
        const s=front && k>0 ? 1-.843*(1-u)**1.26 : 1-(1-u)**1.47;
        const blade=herb ? clamp((s-petiole)/(1-petiole)):0;
        const upright=herb ? .087+(.29+.341*out)*s+(.52+1.22*out+.34*seed)*smooth((s-petiole+.12)/.564)+.31*droop*s**6 :
          rush ? tilt+(.21+.27*seed)*s+(.41+.84*out)*curve*s*s+.93*droop*s**4 :
          (front ? tilt*(.36+.54*s)+curve*(.213*s**1.7+.91*smooth((s-knee)/(.94-knee))) : tilt+curve*s**1.41) + droop*(.76*s**4.86+.24*smooth((s-knuckle)/(1-knuckle)));
        const bent=.72*tilt+.24*s+(1.22+.503*out)*smooth((s-kneeAt)/.337)+.37*curve*s*s+.48*droop*s**7;
        const bend=upright+laid*(bent-upright);
        const a=phi+hook*s*s*(herb ? .38:1)+.12*Math.sin(s*6+seed*TAU);
        const sa=Math.sin(a), ca=Math.cos(a), sb=Math.sin(bend), cb=Math.cos(bend);
        const vx=sb*ca+fan*(1-s), vy=cb, vz=sb*sa;
        const ds = .5*length*(s-lastT);
        ax+=(vx+lastX)*ds; ay+=(vy+lastY)*ds; az+=(vz+lastZ)*ds;
        lastX=vx; lastY=vy; lastZ=vz; lastT=s;

        // Let a single straight sheath span the hidden base of the blade.
        if((closeBend||rim) && k>0 && s<.214)continue;
        if(depth>4.66 && k>0 && s<(depth>5.32 ? .376 : .284)) continue;

        // Local frame spun about the midrib. Each side of the V has a
        // distinct silhouette and receives light at a different angle.
        const twist=(twist0+twist1*s*s+.25*Math.sin(s*6+seed*TAU)+.12*s*Math.sin(s*16+seed*23))*(herb ? .38:1);
        const st=Math.sin(twist), ct=Math.cos(twist);
        const wx = -sa*ct-ca*cb*st, wy=sb*st, wz=ca*ct-sa*cb*st;
        const nx = -ca*cb*ct+sa*st, ny=sb*ct, nz=-sa*cb*ct-ca*st;
        const shoulder=front ? .19+.81*smooth(s*1.74) : .28+.72*smooth(s*4.1);
        const radius=herb ? hw*(.054*(1-blade)+Math.pow(Math.sin(Math.PI*blade),.672)*(1.41-.895*blade)) :
          hw*shoulder*(1-(snapped ? .86*s:s)**4.05)**.72*(1+.086*Math.sin(17*s+seed*TAU));
        const ridge=fold*radius*(1.05-.25*s);
        const head=vertices;
        const last=k===steps && !snapped;
        for (let side=last?0:-1; side<=(last?0:1); side+=ridged?1:2) {
          const nick=seed>.73 && side===(seed>.84?1:-1) && k===Math.floor(steps*.71) ? (herb ? .837:.67):1;
          const offset=side*radius*(nick+(herb ? .031:.048)*Math.sin(29*s+side+seed*17));
          const edge=side ? ridge*nick*(herb ? 1+.385*Math.sin(blade*29+seed*9+side) : ridged ? 1:.54):0;
          const fray=snapped && k===steps ? hw*(side ? 1.95*side*(seed-.71) : -.93) : 0;
          const v=vertices*3, j4=vertices*4;
          p[v]=ax+offset*wx+edge*nx+fray*vx;
          p[v+1]=ay+offset*wy+edge*ny+fray*vy;
          p[v+2]=az+offset*wz+edge*nz+fray*vz;
          n[v]=32767*nx; n[v+1]=32767*ny; n[v+2]=32767*nz;
          w[j4]=32767*wx; w[j4+1]=32767*wy; w[j4+2]=32767*wz;
          uv[j4]=px; uv[j4+1]=pz; uv[j4+2]=side; uv[j4+3]=s;
          // The sign encodes a broad blade without another GPU attribute.
          habit[j4]=32767*(herb ? -.091-.909*variation:variation);
          habit[j4+1]=Math.min(32767,23500*dried);
          habit[j4+2]=32767*seed; habit[j4+3]=32767*fold;
          vertices++;
        }
        if(k>0) {
          if(!ridged) {
            tri(prev,prev+1,head);
            if(!last)tri(head,prev+1,head+1);
          } else if(last) {
            tri(prev,prev+1,head);
            tri(prev+1,prev+2,head);
          } else {
            tri(prev,prev+1,head);
            tri(head,prev+1,head+1);
            tri(prev+1,prev+2,head+1);
            tri(head+1,prev+2,head+2);
          }
        }
        prev=head;
      }
    }
    // Bound the complete tuft, including bending at its tips, rather than
    // culling by the stem alone. An offscreen root may cast a visible leaf.
    let enters=Infinity;
    const parting=depth<4.55 && Math.abs(x)<2.1 ? .19 : 0;
    for (let i=start;i<vertices*3;i+=3) {
      const h=Math.max(0,p[i+1]);
      const lateral=Math.abs(p[i])-.33*h-.047-parting;
      const depthMax=-p[i+2]+.21*h+.068;
      enters=Math.min(enters,lateral/(tanY*depthMax));
    }
    visible.push([enters,indices,start/3,vertices,x,rootDepth]);
  }
  const g=new THREE.BufferGeometry();
  const packed=(array,size)=>new THREE.BufferAttribute(array.slice(0,vertices*size),size,array instanceof Int16Array);
  g.setAttribute('position',packed(p,3));
  g.setAttribute('normal',packed(n,3));
  g.setAttribute('across',packed(w,4));
  g.setAttribute('plant',packed(uv,4));
  g.setAttribute('habit',packed(habit,4));
  g.setIndex(new THREE.BufferAttribute(faces.slice(0,indices),1));
  g.computeBoundingSphere();
  return {g,visible};
}

const common = /* glsl */`
  uniform vec4 uDog;
  uniform vec4 uRoute;
  uniform vec4 uBird;
  uniform vec3 uBill; // projected tip and distance ahead of the chest
  uniform float uHead;
  uniform vec4 uChest; // lateral axis, shoulder sway and change in height
  uniform sampler2D uHeight;
  uniform sampler2D uLateHeight;
  uniform sampler2D uPaper;
  varying vec3 vWorld;
  varying vec3 vSun;
  uniform vec3 L;
  uniform vec3 uSunTint;
  uniform vec3 uSkyTint;
  uniform vec4 uSky;   // sunlight, overcast, accumulated water, rain
  uniform vec4 uStorm; // gust, late sun, distant lightning, sunbreak
  const vec2 slope = vec2(.986486,.418919);
  float sat(float x){ return clamp(x,0.,1.); }
`;

const visibility = /* glsl */`
  // Unfiltered comparisons at neighbouring samples give a soft penumbra,
  // with a larger bias for surfaces almost parallel to the light.
  float sunlight(vec3 p, float ndl){
    vec2 uv=(p.xy+vec2(6.45,7.))/vec2(13.,4.75);
    vec2 texel=vec2(1./3328.,1./1216.);
    vec2 dx=texel*vec2(.57,.21),dy=texel*vec2(-.21,.57);
    float bias=.008+.011*(1.-abs(ndl));
    float freeLight=1.;
    if(uStorm.y<.994){
      vec4 h=vec4(texture2D(uHeight,uv-dx).r,texture2D(uHeight,uv+dx).r,
                  texture2D(uHeight,uv-dy).r,texture2D(uHeight,uv+dy).r);
      vec4 lit=1.-smoothstep(p.z+bias,p.z+bias+.021,h);
      freeLight=dot(lit,vec4(.25));
    }
    if(uStorm.y>.005){
      vec2 rest=p.xy-slope*p.z;
      vec2 dusk=(vec2(rest.x,p.z)+vec2(-.78,.116)*((rest.y+4.5)/.615)+vec2(6.18,.5))/vec2(15.,2.);
      vec2 ox=vec2(.56,.23)/vec2(1920.,432.),oy=vec2(-.23,.56)/vec2(1920.,432.);
      vec4 hd=vec4(texture2D(uLateHeight,dusk-ox).r,texture2D(uLateHeight,dusk+ox).r,
                   texture2D(uLateHeight,dusk-oy).r,texture2D(uLateHeight,dusk+oy).r);
      float bound=(-rest.y-2.4+1.94*bias)/4.4;
      float late=1.-dot(smoothstep(bound,bound+.0113,hd),vec4(.25));
      // A nearby blade is translucent at a grazing incidence. Light from
      // a crowded stand much farther behind it is strongly attenuated.
      float separation=max(0.,dot(hd,vec4(.25))-bound);
      late+=(1.-late)*(.045+.214*exp2(-17.1*separation));
      freeLight=mix(freeLight,late,smoothstep(.005,.994,uStorm.y));
    }
    return freeLight;
  }
`;

const bladeAttrs = /* glsl */`
  varying vec3 vNormal;
  varying vec3 vSide;
  varying vec4 vStyle;
  varying vec4 vLeaf;
  varying vec4 vCanopy;
`;
const bladeVS = /* glsl */`
  ${common}
  ${bladeAttrs}
  ${contactShader}
  #ifdef RAIN_ANCHOR
    float uTime;
  #else
    uniform float uTime;
  #endif
  uniform float uWind;
  uniform sampler2D uWake;
  uniform vec4 uWakeUV;
  uniform float uMoving;
  uniform float uBrush;
  uniform int uPulses;
  uniform vec4 uHits[5];
  attribute vec4 plant;
  attribute vec4 habit;
  attribute vec4 across;
  #ifdef BEAD
    attribute float bead;
    attribute vec4 flow;
    uniform sampler2D uRunoff;
    uniform sampler2D uShed;
    uniform float uLastShed;
    uniform float uViewportHeight;
    varying vec4 vDew;
  #endif
  // Leaf flex, surface water and the rain renderer use the same impacts.
  float reedDropRate(float seed) {return .372+.316*fract(seed*21.16);}
  float reedDropAge(float seed) {
    float rate=reedDropRate(seed);
    return fract(uTime*rate+173.479*seed)/rate;
  }
  float reedDropForce(float seed) {
    return smoothstep(0.,.056,uSky.w)
          *smoothstep(-.053,.14,.913*uSky.w-fract(seed*37.731+.21));
  }
  void main() {
    vec2 root=plant.xy;
    float node=max(0.,-habit.w);
    float s=node>0.?node+(1.-node)*.46*plant.w:plant.w;
    float seed=habit.z;
    float broad=1.-step(0.,habit.x);
    float dropAge=10., force=0.;
    if(uSky.w>.001){
      dropAge=reedDropAge(seed);
      force=reedDropForce(seed);
    }
    vec3 p=position;
    vec3 rib=normal;
    float sampleTime=uTime;
    #ifdef BEAD
      float radius=bead*(1.+.33*uSky.z);
      vec3 drift=vec3(0.);
      float rolling=0., airborne=0.;
      if(abs(flow.w)>.01){
        // Surface tension holds a bead in place after impact. A few
        // retained beads drain away when the shower has already passed.
        float retained=smoothstep(.34,.923,uSky.z)
           *(1.-smoothstep(.071,.214,fract(seed*65.13)));
        float water=max(force,retained);
        float age=dropAge<9.?dropAge:reedDropAge(seed);
        float delay=.106+.137*fract(seed*19.7);
        float duration=abs(flow.w);
        // A drop reaching a tip feeds a pendant meniscus before gravity
        // overcomes the edge. Smaller beads can hang there for longer.
        float atTip=age-delay-duration;
        float pin=flow.w<0.?(.143+.271*fract(seed*51.73))*(1.31-94.*bead):0.;
        float end=atTip-pin;
        float hold=flow.w<0. ? .157:.095;
        float growth=water*smoothstep(.009,.117,age)*(1.-smoothstep(.18*hold,hold,end));
        if(growth<.003){
          gl_Position=vec4(3.,3.,3.,1.);
          gl_PointSize=1.;
          return;
        }
        float travel=sat((age-delay)/duration);
        float progress=travel*travel*(flow.w<0.?2.53-1.53*travel:1.12-.12*travel);
        vec2 coord=vec2(flow.x+progress*flow.z,flow.y);
        vec4 along=texture2D(uRunoff,coord);
        p=position+along.xyz;
        s=node>0.?node+(1.-node)*.46*along.w:along.w;
        rib=texture2D(uRunoff,coord+vec2(.5,0.)).xyz;
        float pendant=smoothstep(0.,max(.001,pin),atTip);
        radius=bead*(.787+.48*uSky.z)*sqrt(growth);
        rolling=travel;
        if(flow.w<0.){
          radius*=1.+.173*pendant;
          rolling+=pendant*.79;
          drift.y-=radius*.83*pendant;
        }
        if(flow.w<0. && end>0.){
          // Depart along the last real tangent, then fall under gravity.
          vec3 previous=texture2D(uRunoff,coord-vec2(1./64.,0.)).xyz;
          vec3 velocity=(along.xyz-previous)*(.63*64.*flow.z/duration);
          velocity*=inversesqrt(max(1.,dot(velocity,velocity)*2.37));
          drift+=velocity*end+vec3(.82*uWind,-4.905,0.)*end*end;
          airborne=sat(12.4*end);
          sampleTime-=end;
          dropAge-=end;
          rolling-=.79*airborne;
        }
      }
    #endif
    vec3 restPoint=p;
    float rim=smoothstep(-3.641,-3.476,root.y);

    // A low moving pressure lobe rolls across the bank. Smaller eddies
    // bend separate clusters, and the last third of the leaf lags in torsion.
    float t=sampleTime-(.245+.078*broad)*s;
    float wave=1.67*root.x-.87*root.y-2.49*t;
    float packet=smoothstep(-.47,1.17,sin(wave)+.54*sin(.505*wave+root.y-.49*t)
                       +.22*sin(.8*root.x+1.1*root.y-1.41*t));
    float curl=sin(root.x*4.1+root.y*3.3-3.1*t);
    float flutter=sin(7.7*t+seed*37.+root.y*3.3);
    float lean=(.026+.212*packet+.044*curl+.022*flutter*s*s)*uWind;
    vec2 bend=vec2(lean,.39*lean+.042*uWind*sin(wave+.7))*s*(.878+.224*seed);
    float torsion=uWind*s*s*(.104*flutter+.081*curl+.36*packet*(seed-.5));
    if(uStorm.x>.001){
      // A fast pressure front overtakes the slower base wind from the left.
      // Its phase stays continuous as a squall develops or subsides.
      float front=1.44*root.x-.66*root.y-5.42*(sampleTime-.185*s);
      float surge=smoothstep(-.19,1.04,sin(front)+.376*sin(front*.62+root.y-.81*t));
      float gustRipple=sin(12.82*t+seed*37.2+2.7*root.x);
      float gust=uStorm.x*s;
      bend+=vec2(.154*surge-.023+.029*gustRipple,.048*surge+.036*sin(front+1.4))*gust;
      torsion+=gust*(.184*gustRipple+.34*surge*(seed-.5))*s;
    }
    float strike=0.;
    if(force>0. && dropAge<.293){
      strike=force*sin(35.4*dropAge)*(1.-smoothstep(.013,.293,dropAge));
      bend+=strike*s*vec2(.17*(seed-.39),.041);
      torsion+=strike*s*s*(seed-.5)*.55;
    }
    if(uSky.z>.001){
      vec2 weight=p.xz-root;
      bend+=(.071+.046*broad)*uSky.z*s*weight*inversesqrt(.016+dot(weight,weight));
    }
    bend*=1.-.227*broad;
    torsion*=1.-.401*broad;
    vec4 wake=vec4(0.);
    if(uMoving>.5) {
      wake=texture2D(uWake,(mix(root,p.xz,.31*s)+uWakeUV.xy)*uWakeUV.zw);
      // Keep a low layer of cover in front of the chest even if a hand
      // sweeps through the track just as the retriever comes to a halt.
      float inFront=abs(root.x-uDog.x-(uDog.x-cameraPosition.x)*(root.y-uDog.y)/(uDog.y-cameraPosition.z));
      float protect=max(uDog.z,uRoute.x)*(1.-smoothstep(.185,.464,inFront));
      wake*=1.-.83*rim*(1.-uBrush*(1.-protect));
      bend+=wake.xy*s*(.46+.61*s);
      torsion+=(.236*wake.w+.44*wake.z*(seed-.5))*s*s;
    }
    float impulse=0.;
    if(uPulses>0) {
      // A pressure wave reaches the outside stems a little later. A small
      // quadrature term delays the spring phase across the footprint.
      vec2 pushed=vec2(0.);
      for(int i=0;i<5;i++) {
        if(i>=uPulses)break;
        vec4 hit=uHits[i];
        vec2 d=root-hit.xy;
        float radial=dot(d*d,vec2(3.22,1.75));
        if(radial<1.) {
          float lag=.81*radial+.18*seed;
          float wave=(hit.z*(1.-.47*lag*lag)+hit.w*lag)*(1.-radial)*(1.-radial);
          float lateral=2.*smoothstep(-.073,.073,d.x+(seed-.5)*.045)-1.;
          float forward=2.*smoothstep(-.18,.18,d.y)-1.;
          pushed+=vec2(.56*lateral,.37*forward)*wave;
          impulse+=abs(wave);
        }
      }
      impulse=min(1.,impulse);
      pushed*=inversesqrt(max(1.,dot(pushed,pushed)*2.14));
      bend+=pushed*s*(.47+.53*s);
      torsion+=(seed-.5)*impulse*s*.67;
    }
    bend*=inversesqrt(max(1.,dot(bend,bend)*1.47));
    p+=rib*(.016*plant.z*torsion);
    vec2 off=p.xz-root;
    p.xz+=p.y*bend;
    p.y-=max(-.069,dot(off+.5*restPoint.y*bend,bend))+p.y*s*(.157*impulse+.485*max(0.,wake.z)+.212*min(0.,wake.z));
    p.y-=p.y*s*s*(.023*uSky.z+(.041+.026*broad)*strike);
    vec2 shaded=p.xz+slope*p.y;
    vec2 rest=restPoint.xz+slope*restPoint.y;
    // Follow the local canopy so wind displaces nearby cast shadows only
    // by the difference between the lower and upper leaves' deflections.
    vec2 shift=(rest-shaded)*.48*(1.-s)-vec2(1.,.41)*lean*.056*(1.-s);
    vSun=vec3(rest+shift,restPoint.y);
    float dogDepth=uDog.y;
    float perspective=(uDog.x-cameraPosition.x)/(dogDepth-cameraPosition.z);
    float base=root.x-uDog.x-perspective*(root.y-dogDepth);
    vec2 rotate=bend*(1.+.69*s);
    float shelter=0.,deflection=.89*wake.z;
    float flex=.48*abs(wake.z)+impulse;
    float tipOffset=p.x-uDog.x-perspective*(p.z-dogDepth);
    // Outside both the root and tip opening, wind and the spring field
    // are the complete movement. Skip the retriever contact calculation.
    if((uDog.z>0. || uDog.w!=0. || uRoute.y>0. || uBird.z>0.)
          && (abs(base)<.70 || tipOffset*tipOffset<.244*(1.+perspective*perspective))){
      float ahead=root.y-dogDepth;
      float carrying=uRoute.y;
      // A running dog is a local disturbance. Stems farther toward the lens
      // still hide him as he disappears into the back of the bank.
      float nearDog=smoothstep(-.432,.064,ahead)*(1.-smoothstep(.6,1.245,ahead));
      vec2 right=uChest.xy,forward=vec2(-right.y,right.x);
      vec2 foot=root-uDog.xy;
      float flank=dot(foot,right)+.041-uChest.z;
      float front=dot(foot,forward);
      float reach=nearDog*(1.-smoothstep(.143+.049*carrying,.409+.087*carrying,abs(flank)));
      float toward=flank*inversesqrt(.0087+flank*flank);
      float contact=smoothstep(.025,.79,s)*uDog.z*reach*(1.-.88*rim);
      float bow=1.-.87*smoothstep(.086,.378,front);
      float press=contact*(.228-.077*abs(toward)+.047*carrying)*bow;
      float spread=contact*(.038+.081*bow+.041*carrying);
      float rebound=uDog.w*reach*s*s*(1.-.78*rim);
      vec2 displacement=right*(toward*spread+contact*(seed-.5)*.112*s*s)
                        +forward*press;
      displacement+=(right*(toward+.54*flutter)+forward*.81)*rebound;
      p.xz+=displacement;
      p.y-=s*(.078*press+.046*spread);
      // Deflect the rear stems around the inclined saddle. In front the
      // leaves follow the curved bib before they fall away to either side.
      vec2 delta=p.xz-uDog.xy;
      vec2 body=vec2(dot(delta,right)-uChest.z,dot(delta,forward));
      float shoulder=1.-smoothstep(.086,.222,abs(body.x+.087));
      float under=shoulder*uDog.z*smoothstep(.08,.67,s)
          *smoothstep(-.53,-.348,body.y)*(1.-smoothstep(-.14,.03,body.y));
      p.y-=under*max(0.,p.y-.33-.12*uChest.w);
      p.xz-=forward*(under*.043);
      float bib=1.-smoothstep(.037,.161,abs(body.x+.031));
      float push=uDog.z*bib*smoothstep(.13,.58,s)*smoothstep(-.161,.027,body.y);
      float bendOut=push*max(0.,.092-body.y);
      p.xz+=forward*bendOut;
      // An oblique crossing of stems hides the bottom of the coat. Its
      // outer leaves rise higher than the centre, below the hanging bill.
      float proximity=1.-smoothstep(.176,.445,abs(base+.036));
      float fringe=uDog.z*rim*proximity*s*s*smoothstep(.17,.491,ahead);
      float lap=(.025+.018*carrying+.019*uBird.y)*fringe;
      p.xz+=right*(lap*(.69-1.31*toward+uRoute.z*.49));
      p.y+=lap*(.67+.54*seed);
      float part=0.,lower=0.;
      vec2 curlOut=vec2(0.);
      if(ahead>-.65&&ahead<1.9&&s>.0){
        vec3 folded=drape(seed,s,root,bend/(.053+.947*s),displacement/(.32+.68*s),perspective,base);
        p.xz+=right*folded.x+forward*folded.z;
        p.y+=folded.y;
        lower=-folded.y;
        part=sat(lower*6.);
        curlOut=right*folded.x+forward*folded.z;
        vec3 muzzle=brushMuzzle(p,perspective,s,seed);
        p+=muzzle;
        curlOut+=muzzle.xz;
        if(carrying>.001){
          vec3 slip=brushBill(p,perspective,seed,root);
          p+=slip;
          curlOut+=slip.xz;
        }
      }
      p.y-=.121*uBird.z*max(nearDog,.66*rim)*s*(1.-smoothstep(.10,.37,abs(base)));
      vec3 coat=vec3(body.x+.049,p.y-.423-uChest.w,body.y+.079)*vec3(1.,.71,.982);
      shelter=uDog.z*(1.-smoothstep(.135,.344,length(coat)));
      deflection+=.53*part+.59*contact+.39*shelter;
      flex+=.74*under+.82*press+lower;
      rotate+=displacement*1.86+forward*(1.89*bendOut+.69*lower)+curlOut*1.14;
      vSun.xy+=(p.xz+slope*p.y-shaded)*(.36-.18*sat(flex));
    }
    vSun.z+=(.51-.41*sat(flex))*(p.y-restPoint.y)*(1.-.68*uStorm.y);
    vNormal=rib-across.xyz*torsion+vec3(rib.y*rotate.x,-dot(rib.xz,rotate),rib.y*rotate.y);
    vSide=across.xyz+rib*torsion+vec3(across.y*rotate.x,-dot(across.xz,rotate),across.y*rotate.y);
    vStyle=habit;
    if(node>0.)vStyle.w=.27;
    vStyle.y*=1.39434;
    vLeaf=vec4(plant.zw,deflection,sat(across.w-.28*wake.z));
    float crushed=smoothstep(.094,.872,wake.z);
    vCanopy.x=(1.-.52*shelter)*(1.-.35*crushed);
    vCanopy.w=1.;
    if(uDog.z>.001){
      // Keep the shadow attached as the light crosses behind the bank.
      // The broad penumbra is well resolved by the blade vertices.
      vec3 ray=p-vec3(uDog.x+uChest.z,uHead+.057,dogDepth+.092);
      float along=dot(ray,L);
      float cover=(1.-smoothstep(-.067,.078,along))
                 *(1.-smoothstep(.106,.225-.072*min(0.,along),length(ray-L*along)));
      vCanopy.w-=.921*uDog.z*cover;
    }
    vCanopy.y=(sat(-2.31*wake.z+.43*abs(wake.w))+.126*crushed)*s;
    // Petioles stay below the blade. Store the position of its base for
    // the venation, shared across both sides of the centre fold.
    vCanopy.z=node>0. ? .03:broad*(.348+.096*seed);
    #ifdef BEAD
      if(uSky.z>.12 && uTime-uLastShed<2.31){
        vec2 eventAt=texture2D(uShed,(mix(root,position.xz,.31*s)+uWakeUV.xy)*uWakeUV.zw).rg;
        float since=uTime-eventAt.y;
        float loss=smoothstep(.0,.088,uTime-eventAt.x)
          *(1.-smoothstep(.124,1.23+.44*seed+.61*(1.-uSky.w),since));
        // Newly arrived drops replenish the film even before the rain ends.
        float newWater=(flow.w!=0. && dropAge<since)?force:0.;
        radius*=1.-loss*(.56+.43*seed)*(1.-.95*newWater)*smoothstep(.12,.59,uSky.z);
      }
      p+=drift;
      p+=normalize(cameraPosition-p)*radius*.91;
    #endif
    vWorld=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    #ifdef BEAD
      float diameter=max(.01,radius*uViewportHeight*projectionMatrix[1][1]/gl_Position.w);
      gl_PointSize=clamp(diameter*(1.+.18*rolling+.37*airborne+.21*smoothstep(1.7,4.2,diameter))+1.77,2.,32.);
      vDew=vec4(diameter,gl_PointSize,rolling,airborne);
    #endif
  }
`;
const bladeFS = /* glsl */`
  ${common}
  ${bladeAttrs}
  ${visibility}
  void main() {
    float x=clamp(vLeaf.x,-1.,1.), s=sat(vLeaf.y);
    float seed=vStyle.z;
    vec4 ink=texture2D(uPaper,vec2(x*.144+seed*5.,s*.86+seed*.75));
    float strand=ink.r-.5;
    vec4 cell=texture2D(uPaper,vec2(x*.048+seed*3.,s*.47+seed*.75));
    float fibre=cell.r-.5;
    float a=abs(x);
    // Average the fold and wax highlights over the pixel footprint.
    // Thin slivers scatter their peak energy over a wider angle.
    float footprint=max(fwidth(vLeaf.x),.016);
    float width=min(.4,footprint);
    float detail=1.-smoothstep(.206,1.121,footprint);
    float seam=1.-smoothstep(.015,.056+width*.6,a);
    float edge=smoothstep(.953-width*.8,.994,a);
    float secondary=1.-smoothstep(.014,.053+width*.56,abs(a-.41-.08*seed));
    float striation=.25+.84*seed+.61*fibre+.42*(cell.b-.5);
    float foldWidth=min(1.55,footprint);
    float hinge=2.*smoothstep(-.607*foldWidth,.607*foldWidth,x)-1.;
    float roll=hinge*(vStyle.w*(1.31-.631*a)+.365*a*a*a-.068*secondary)
      -.495*strand-.338*fibre+.087*(cell.b-.5);
    float herb=step(.021,vCanopy.z),vein=0.;
    if(herb>.5) {
      // Pairs of secondary veins fork alternately off the raised rib and
      // sweep towards the tip. Suppress fine veins on subpixel leaves.
      float blade=sat((s-vCanopy.z)/(1.-vCanopy.z));
      float fork=blade*(6.9+seed)-(.748+.178*seed)*a-.337*a*a+.207*x+.217*cell.b;
      float diffuse=1.-smoothstep(.023,.103+.41*width,abs(fract(fork)-.5));
      vein=diffuse*detail*(1.-.78*a*a)*smoothstep(.023,.21,blade);
      roll=.72*roll+hinge*(.079*vein-.124*seam+.02*(ink.g-.5));
    }
    vec3 N=normalize(vNormal-vSide*roll);
    vec3 V=normalize(cameraPosition-vWorld);
    N*=dot(V,N)<0.?-1.:1.;
    float ndl=dot(N,L);
    float direct=sunlight(vSun,ndl)*vCanopy.w;
    float upper=sat((vWorld.y+.064)*1.16);
    float canopy=sat(.38*s+.84*upper);
    // Dry old sheaths fill the near lip. Across the hollow the younger
    // leaves are waxier, with a broad wash of reflected sky on their backs.
    float lip=1.-smoothstep(3.36,4.58,-vWorld.z);
    float distant=smoothstep(4.34,6.21,-vWorld.z);
    float ambient=.053+.043*canopy+.124*vLeaf.w+.045*distant;
    ambient*=1.-.29*sat(vLeaf.z);
    float bleaching=.124*distant+.045*upper;
    float tint=abs(vStyle.x);
    vec3 green=mix(vec3(.036,.103,.045),vec3(.219,.336,.124),sat(tint*.873+bleaching));
    green=mix(green,mix(vec3(.024,.074,.045),vec3(.144,.267,.064),tint),herb);
    vec3 straw=mix(vec3(.196,.093,.024),vec3(.494,.369,.098),tint);
    float dry=smoothstep(.86,1.07,s+vStyle.y+.33*(ink.b-.5)+.24*(cell.b-.5));
    float stem=1.-smoothstep(.037,.445,s);
    vec3 leaf=mix(green,straw,dry);
    leaf=mix(leaf,vec3(.244,.127,.041),.47*stem);
    leaf*=max(.47,.94+(.61*strand+.66*fibre)*(1.-.43*herb)+.62*(ink.b-.5)+.31*(cell.g-.5)+.08*s);
    leaf*=1.+striation*(.26*seam+.283*edge+.132*secondary*(1.-herb));
    leaf+=vec3(.173,.145,.044)*(vein*.63+herb*(.42*edge+.78*seam));
    float scar=cell.a*(.72+.69*seed);
    leaf=mix(leaf,vec3(.42,.24,.038),smoothstep(.05,.39,scar)*.76);
    leaf*=1.-.89*smoothstep(.27,.55,scar);
    leaf*=1.-uSky.z*vec3(.228,.191,.16);
    vec3 sky=ambient*mix(vec3(.75,.63,.46),vec3(.96,1.05,1.1),.5+.5*N.y);
    float transmitted=max(0.,-ndl);
    float cosine=max(0.,ndl);
    // The folded core is optically thicker than the curling margins.
    // Split the transmitted light into a diffuse wash and the thin rim.
    float rimLight=(.23+.35*a*a+.41*edge+.16*s)*(.73+.46*cell.b);
    vec3 sun=vec3(1.477,1.605,1.538)*(.008+pow(cosine,1.44))
       +vec3(.769,.906,.591)*pow(transmitted,1.16)*(1.-.221*dry);
    sun+=vec3(.389,.447,.254)*rimLight*transmitted*(1.-.36*herb);
    vec3 halfAngle=normalize(L+V);
    float nh=max(0.,dot(N,halfAngle));
    float sheen=.45+.55*detail;
    float gloss=.057*pow(nh,7.)+.104*sheen*pow(nh,28.*sheen);
    float grazing=pow(sat(1.-abs(dot(N,V))),3.);
    float wax=(.001+.021*direct)*grazing;
    vec3 midrib=normalize(cross(vNormal,vSide));
    float glint=pow(sat(1.-2.17*abs(dot(midrib,halfAngle))),6.)*sat(ndl*3.5);
    float sparkle=direct*(gloss+striation*(.066*edge+.047*seam+.011*secondary)*(.35+.65*detail)
                           +glint*(.021+.063*edge)*(.52+.48*detail))+wax;
    sparkle+=.014*direct*(1.-detail)*(.57+.43*sat(ndl));
    sparkle*=1.-.95*smoothstep(.17,.47,scar);
    // Lower combs of bent, older foliage shadow their own stems.
    float relativeHeight=vWorld.y-.014*(vWorld.z+4.15)+.068*(tint-.5)+.078*(seed-.5);
    float exposure=smoothstep(.238,.517,relativeHeight+.177*(ink.b-.5));
    float low=smoothstep(.308,.531,relativeHeight+.043*(cell.b-.5));
    // Grass seen toward the sun reflects a broader stripe of skylight.
    // Let the waxy ridges catch low slivers of light below the canopy.
    float sunward=smoothstep(-.141,.157,V.x);
    float fieldLight=mix(mix(.474,.723,sunward),mix(.963,1.171,sunward),low);
    vec3 color=leaf*(uSkyTint*sky*mix(.811,1.04,sunward)+uSunTint*sun*direct)*fieldLight;
    color*=mix(vec3(.298,.235,.188),vec3(1.037),exposure)*(.93+.14*vLeaf.w);
    color+=uSunTint*sparkle*vec3(1.,.985,.864)*mix(.269,1.06,exposure);
    color+=uSunTint*vec3(.228,.206,.133)*direct*(1.-low)*sheen*pow(nh,47.*sheen);
    color*=mix(vec3(.99,.925,.689),vec3(1.),low);
    color*=mix(vec3(1.),mix(vec3(.522,.44,.358),vec3(.868,.762,.64),low),lip);
    // Worn outer sheaths and torn edges transmit warm sunlight in narrow
    // slivers, even where the waxy front of the leaf is in shade.
    vec3 through=mix(vec3(.091,.123,.071),vec3(.257,.153,.035),dry);
    float split=(.48*rimLight+.17*vein+.13*seam)*(.62+.38*detail);
    color+=uSunTint*through*split*direct*(.34+.86*transmitted)*(.41+.59*exposure);
    // A thin film darkens the pigment. Its clear surface reflects both a
    // sharp solar highlight and a broad sliver of the cool sky.
    if(uSky.z>.001){
      float thickness=uSky.z*(.68+.31*smoothstep(.19,.81,cell.b+.23*(ink.b-.5)));
      float wet=thickness*(.43+.57*exposure);
      float skyAngle=sat(.45+.59*(2.*N.y*abs(dot(N,V))-V.y));
      float band=skyAngle*skyAngle;
      band*=band*band;
      // Water gathers in the centre fold and along the shallow veins.
      // Only the part reflecting open sky picks up a pale wet streak.
      float runnel=detail*sat(.87*seam+.37*vein+.41*edge)*smoothstep(.21,.67,s);
      float clouds=(.013+.078*band+.161*grazing+uSky.y*(.027*band+.054*grazing))*(.39+.61*vLeaf.w);
      vec3 coat=uSkyTint*mix(vec3(.274,.338,.293),vec3(.519,.754,.971),skyAngle)*clouds;
      coat+=uSunTint*direct*(.776*sheen*pow(nh,92.*sheen)+.076*glint*(.27+.73*detail));
      coat+=uSkyTint*uSky.y*(.024*glint+.026*edge*skyAngle*detail);
      coat+=uSkyTint*vec3(.049,.068,.089)*runnel*(.59*band+.41*grazing);
      color+=wet*coat;
    }
    if(uStorm.y>.001){
      // Thin margins transmit low light even when the waxy upper
      // surface is facing away. Leave the central fold translucent too.
      float warm=uStorm.y*uSky.x*direct*(.29+.71*exposure);
      float fringe=.019+.163*edge+.053*secondary+.061*vein;
      color+=vec3(1.,.471,.105)*warm*fringe*(.43+.93*transmitted);
      color+=vec3(.141,.089,.013)*warm*transmitted*(.32+.68*s)*(1.-.49*scar);
      float scatter=uStorm.y*uSky.x*(1.-.73*direct)*(.17+.83*exposure);
      scatter*=(.33+.67*sat(.39+.76*N.y))*(.47+.53*vLeaf.w);
      color+=vec3(.47,.319,.156)*scatter*(leaf+.09*edge+.03*secondary);
    }
    // A little reflected soil light in the understorey, and cooler
    // skylight scattered through the upper stems at the field edge.
    color+=(1.-exposure)*leaf*vec3(.069,.045,.024)*uSkyTint;
    color+=herb*leaf*vec3(.045,.063,.049)*(.53+.47*upper)*uSkyTint;
    color=mix(color,vec3(.131,.184,.154)*uSkyTint,(.033+.098*upper)*distant);
    color*=vCanopy.x;
    color+=vCanopy.y*vec3(.112,.139,.069)*(.48*uSkyTint+.52*uSunTint*direct);
    color+=mix(vec3(.009,.005,.003),vec3(.002,.003,.001),low);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`;

const bankVS = /* glsl */`
  ${common}
  void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    vWorld=p.xyz;
    vSun=vec3(p.xz+slope*p.y,p.y);
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`;
const bankFS = /* glsl */`
  ${common}
  ${visibility}
  ${bankPigment}
  uniform float uTime;
  uniform float uWind;
  void main(){
    vec4 duff=texture2D(uPaper,vWorld.xz*vec2(.42,.87));
    vec4 sand=texture2D(uPaper,vWorld.xz*vec2(1.7,2.3));
    float d=.53+.29*duff.b+.73*(sand.b-.5)+.41*sand.g;
    float drift=uWind*(.022+.021*sin(1.67*vWorld.x-.87*vWorld.z-2.49*uTime));
    float light=sunlight(vSun-vec3(drift,drift*.42,0.),.7);
    vec3 clay=mix(vec3(.112,.064,.024),vec3(.316,.181,.073),duff.b)*d;
    vec3 loam=clay*(.168*uSkyTint+.613*light*uSunTint)*(1.-.38*uSky.z)+vec3(.007,.005,.004);
    if(vWorld.z< -3.68){
      vec3 soil=commonSoil(vWorld,uSky.z,uStorm.y,uSky.x,uSky.y,uStorm.z);
      float exposed=smoothstep(3.68,4.93,-vWorld.z);
      loam=mix(loam,soil,exposed);
    }
    gl_FragColor=vec4(loam,1.);
    #include <colorspace_fragment>
  }
`;

// x and z are world metres, time is in seconds. A brief impact uses
// disturb(). A continuous gesture supplies brush() with the x displacement
// since its previous sample. rainAnchors keeps secondary spray on the same
// moving leaves without copying the geometry or reading it back from the GPU.
export function createReeds() {
  const group=new THREE.Group();
  group.name='Reed bank';
  const shadows=sunHeights(), late=sunHeights(true), rng=randomStream(3219814), wake=createReedWake();
  const uniforms={
    L:{value:new THREE.Vector3(-.73,.74,-.31).normalize()},
    uSky:{value:new THREE.Vector4(1,0,0,0)},uStorm:{value:new THREE.Vector4(0,0,0,0)},
    uTime:{value:0},uWind:{value:.55},uDog:{value:new THREE.Vector4(0,-4.05,0,0)},
    uSunTint:{value:new THREE.Vector3(1,1,1)},uSkyTint:{value:new THREE.Vector3(1,1,1)},
    uHeight:{value:shadows.texture},uLateHeight:{value:late.texture},uPaper:{value:tissue()},
    uShed:{value:wake.release},uLastShed:{value:-10},
    uMoving:{value:0},uBrush:{value:0},uWake:{value:wake.texture},uWakeUV:{value:wake.uv},
    uRoute:{value:new THREE.Vector4(0,0,0,.136)},uHead:{value:.58},uBird:{value:new THREE.Vector4(1,0,0,0)},
    uChest:{value:new THREE.Vector4(1,0,0,0)},uBill:{value:new THREE.Vector3(.204,.388,.281)},
    uPulses:{value:0},uHits:{value:Array.from({length:5},()=>new THREE.Vector4())}
  };
  const leaves = new THREE.ShaderMaterial({
    uniforms, vertexShader:bladeVS, fragmentShader:bladeFS, side:THREE.DoubleSide
  });
  const ground=new THREE.Mesh(bankside(),new THREE.ShaderMaterial({
    uniforms, vertexShader:bankVS, fragmentShader:bankFS
  }));
  ground.name='Ochre soil';
  ground.renderOrder=15;
  group.add(ground);
  const rows=courses.map((spec,i)=>{
    const row=bankRow(i,spec,rng);
    shadows.bake(row.g);
    late.bake(row.g);
    const mesh=new THREE.Mesh(row.g,leaves);
    mesh.renderOrder=1+spec[0];
    mesh.name='Sedge '+(i+1);
    group.add(mesh);
    return row;
  });
  uniforms.uMidribs={value:midribs(rows)};
  for(const row of rows) shadows.occlusion(row.g);
  const span={frame:-1,min:-Infinity,max:Infinity};
  group.add(createDew(rows,uniforms,bladeVS,common,bladeAttrs,visibility,span));
  let lastAspect=0, lastTime=-1, spread=0, velocity=0, wideUntil=-1;
  let viewEdge=2.35*tanY;
  function brush(x,z,dx,power) {
    if(!wake.brush(x,z,dx,power))return false;
    if(Math.abs(x)+.82>viewEdge*(-z-.34)) wideUntil=lastTime+.53;
    return true;
  }
  const impacts=[];
  const view=createReedView(rows,group,uniforms,wake,impacts,span);
  function disturb(x,z,power=1) {
    if(!Number.isFinite(x+z+power) || power<=0) return;
    if(uniforms.uSky.value.z>.12)wake.shed(x,z,clamp(power),lastTime);
    if(impacts.length>=uniforms.uHits.value.length) impacts.shift();
    impacts.push({x,z,power:clamp(power),age:0});
  }
  function updateImpacts(dt) {
    let active=0;
    for(const hit of impacts) {
      hit.age+=Math.max(0,dt||0);
      if(hit.age>=.67) continue;
      const a=hit.age, phase=20*(a-.067);
      const gain=hit.power*smooth(a/.068)*Math.exp(-6.8*Math.max(0,a-.067))
                  *(1-smooth((a-.47)/.20));
      uniforms.uHits.value[active].set(hit.x,hit.z,gain*Math.cos(phase),gain*Math.sin(phase));
      impacts[active++]=hit;
    }
    impacts.length=active;
    uniforms.uPulses.value=active;
  }
  function update(t,dt,{dogX=0,dogZ=-4.05,rise=0,wind=.55,aspect=2.35,
                       carry=0,run=0,stride=0,vel=0,side=1,proud=0,turn=0,shoulder=0,
                       shake=-1,snort,weather,heldBird,eye}={}) {
    uniforms.uTime.value=t;
    uniforms.uWind.value=wind;
    const cloud=clamp(weather?.overcast??0),gold=clamp(weather?.gold??0);
    uniforms.uSky.value.set(clamp(weather?.sun??(1-.79*cloud)),cloud,
      clamp(weather?.wet??0),clamp(weather?.rain??0));
    uniforms.uStorm.value.set(clamp(weather?.squall??0),gold,
      clamp(weather?.flash??0),clamp(weather?.sunbreak??0));
    if(Number.isFinite(weather?.sunX+weather?.sunY+weather?.sunZ)){
      uniforms.L.value.set(weather.sunX,weather.sunY,weather.sunZ).normalize();
    } else {
      uniforms.L.value.set(-.73-.05*gold,.74-.624*gold,-.31-.305*gold).normalize();
    }
    const sun=uniforms.uSky.value.x,flash=uniforms.uStorm.value.z,breaks=uniforms.uStorm.value.w;
    uniforms.uSunTint.value.set(
      sun*(1+.614*gold-.132*cloud+.135*breaks)+.023*cloud*cloud+.226*flash,
      sun*(1-.068*gold+.058*breaks)+.034*cloud*cloud+.291*flash,
      sun*(1-.516*gold+.136*cloud)+.054*cloud*cloud+.422*flash);
    uniforms.uSkyTint.value.set(
      1+.219*cloud-.101*gold+.253*flash,
      1+.41*cloud-.128*gold+.372*flash,
      1+.656*cloud+.023*gold+.593*flash);
    // The muzzle imposes a hard lower bound on the opening. On release,
    // the stems trail behind him and then settle as a damped spring.
    const moving=clamp(run), carrying=clamp(carry);
    const desired=smooth(rise*1.36)*(1-.28*moving);
    const muzzle=carrying*smooth((rise-.21)/.55);
    const opening=.502-.036*muzzle-.204*clamp(1-rise)+.204*Math.max(0,rise-1);
    const yaw=Math.atan2(-dogX,-dogZ)+turn;
    const wring=shake>0 && shake<1 ? smooth((shake-.166)/.117)*smooth((.929-shake)/.325)
        *Math.sin(TAU*(3.86*shake-.37*shake*shake)-2.28) : 0;
    const sway=moving*Math.sin(stride)+.84*wring+.15*Math.sin(3.31*t+.47*Math.sin(t*1.93));
    uniforms.uChest.value.set(Math.cos(yaw),-Math.sin(yaw),.023*sway+shoulder,.57*(rise-1));
    uniforms.uRoute.value.set(moving,muzzle,sway,opening);
    // The bill sinks twice, first on the last rising stride, then as the
    // animal dips its muzzle to dislodge a little down. The grass follows
    // the broader, slower envelope so the tips never snap open in one frame.
    const tuck=Number.isFinite(snort)
      ? smooth((snort+.423)/.26)*smooth((.158-snort)/.181)
      : 1-smooth((proud-.609)/.236);
    const dip=Math.max(tuck,.72*smooth((vel-.08)*.542)*smooth((1.163-rise)/.191));
    uniforms.uBird.value.set(side<0 ? -1:1,clamp(proud),
      smooth((vel-.41)*.281)*carrying*(1-smooth((rise-.606)*2.52)),dip);
    // The weight of a returning bird swings its bill through a wider arc
    // than the dog's head. Cast the actual joint through the moving eye,
    // then let every leaf along that line wrap below it at its own depth.
    const bill=uniforms.uBill.value,tip=heldBird?.userData?.billTip;
    if(eye&&heldBird?.visible&&tip&&carrying>.008&&eye.z-tip.z>.25){
      const k=(dogZ-eye.z)/(tip.z-eye.z);
      const slope=(dogX-eye.x)/(dogZ-eye.z);
      const x=(eye.x+(tip.x-eye.x)*k-dogX)/Math.sqrt(1+slope*slope);
      const ahead=(tip.z-dogZ+slope*(tip.x-dogX))/Math.sqrt(1+slope*slope);
      bill.set(x*(side<0?-1:1),eye.y+(tip.y-eye.y)*k-.012,ahead);
    } else {
      bill.set(.204+.029*clamp(proud)-.029*dip,.388-.085*dip+.033*clamp(proud),.281);
    }
    uniforms.uHead.value=.58+.57*(rise-1);
    uniforms.uMoving.value=wake.advance(t,dt,dogX,dogZ,moving,stride,vel,carrying,rise,uniforms.uSky.value.z) ? 1 : 0;
    uniforms.uLastShed.value=wake.lastRelease;
    uniforms.uBrush.value=wake.brushed;
    if(lastTime<0 || t<lastTime || t-lastTime>.16 || !dt) {
      spread=desired;
      velocity=0;
    } else if(t>lastTime) {
      const h=Math.min(.067,dt), loss=Math.exp(-9*h);
      const c=Math.cos(17*h), a=Math.sin(17*h)/17, delta=spread-desired;
      spread=desired+loss*(delta*c+(velocity+9*delta)*a);
      velocity=loss*(velocity*c-(370*delta+9*velocity)*a);
    }
    if(t<lastTime){ impacts.length=0; wideUntil=-1; }
    updateImpacts(dt);
    lastTime=t;
    const rebound=.049*(spread-desired)-.0032*velocity;
    uniforms.uDog.value.set(dogX,dogZ,clamp(Math.max(desired,spread)),rebound);
    // Only a contact near the edge can send offscreen reeds into view.
    // Hold that margin until the nearest springs have settled.
    const edge=viewEdge=aspect*tanY;
    if(uniforms.uMoving.value && Math.abs(dogX)+1.14>edge*(-dogZ-.28)) wideUntil=t+.46;
    let wide=wideUntil>=t;
    for(let i=0;!wide && i<impacts.length;i++){
      const hit=impacts[i];
      wide=Math.abs(hit.x)+.91>edge*(-hit.z-.38);
    }
    const coverage=aspect+(wide ? .51 : 0);
    if (coverage!==lastAspect) {
      lastAspect=coverage;
      view(coverage);
    }
  }
  const rainAnchors={rows,uniforms,vertexShader:bladeVS};
  return {group,update,disturb,brush,rainAnchors};
}
