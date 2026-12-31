import * as THREE from 'three';
import {coatChannels,flattenHairs,lightFur,lightNose,createDogWeather} from './dogRain.js';
import {bindBite,cupMandible,gripAngle,articulate,jawImprint} from './dogFace.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Birch, a tricolour scent hound. All dimensions below are in the same sculpting
// space. The body is offset to one side behind the shoulders of the crouching dog.
const PI = Math.PI, TAU = PI * 2, S = 0.001307;
const { sin, cos, sqrt, abs, exp, max, min, pow, floor } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a,b,t) => [lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const scale = (a,t) => [a[0]*t,a[1]*t,a[2]*t];
const sq = (a) => a*a;
const gauss = (x,y=0) => exp(-x*x-y*y);
const sat = (a,b,x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t) };
const spow = (x,p) => Math.sign(x)*pow(abs(x),p);
const add = (parent, child, name) => { child.name=name; parent.add(child); return child };
function node(parent,name,x=0,y=0,z=0){
  const g=add(parent,new THREE.Group(),name);
  g.position.set(x,y,z);
  return g;
}
function rng(seed=72983){
  return () => { seed = (Math.imul(1664525,seed)+1013904223)>>>0; return seed / 4294967296 };
}
// Smooth loft through asymmetrically placed cross-sections.
let previousRows,previousT,previousSection;
function loft(rows, t) {
  // A whole ring shares its section during tessellation.
  if(previousRows===rows&&previousT===t)return previousSection;
  const last = rows.length-1, p=clamp(t)*last, i=min(last-1,floor(p)), u=p-i;
  const a = rows[max(i-1,0)], b = rows[i], c=rows[i+1], d=rows[min(last,i+2)];
  const h1 = .5*u*(1-u)*(1-u), h2=.5*u*u*(u-1), w=u*u*(3-2*u);
  previousRows=rows;previousT=t;
  previousSection=b.map((v,j)=>lerp(v,c[j],w)+h1*(c[j]-a[j])+h2*(d[j]-v));
  return previousSection;
}
function fibres(random) {
  // A seamless field of overlapping short guard hairs. Mip filtering keeps
  // the markings readable when the entire dog fits in a hundred pixels.
  const n=256, pix=new Float32Array(n*n), data=new Uint8Array(n*n*4);
  for(let i=0;i<pix.length;i++) pix[i]=.775+(random()-.5)*.16;
  for(let i=0;i<9700;i++) {
    const x=random()*n, y=random()*n;
    const clump=i<1920;
    const h=clump?10+random()*26:4+random()*18;
    const radius=clump?1.3+random()*2.2:1.27;
    const dx=(random()-.5)*.59, k=(random()-.5)*.027;
    const a=(random()-.51)*(clump?.46:.38);
    for(let j=0;j<h;j++){
      const u=j/h, f=x+j*(dx+k*(j-h)), l=floor(f);
      const row=(floor(y+j)&255)*n, w=a*sin(PI*u);
      for(let m=-3;m<=4;m++) pix[row+((l+m)&255)] += w*sat(radius,0,abs(l+m-f));
    }
  }
  for(let i=0;i<pix.length;i++){
    const lum=clamp(pix[i],.13,1)*255;
    data.set([lum,lum,lum,255],i*4);
  }
  coatChannels(data,n);
  const tex = new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  tex.name='Birch • guard hair';
  return tex;
}
// Wet, pebbled surface of the nose. Each cell is slightly raised in the centre.
function noseGrain(random) {
  const size=192,cells=16,data=new Uint8Array(size*size*4);
  const points=Array.from({length:cells*cells},()=>[
    random()*.79+.095,random()*.79+.095,.11+random()*.87
  ]);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const du=x*TAU/size,dv=y*TAU/size;
    const u=x*cells/size+.169*sin(3*dv)+.061*cos(4*du+11*dv);
    const v=y*cells/size+.127*cos(4*du)+.049*sin(5*dv-11*du);
    const ix=floor(u),iy=floor(v);
    let a=9,b=9,seed=.5;
    for(let j=iy-1;j<=iy+1;j++)for(let i=ix-1;i<=ix+1;i++) {
      const pt=points[(i&15)+(j&15)*cells],d=sq(pt[0]+i-u)+sq(pt[1]+j-v);
      if(d<a){b=a;a=d;seed=pt[2]}else if(d<b)b=d;
    }
    const seam=sqrt(b)-sqrt(a);
    const cap=.225*sat(.012,.123,seam)+.158*sat(.07,.32,seam)+.247*exp(-a*4.7);
    const k=255*clamp(.269+cap+.123*seed+(random()-.47)*.111);
    data.set([k,k,k,255*seed],(y*size+x)*4);
  }
  const tex = new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  tex.name='Birch • nose grain';
  return tex;
}

function sculptor(scatter, coat) {
  // Coordinates returned by a surface are position, linear tint and coat UV.
  // The seam of a closed loft shares normals, even when the UV wraps.
  function surface(parent,name,nu,nv,point,material=coat,reverse=false,closed=true) {
    const rows=nu+1, count=rows*(nv+1);
    const xyz=new Float32Array(count*3), rgba=new Float32Array(count*3);
    const uv=new Float32Array(count*2), tris=new Uint16Array(nu*nv*6);
    let i=0, it=0;
    for(let v=0;v<=nv;v++) for(let u=0;u<=nu;u++,i++){
      const [x,y,z,c,s,t]=point(u/nu,v/nv,u,v);
      xyz.set([x,y,z],3*i); rgba.set(c,3*i); uv.set([s??u/nu,t??v/nv],2*i);
      if(u===nu || v===nv) continue;
      const b=i+1,d=i+rows,e=d+1;
      tris.set(reverse?[i,d,b,b,d,e]:[i,b,d,b,e,d],it);
      it+=6;
    }
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.BufferAttribute(xyz,3));
    geom.setAttribute('color',new THREE.BufferAttribute(rgba,3));
    geom.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geom.setIndex(new THREE.BufferAttribute(tris,1));
    geom.computeVertexNormals();
    if(closed) {
      const normal=geom.attributes.normal, a=V(), b=V();
      for(let j=0;j<=nv;j++){
        const ix=j*rows, end=ix+nu;
        a.fromBufferAttribute(normal,ix).add(b.fromBufferAttribute(normal,end)).normalize();
        normal.setXYZ(ix,a.x,a.y,a.z);
        normal.setXYZ(end,a.x,a.y,a.z);
      }
    }
    const mesh=add(parent,new THREE.Mesh(geom,material),name);
    mesh.userData.surfaceColumns=rows;
    mesh.castShadow=true;mesh.receiveShadow=true;
    return mesh;
  }
  const hairs=new Map();
  // Position individual guard hairs using triangle area so the density stays
  // even across the bridge of the nose and the sharply folded outer ear.
  function fur(mesh,count,flow,variation=.46,weight=null,random=scatter) {
    const geom=mesh.geometry, ix=geom.index.array, n=ix.length/3;
    const {position, normal, color}=geom.attributes;
    const a=V(),b=V(),c=V(),p=V(),N=V(),C=V(),w=V(),vel=V();
    const area=new Float32Array(n);
    let total=0;
    for (let i=0;i<n;i++){
      a.fromBufferAttribute(position,ix[3*i]);
      b.fromBufferAttribute(position,ix[3*i+1]).sub(a);
      c.fromBufferAttribute(position,ix[3*i+2]).sub(a);
      total+=b.cross(c).length()*(weight?weight(a.x,a.y,a.z,ix[3*i]):1); area[i]=total;
    }
    const owner=mesh.parent.name.endsWith(' eye')?mesh.parent.parent:mesh.parent;
    let batch=hairs.get(owner);
    if(!batch){batch={pos:[],nor:[],col:[],lashes:[]};hairs.set(owner,batch)}
    const {pos,nor,col,lashes}=batch;
    const blink=geom.attributes.lidClosed,travel=V();
    let i=0;
    for(let j=0;j<count;j++){
      const r=total*(j+random())/count;
      while(area[i]<r && i<n-1) i++;
      const ia=ix[3*i],ib=ix[3*i+1],ic=ix[3*i+2];
      const u=sqrt(random()), v=random();
      const interpolate=(dest,attr)=>dest.fromBufferAttribute(attr,ia).multiplyScalar(1-u)
        .addScaledVector(b.fromBufferAttribute(attr,ib),u*(1-v))
        .addScaledVector(c.fromBufferAttribute(attr,ic),u*v);
      interpolate(p,position);
      interpolate(N,normal).normalize();
      interpolate(C,color);
      const [x,y,z,len,wide=.49,fluff=.26]=flow(p.x,p.y,p.z,ia);
      if(!len)continue;
      if(blink){
        interpolate(travel,blink);
        lashes.push(pos.length/3,travel.x,travel.y,travel.z);
      }
      vel.set(x+(random()-.5)*.52,y+(random()-.5)*.39,z+(random()-.5)*.42);
      vel.addScaledVector(N,-vel.dot(N)).normalize();
      const l=len*(.45+random()*.73);
      w.crossVectors(vel,N).multiplyScalar(wide*(.38+random()*.63));
      vel.multiplyScalar(l).addScaledVector(N,l*fluff*(.45+random()));
      p.addScaledVector(N,-.22);
      C.multiplyScalar(.878+variation*(random()-.47)*1.96);
      const k=.93+random()*.679;
      pos.push(p.x-w.x,p.y-w.y,p.z-w.z,p.x+w.x,p.y+w.y,p.z+w.z,p.x+vel.x,p.y+vel.y,p.z+vel.z);
      nor.push(N.x,N.y,N.z,N.x,N.y,N.z,N.x,N.y,N.z);
      col.push(C.x*.79,C.y*.79,C.z*.79,C.x,C.y,C.z,C.x*k,C.y*k,C.z*k);
    }
  }
  function finish() {
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0});
    mat.onBeforeCompile=lightFur;
    for(const [parent,{pos,nor,col,lashes}] of hairs){
      const geom=new THREE.BufferGeometry();
      geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geom.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
      geom.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      const mesh=add(parent,new THREE.Mesh(geom,mat),'Guard hairs');
      if(lashes.length)mesh.userData.lashes=lashes;
      mesh.receiveShadow=true;
    }
    hairs.clear();
  }
  return {surface,fur,finish};
}

// The colours are linear. Dapple and broken stripes live in object coordinates
// so local detail follows the head, independent of the camera or wind.
const copper=[.726,.165,.045], umber=[.338,.065,.016], sable=[.052,.014,.006];
const cream=[1.174,1.107,.964], flax=[.964,.618,.347], charcoal=[.029,.017,.013];
const lip=[.028,.014,.013], black=[.006,.003,.002];
const fleck=(x,y,z=0)=>.42*sin(1.42*x+.71*y-z*.93)+.23*cos(x*2.56+y*2.13+z*2.77)+.35*sin(x*.46-y*1.21+z*.65);
const grain=(x,y,z)=>1+.158*fleck(x,y,z)+.134*fleck(x*.33,y*.35,z*.27);
function faceColor(x,y,z,maskLip=0) {
  const a=abs(x), f=fleck(x,y,z), m=fleck(x*.28,y*.15,z*.19);
  const front=sat(-18,50,z),s=x>0?1:-1;
  const dx=a-46;
  const eyeDistance=sqrt(sq(dx/20.8)+sq((y+1.63-.095*dx)/14.8));
  const mask=1-sat(.524,1.101,eyeDistance+.084*f+.112*m+.115*sat(1,10,y));
  const peak=16.9-.087*dx+.86*sin(x*.21)-.025*sq(a-42)+1.53*s;
  const brow=gauss((a-44)/20,(y-peak)/(s>0?7.57:8.67));
  const crease=gauss((a-46)/21,(y-peak-6.8)/5.43);
  const browPatch=gauss((a-33+s*1.2)/14,(y-29+.17*dx-s*3.23)/15);
  const cheek=gauss((a-61)/22,(y+25+.21*dx)/16);
  const blaze=3.11+1.67*cos(y*.093)+3.14*gauss((y-60)/14)+13.7*sat(23,-5,y)+
    22.9*sat(4,-36,y)+5.2*sat(-34,-86,y);
  const edge=blaze+3.22*f+3.74*m-abs(x+.59+2.47*sin(.08*y)+3.11*gauss((y-47)/13));
  const white=sat(-4.39,3.64,edge)*front;
  const shadow=sat(42,71,a+8*cos(y*.082)+6.3*f+3.4*m)*sat(-24,27,y);
  const stripe=sat(59,72,a+4.8*f+4*m+3.85*cos(y*.098)+s*1.3)*sat(0,30,y)*
    (.29+.69*gauss((a-75)/10))*sat(-36,37,z);
  const temple=sat(73,85,a)*sat(-38,25,z);
  const crown=gauss((y-53)/23);
  let c=mix(copper,umber,.139+sat(27,-78,y)*.39+.21*fleck(x*.1,y*.086,z*.088));
  c=mix(c,sable,clamp(.33*shadow+.22*temple+.67*stripe*(1-.27*crown)+.22*crease+
    .29*gauss((x-42)/15,(y-19+.21*dx)/8)));
  c=mix(c,flax,front*clamp(brow*(.69-.085*s+.223*m)+cheek*.447+sat(-36,-79,y)*.176+
    gauss((a-21)/19,(y-3)/13)*.31+browPatch*(.217+.15*m+.091*f)));
  c=mix(c,cream,.23*gauss((x+61)/8,(y-15)/11)+
    clamp(.19+.18*f+.18*m)*gauss((x-22)/14,(y-57)/13));
  c=mix(c,flax,.21*gauss(edge/7.42)*front);
  c=mix(c,cream,max(white,sat(-84,-111,y)*sat(73,39,a)));
  c=mix(c,charcoal,front*mask*.624);
  const spots=gauss((x+6)/3.5,(z-136)/4.7)+gauss((x+2)/5,(z-119)/3.7)+gauss((x-25)/3.9,(z-143)/4.4);
  c=mix(c,umber,.62*clamp(spots)*sat(-41,-17,y));
  // Warm freckles in the white coat, denser near the follicle rows.
  const muzzle=gauss((a-27)/16,(y+73)/24)*sat(124,163,z);
  const pigment=clamp((fleck(x*.59,y*.54,z*.29)+.48*m-.23)*1.73);
  const patch=gauss((x+29)/5.4,(y+43)/4.29)+.82*gauss((x-31)/3.7,(y+58)/4.6)+
    .76*gauss((x-27)/4.2,(y+33)/2.8)+gauss((x+18)/3,(y+81)/4.6);
  c=mix(c,[.311,.149,.076],clamp(muzzle*(.083+.58*pigment)+.73*patch*sat(120,159,z)));
  if(z>117&&y<-46&&y>-109&&a<46){
    let pit=0;
    for(const [px,py,r] of vibrissae[x<0?0:1]){
      const dx=(x-px)/r,dy=(y-py+.133*(a-abs(px)))/r;
      if(abs(dx)<2.48&&abs(dy)<2.48)pit=max(pit,gauss(dx,dy));
    }
    c=mix(c,[.064,.026,.011],pit*.738);
  }
  const under=gauss((x+1.16)/22.51,(y+77)/16.37)*sat(155,172,z);
  const seam=gauss((x+.086*(y+70)+.67*cos(.19*y))/1.84,(y+84)/12.1)*sat(132,166,z);
  const jowl=gauss((a-37)/11,(y+107)/16);
  const lipline=gauss((y+100+.038*sq(a-7)+1.37*sin(x*.24))/3.18)*sat(20,8,a)*sat(144,165,z);
  c=mix(c,charcoal,clamp(maskLip+.79*under+.31*seam+.31*jowl+.49*sat(-82,-123,y)+.45*lipline));
  const dewlap=gauss((x+3)/23,(y+94)/12)*sat(149,171,z);
  c=mix(c,[.214,.13,.091],dewlap*(.274+.217*m+.158*f));
  const tear=gauss((a-32+y*.31)/4.69,(y+14)/16);
  const shade=(1-.53*tear*front)*(1-.66*sat(19,-17,z))*(1-.33*sat(-61,-121,y));
  const cast=(1-.52*gauss((x-1.82)/27,(y+76)/21)*sat(157,173,z))
    *(1-.36*sat(63,82,a))*(1-.143*sat(-15,76,x))*(1-.139*white*sat(-2,-23,y))
    *(1-.33*gauss((a-46)/8.1,(y+71)/22)*sat(61,112,z));
  return scale(c,shade*cast*grain(x,y,z));
}

// One continuous loft from the inside lip, over the hanging flews and up
// the muzzle to the crown. Extra rings shape the skull, the bridge and brow.
const skullSections = [
  [-94,1,21,23,0,37,1],[-106,40,-14,65,61,44,14],[-116,46,-38,75,78,43,20],
  [-121,53,-51,89,77,43,23],[-118,56,-55,93,79,43,22],[-111,59,-60,97,80,43,21],
  [-100,63,-66,100,81,46,15],[-84,73,-75,103,82,46,7],[-67,80,-82,106,78,46,2],
  [-53,84,-86,106,77,46,0],[-39,86,-90,103,68,43,0],[-24,88,-93,99,47,38,0],
  [-11,87,-96,96,27,27,0],[0,86,-97,93,17,20,0],[12,86,-96,89,6,15,0],
  [24,87,-92,87,0,15,0],[38,84,-83,83,0,15,0],[53,76,-69,74,0,15,0],
  [63.8,56,-50,61,0,15,0],[70.1,32,-24,42,0,15,0],[71.2,1,8,10,0,15,0]
];
function headContour(t,row) {
  const [h,r,back,front,extension,width,rise]=row;
  const x=sin(t)*r, ca=cos(t),a=abs(x),f=sat(0,.28,ca);
  const lift=.709*gauss((x-1.62)/20.4)+.106*gauss((x-2.23)/8)+.068*gauss((a-12)/9)+
    .182*gauss((x+23)/14)-.045*gauss((x-29)/14)+.023*sin(x*.32);
  const y=h+rise*(lift*f+.644*sat(29,51,a))
    +(1.1*gauss((a-34)/21)+2.67*gauss(x/26)-.82*gauss(x/6.8)+.61*sin(x*.08))*sat(39,72,h);
  let z=(front+back)*.5+(front-back)*.5*spow(ca,.91);
  const line=gauss((x+.086*(y+70)+.67*cos(.19*y))/2.18,(y+86)/14.34);
  const snout=extension*exp(-pow(a/width,4.13));
  // The two fleshy pads fan out from the nose. A shallow oblique furrow
  // separates the flew from the masseter behind it at the mouth corner.
  const pad=gauss((a-21.5)/14.6,(y+79+.19*(a-18))/20);
  const furrow=gauss((a-42-.14*(y+71))/4.4,(y+72)/24);

  z+=f*(snout
      -6.82*gauss((a-45)/23,(y+1)/17)
      +11.91*gauss((a-43)/24,(y-18+.021*sq(a-45)+1.64*sin(x*.1))/10.2)
      -4.11*gauss((a-57)/16,(y-26+.027*sq(a-45))/4.25)
      -1.26*gauss((a-24)/17,(y-32+.63*(a-31)+1.7*sin(x*.13))/3.77)
      +2.12*gauss((x-35)/13,(y-29)/16)-1.32*gauss((x+29)/11,(y-19)/6)
      +10.74*gauss((a-61)/20,(y+24+.19*(a-57))/16)
      -2.95*gauss((a-51)/23,(y+18+.022*sq(a-47))/3.57)
      +3.26*gauss((a-36+y*.37)/9,(y+28)/14)
      +4.6*gauss((a-15)/12,(y-11)/18)
      -2.7*gauss(x/5.5,(y-33)/27)
      +6.1*gauss((a-63)/16,(y+59)/23)
      +(11.19+x*.066)*pad-5.29*furrow+2.57*gauss((a-11)/8,(y+91)/11)
      -14.97*gauss((x+.74)/26.9,(y+61.37)/18.71)
      -2.31*line
      -.52*cos(x*.19)*sin(y*.12)
      -.86*gauss((a-39)/4,(y+72)/35));
  return [x,y,z];
}
// Bake the same follicle positions into the skin pigment and the whisker
// roots. A small irregularity in the rows keeps the two pads distinct.
const vibrissae=[-1,1].map(side=>{
  const random=rng(side<0?4183:8347);
  return Array.from({length:12},(_,k)=>{
    const j=floor(k/3),i=k%3;
    const row=loft(skullSections,.265+.045*j+random()*.023);
    const x=13.64+i*8.79+j*1.67+random()*2.29;
    const p=headContour(side*Math.asin(x/row[1]),row);
    return [p[0],p[1],1.48+random()*1.39,p[2]];
  });
});
const faceSections=[];
const browAt=(x,y,z)=>gauss((x-38)/24,(y-20+.012*sq(x-45))/13.2)*sat(34,70,z);
function faceAt(x,y,details=false) {
  let lo=0,hi=2048,row;
  for(let i=0;i<11;i++){
    const p=(lo+hi)>>1;
    row=faceSections[p]??(faceSections[p]=loft(skullSections,.45+.55*p/2048));
    if(row[0]<y)lo=p;else hi=p;
  }
  const t=Math.asin(clamp(x/row[1],-.999,.999)),z=headContour(t,row)[2];
  return details?[z,t]:z;
}
// Both the eyelid and its surrounding brow sample one continuous field
// of fibres, including the clumps that appear when they get wet.
function coatUV(x,y,z,t){
  const front=sat(26,95,z);
  const bow=Math.tanh(x/24);
  const down=sat(-7,-73,y);
  const q=x*.84+t*19.1+front*(x*.093*(1-down)-12.8*bow*down
    +6.21*bow*gauss((y-15)/21)+1.41*sin(y*.108+x*.046));
  const ht=y+.39*max(0,z-98)*sat(-87,-34,y)-5.3*cos(x*.075);
  return [q/101,ht/94];
}
function cranium(head,m) {
  const skull=m.surface(head,'Skull and flews',168,106,(u,v)=>{
    const angle=(u-.5)*TAU,t=angle-.547*sin(angle);
    const [x,y,z]=headContour(t,loft(skullSections,v));
    const mask=sat(.215,.147,v+.0068*fleck(x,y,z))*sat(73,153,z);
    return [x,y,z,faceColor(x,y,z,mask),...coatUV(x,y,z,t)];
  });
  m.fur(skull,16900,(x,y,z)=>{
    const a=abs(x),s=Math.sign(x);
    const along=sat(-29,21,y),isFace=sat(12,68,z),snout=sat(91,132,z);
    const orbit=gauss((a-46)/23,y/13);
    const brow=gauss((a-44)/25,(y-18)/12);
    const cheek=gauss((a-61)/19,(y+34)/28);
    const crown=sat(21,58,y),ridge=gauss(x/13,(y+7)/46);
    const lock=sin(.17*a+.09*y-.12*z+.92*cos(.16*y-.09*a));
    const dir=s*(.28+.0079*a+.47*brow+.46*cheek-.27*crown+.11*sin(.093*y+.057*a)+.239*lock);
    const cleft=gauss(x/4.4,(y+79)/17)*snout;
    const length=(10.13-3.01*isFace-1.35*snout+2.94*cheek+lock*.98)*(1-.91*orbit)*(1-.71*cleft);
    return [dir,lerp(-1,.79,along)+.58*ridge-.27*cheek,-.73-.49*crown+.49*snout,
      length,.431,.234+.14*cheek-.061*snout+.068*lock];
  },.39,(x,y,z)=>z>35?1.61:.46);
  m.fur(skull,1940,(x,y,z)=>[x*.039,-1+.12*sin(x*.18),-.16,5.9,.36,.31],.39,
    (x,y,z)=>sat(139,167,z)*sat(-54,-88,y)*sat(1,6,abs(x)));
  m.fur(skull,1310,(x,y,z)=>{
    const flow=sin(x*.61-y*.14+.66*sin(z*.11));
    return [x*.021+.19*flow,-.89,-.069+.14*flow,5.9+1.43*flow,.39,.39];
  },.39,(x,y,z)=>sat(124,173,z)*gauss((y+99)/12)*sat(3,15,abs(x)),rng(74537));
  // Sweep a broken cap of longer russet hairs over the ear attachment.
  // This strip remains on the skull when the leather lifts to a sound.
  m.fur(skull,1040,(x,y,z)=>{
    const tuft=sin(.186*x+.312*y+.146*z);
    return [Math.sign(x)*1.26,-.326+.27*tuft,-.19,11.68+3.43*tuft,.486,.44];
  },.32,(x,y,z)=>sat(50,70,abs(x))*gauss((y-42)/17)*sat(-32,38,z),rng(15392));
}

// The eyelid climbs over a curved cornea. The wet edge, lining, dark rim and
// transition into the brow all share its moving boundary during a blink.
function makeEye(head,m,side,coat) {
  const eye=node(head,side===1?'Right eye':'Left eye');
  const angular=60, ranges=13, cx=46.5, cz=86.8, cs=.901, sn=.434;
  const gaze=new THREE.Vector2(),catchlight=new THREE.Vector4(0,0,1,0),lightState=new THREE.Vector2();
  const blinkWeights=new THREE.Vector3(),lidTracking=new THREE.Vector2();
  const glass=new THREE.ShaderMaterial({
    uniforms:{offset:{value:gaze}, sunSide:{value:side}, sheen:{value:catchlight}, response:{value:lightState},blinkWeights:{value:blinkWeights},lidTracking:{value:lidTracking}},
    vertexShader:`
      varying vec2 point;
      attribute vec3 lidHalf;
      attribute vec3 lidClosed;
      attribute vec3 followLid;
      uniform vec2 lidTracking;
      uniform vec3 blinkWeights;
      void main() {
        vec3 p=position+lidHalf*blinkWeights.x+lidClosed*blinkWeights.y;
        float lift=dot(followLid.xy,lidTracking);
        p.yz+=lift*vec2(1.,followLid.z);
        point=vec2(uv.x,p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:`
      varying vec2 point;
      uniform vec2 offset;
      uniform vec4 sheen;
      uniform vec2 response;
      uniform float sunSide;
      uniform vec3 blinkWeights;
      uniform vec2 lidTracking;
      void main(){
        // A convex cornea covers the amber iris. Oblique gazes foreshorten
        // the coloured disc while the reflections stay on the cornea.
        vec2 d=point-offset;
        d+=offset*dot(offset,d)*.00152;
        float r=length(d),a=atan(d.y,d.x);
        float ray=sin(47.*a+.26*r+sin(13.*a));
        float band=sin(117.*a+.93*ray)+.76*cos(31.*a-.57*r)+.59*sin(7.*a);
        float detail=1.-smoothstep(.73,2.01,fwidth(r));
        float bars=.92+detail*(.116*ray+.139*band+.074*sin(4.1*r+2.*band));
        float pupil=6.93+response.x+.79*houndAir.z-.29*houndSky.z;
        float lower=.17+.81*smoothstep(-5.,8.,-d.y+.117*sunSide*d.x);
        vec3 iris=mix(vec3(.098,.023,.006),vec3(.151,.041,.009),lower)*bars*lower;
        iris+=vec3(.066,.021,.006)*exp(-pow(abs(r-pupil-1.29-.41*band),2.))*(.29+.74*lower);
        iris*=mix(vec3(1.),vec3(1.15,.94,.67),houndSky.x)*(1.-.38*houndAir.z);
        float fade=max(.36,fwidth(r)*.78);
        vec3 col=mix(vec3(.0031,.002,.0014),iris,smoothstep(pupil-fade*.5,pupil+fade,r));
        col=mix(col,vec3(.013,.0057,.0033),smoothstep(10.3,12.14,r));
        col=mix(col,vec3(.261,.161,.119),.48*smoothstep(13.27,17.91,r));
        float opening=max(0.,1.-.5*blinkWeights.x-blinkWeights.y);
        float u=clamp(point.x/16.43,-1.,1.),g=max(0.,1.-u*u);
        float h=-4.51+1.66*u-1.24*g;
        float follow=lidTracking.x*sunSide*u;
        float upper=h+opening*(16.27*pow(g,.86)-1.12*u*g+.209*sunSide*sqrt(g))
          +sqrt(g)*(follow+lidTracking.y);
        float lowerEdge=h-opening*(6.34*pow(g,.63)+.52*u*g+.209*sunSide*sqrt(g))
          +sqrt(g)*(follow+.68*lidTracking.y);
        float shadow=.21+.79*smoothstep(-.27,6.75,upper-point.y);
        col*=shadow*(.48+.52*smoothstep(0.,1.83,point.y-lowerEdge));

        // Reflected treeline and meadow. The sky strip bends down around
        // both edges of the eye, as it would on a wet spherical surface.
        // Counter-rotate the horizon as the hound cocks its head.
        vec2 pt=mat2(sheen.z,sheen.w,-sheen.w,sheen.z)*vec2(sunSide*point.x,point.y)-sheen.xy;
        float f=pt.y+.019*pt.x*pt.x+.026*pt.x+.158*sunSide;
        float trees=f+1.17*sin(pt.x*.46)-.54*cos(pt.x*2.14)+.327*sin(pt.x*4.9);
        float sky=smoothstep(.81,3.27,trees)*(1.-smoothstep(4.17,11.7,f));
        vec3 cool=mix(vec3(.58,.79,1.),vec3(.79,.83,.91),houndAir.z);
        float rim=smoothstep(4.2,14.7,length(pt));
        float fringe=.59+.56*rim;
        col+=cool*sky*fringe*(.028+.024*houndAir.z+.048*houndSky.y);
        col+=vec3(.022,.015,.008)*exp(-pow(abs(f+8.5),2.))*(.77+.23*sin(2.1*pt.x));
        col+=vec3(.009,.004,.002)*exp(-pow(abs(f+6.81)*1.5,2.));
        // Preserve the energy of the small broken sky reflection even
        // when the pupil only spans three pixels on a phone.
        float area=max(.02,length(fwidth(pt)));
        float width=1.+.044*min(75.,area*area);
        vec2 window=(pt-vec2(-3.78+.29*sunSide,2.16))*vec2(.711,1.07);
        window.y+=.164*sin(window.x*3.17)*detail;
        float silver=exp(-dot(window,window)/width)*(.759+.24*houndSky.x+.053*houndSky.y)/width;
        float light=smoothstep(-.27,2.93,upper-point.y);
        col+=mix(cool,vec3(1.,.88,.684),houndSky.x)*silver*(.83-.244*sunSide)*light;
        float line=point.y-lowerEdge-.222;
        float water=.41+.28*sin(22.*u+.41*lidTracking.x)+.146*sin(31.*u);
        col+=mix(vec3(.142,.102,.074),vec3(.147,.203,.26),houndAir.z)*
          water*exp(-line*line*3.91)*smoothstep(.017,.41,opening);
        col+=vec3(.031,.018,.007)*exp(-pow(abs(trees-2.07)*1.04,2.))*houndSky.x;
        col+=vec3(.023,.013,.005)*exp(-pow(abs(f+7.24)*.823,2.))*houndSky.x;
        col*=1.+.17*response.y+.32*houndSky.y;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `
  });
  const skin=new THREE.MeshStandardMaterial({map:coat.map,vertexColors:true,roughness:.618,metalness:.031});
  const arc=Array.from({length:angular+1},(_,i)=>{
    const t=i*TAU/angular, dx=cos(t),dy=sin(t);
    const x=cx+29.5*dx-.75;
    const y=-2+23.95*dy-.51*dx;
    const z=faceAt(x*side,y)-.26;
    const color=faceColor(x*side,y,z);
    const lower=dy<0?1:0;
    return {dx,dy,x,y,z,color,lower,t};
  });
  let openness=1;
  function contour(i) {
    const {dx,dy}=arc[i];
    const u=16.43*dx;
    const seam=-4.51+1.66*dx-1.24*dy*dy;
    const v=seam+openness*((dy>0?16.27:6.34)*spow(dy,dy>0?1.72:1.26)
      -(dy>0?1.12:.52)*dx*dy*dy+.209*side*dy);
    return [u,v];
  }
  function bowl(u,v) {
    const z=sqrt(max(0,30.2**2-u*u-v*v))-30.2;
    return [(cx+cs*u+sn*z)*side,v,cz-sn*u+cs*z];
  }
  const cornea=(t,q,i)=>{
    const [x,y]=contour(i);
    const u=x*q,v=lerp(-5.51*(1-openness),y,q);
    return [...bowl(u,v),black,u,v];
  };
  function lid(t,q,i,j){
    const [x,y]=contour(i), {dx,dy,lower,color}=arc[i];
    const edge=bowl(x,y);
    const openFade=1-openness;
    const pad=[0,.029,.058,.096,.141,.199,.261,.348,.456,.579,.694,.812,.928,1][j];
    const lift=[.098,.34,.78,1.13,.89,.38,-.33,.34,1.03,1.18,.65,.36,.084,-.73][j];
    const py=lerp(y,arc[i].y,pad);
    const px=lerp(edge[0],side*arc[i].x,pad);
    const [base,angle]=faceAt(px,py,true);
    const fall=sat(.049,.902,pad);
    const inner=gauss((dx+1)*4.12,dy*4.39);
    const soften=sin(PI*pad)*(1-.28*abs(dx));
    const lowerRoll=gauss((pad-.428)/.152)*max(0,-dy);
    const upperFold=gauss((pad-.278)/.092)*max(0,dy);
    const z=lerp(edge[2],base,fall)+lift+1.48*lowerRoll-1.21*upperFold+
      .59*inner*gauss((pad-.06)/.063)+(j>5?.43*fleck(px*.24,py*.28,base*.21):0)+
      (.89+1.24*openFade+1.32*max(0,dy))*soften;
    const colors=[
      [.084,.032,.027],[.126,.043,.03],[.036,.016,.009],
      [.021,.009,.006],[.038,.016,.008],[.085,.034,.013],[.157,.058,.021],
      [.219,.078,.032],[.283,.122,.043],[.329,.158,.077],color,color,color,color
    ];
    let c=colors[j];
    if(j>4)c=mix(c,faceColor(px,py,base),sat(.124,.451,pad));
    if(inner>.001)c=mix(c,[.319,.074,.056],inner*.81*(1-sat(.058,.31,pad)));
    const rim=gauss((pad-.155)/.114)*max(0,-dy);
    c=mix(c,[.205,.071,.044],rim*(.18+.069*sin(16.7*dx+1.53*side)));
    const dapple=1+.173*fleck(px,py,z)+.113*sin(px*.87+py*.56+z*.23);
    return [px,py,z,scale(c,lerp(dapple,1,sat(.47,.91,pad))),...coatUV(px,py,base,angle)];
  }
  const ball=m.surface(eye,'Cornea',angular,6,cornea,glass,side===1);
  ball.castShadow=false;
  const edge=m.surface(eye,'Eyelid & tear film',angular,ranges,lid,skin,side===1);
  edge.castShadow=false;
  // Bake both angles of the blink against the curved cornea. During play
  // the eye and the moist lid share three muscle weights, with no CPU
  // retessellation, normal rebuild or buffer upload when a dog blinks.
  const attribute=(mesh,name,array,components=3)=>{
    mesh.geometry.setAttribute(name,new THREE.BufferAttribute(array,components));
  };
  const delta=(a,b)=> {
    const result=new Float32Array(a.length);
    for(let i=0;i<a.length;i++)result[i]=a[i]-b[i];
    return result;
  };
  const ep=edge.geometry.attributes.position.array;
  const en=edge.geometry.attributes.normal.array;
  const base=ep.slice(),normal=en.slice();
  for(const mid of [true,false]){
    openness=mid?.5:0;
    const name=mid?'lidHalf':'lidClosed';
    const evaluate=(mesh,h,fn)=>{
      const pos=mesh.geometry.attributes.position.array;
      const frame=new Float32Array(pos.length);
      for(let j=0;j<=h;j++)for(let i=0;i<=angular;i++){
        const k=3*(j*(angular+1)+i);
        const [x,y,z]=fn(i/angular,j/h,i,j);
        frame[k]=x;frame[k+1]=y;frame[k+2]=z;
      }
      attribute(mesh,name,delta(frame,pos));
      return frame;
    };
    evaluate(ball,6,cornea);
    ep.set(evaluate(edge,ranges,lid));
    edge.geometry.computeVertexNormals();
    attribute(edge,name+'Normal',delta(en,normal));
    ep.set(base);
  }
  openness=1;
  // As the gaze travels, the upper lid lifts over the pupil. The same
  // displacement is applied to the tear line and the edge of the cornea.
  for(const surface of [ball,edge]){
    const count=surface.geometry.attributes.position.count;
    const motion=new Float32Array(count*3),rim=new Float32Array(count*3);
    for(let i=0;i<count;i++){
      const k=i%(angular+1),j=floor(i/(angular+1)),a=arc[k];
      const reach=surface===ball?j/6:1-sat(.04,.918,j/ranges);
      const weight=abs(a.dy)*reach;
      const depth=surface.geometry.attributes.position.getY(i);
      motion[i*3]=side*a.dx*weight;
      motion[i*3+1]=(a.lower?.68:1)*weight;
      motion[i*3+2]=-depth/29.2;
      rim[i*3]=side*a.dx;rim[i*3+1]=a.dy;rim[i*3+2]=j;
    }
    attribute(surface,'followLid',motion);
    if(surface===edge)attribute(surface,'tearLine',rim);
  }
  const brow=new Float32Array(ep.length/3);
  for(let i=0;i<brow.length;i++){
    const p=floor(i/(angular+1))/ranges;
    brow[i]=sat(.21,.591,p)*browAt(abs(ep[3*i]),ep[3*i+1],ep[3*i+2]);
    ep[3*i]-=side*brow[i]*1.58;
    ep[3*i+1]+=brow[i]*6.34;
    ep[3*i+2]+=brow[i]*.81;
  }
  edge.geometry.computeVertexNormals();
  attribute(edge,'browNormal',delta(en,normal));
  attribute(edge,'browLift',brow,1);
  ep.set(base);en.set(normal);
  // Bind the short hairs to the corresponding crease before the head is
  // batched. Their roots travel down with the upper lid during a blink.
  // Fine short hairs comb around the orbit. Reserve the bare lid for a
  // sparse row of dark tapered lashes, carried by the upper lid itself.
  m.fur(edge,1440,(x,y,z)=>{
    const dx=x*side-cx,dy=y+1.7;
    const top=sat(2.6,11.6,y);
    return [side*(.85+dx*.015),lerp(-.68-.021*dx,.36-.039*dx+.063*side,top),
      -.66,3.28+top*2.18,.394,.356];
  },.39,(x,y,z,i)=>sat(4.72,8.5,floor(i/(angular+1))));
  m.fur(edge,78,(x,y,z)=>[side*.77,.245+.44*sat(56,37,x*side),1.21,
    2.38+1.69*sat(36,58,x*side),.182,.73],.21,(x,y,z,i)=>
      floor(i/(angular+1))===3?sat(-2,3,y)*sat(29,45,x*side):0);
  m.fur(edge,187,(x,y,z)=>[side*.92,-.218+.31*cos(.147*x),.026,
    2.91+.67*sin(.249*x),.271,.49],.41,(x,y,z,i)=>
      floor(i/(angular+1))===5?sat(-4,-9,y):0,rng(side<0?17288:86071));
  skin.onBeforeCompile=shader=>{
    lightFur(shader,'lid');
    shader.uniforms.blinkWeights={value:blinkWeights};
    shader.uniforms.lidTracking={value:lidTracking};
    shader.vertexShader=`
      uniform vec3 blinkWeights;
      attribute vec3 lidHalf,lidClosed;
      attribute vec3 lidHalfNormal,lidClosedNormal,browNormal;
      attribute float browLift;
      uniform vec2 lidTracking;
      attribute vec3 followLid,tearLine;
      varying vec3 vTearLine;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed+=lidHalf*blinkWeights.x+lidClosed*blinkWeights.y;
      transformed+=vec3(-1.58*sign(position.x),6.34,.81)*browLift*blinkWeights.z;
      transformed.yz+=vec2(1.,followLid.z)*dot(followLid.xy,lidTracking);
      vTearLine=tearLine;
    `).replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      objectNormal+=lidHalfNormal*blinkWeights.x+lidClosedNormal*blinkWeights.y
        +browNormal*blinkWeights.z;
    `);
    shader.fragmentShader=`
      varying vec3 vTearLine;
      uniform vec2 lidTracking;
      uniform vec3 blinkWeights;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float arc=exp(-pow(abs(vTearLine.z-.723)*1.057,2.));
      float weight=.093+.907*smoothstep(.01,.713,-vTearLine.y);
      outgoingLight+=diffuseColor.rgb*vec3(.128,.096,.066)*houndSky.x*(1.-coatMask);
      float moisture=.29+.28*sin(21.*vTearLine.x+.73*lidTracking.x)+
        .09*cos(57.*vTearLine.x)+exp(-pow(abs(vTearLine.x+.35)*7.6,2.));
      outgoingLight+=arc*weight*max(0.,moisture)*mix(vec3(.212,.178,.139),
        vec3(.194,.278,.342),houndAir.z)*(.85+.34*houndAir.y)*(1.-.71*blinkWeights.y);
      #include <opaque_fragment>
    `);
  };
  skin.customProgramCacheKey=()=>'birchLids';
  return (ex,ey,blink,yaw,pitch,brow,dilate,intent,roll)=>{
    const followX=clamp(ex*cos(roll)+ey*sin(roll),-6.13,6.13);
    const followY=clamp(ey*cos(roll)-ex*sin(roll),-4.9,5.1);
    gaze.set(-2.43+side*followX,-.53+followY);
    catchlight.set(-yaw*9.72+.097*ex,.15+pitch*8.15+.121*ey,cos(roll),sin(roll));
    lightState.set(dilate,intent);
    const aperture=(1-blink)*clamp(.944+.049*brow+.007*followY,.83,1.04);
    const half=2*(1-aperture),shut=max(0,half-1);
    blinkWeights.set(half-2*shut,shut,brow);
    lidTracking.set(clamp(followX*.346,-2.33,2.33)*aperture,clamp(followY*.317,-1.32,1.64)*aperture);
    ball.visible=aperture>.052;
  };
}

// Short tapered tubes for whiskers, seams and the edge of a lip.
function strokes(parent,name,paths,material,steps=8,around=4) {
  const pos=[],norm=[],col=[],idx=[];
  const tangent=V(),a=V(),b=V(),n=V(),r=V();
  for (const {points,radius,tint} of paths) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>V(...p)));
    const offset=pos.length/3;
    for(let j=0;j<=steps;j++){
      const t=j/steps;
      curve.getPoint(t,r);curve.getTangent(t,tangent);
      if(j===0) {
        const ref=abs(tangent.z)>.9?V(0,1,0):V(0,0,1);
        a.crossVectors(tangent,ref).normalize();
      }
      b.crossVectors(tangent,a).normalize();
      a.crossVectors(b,tangent).normalize();
      for(let i=0;i<around;i++){
        const th=TAU*i/around, rad=typeof radius==='function'?radius(t):radius;
        n.copy(a).multiplyScalar(cos(th)).addScaledVector(b,sin(th));
        pos.push(r.x+n.x*rad,r.y+n.y*rad,r.z+n.z*rad);
        // At playing distance a whisker is narrower than one pixel.
        // Integrate across its circumference to avoid a broken chain
        // of isolated specular samples on the three-dimensional strand.
        if(name==='Whiskers')n.multiplyScalar(.19).addScaledVector(b,.087).setZ(n.z+.86).normalize();
        norm.push(n.x,n.y,n.z);
        col.push(...(typeof tint==='function'?tint(t):tint));
        if(j===steps) continue;
        const k=offset+j*around+i,l=offset+j*around+(i+1)%around;
        idx.push(k,l,k+around,l,l+around,k+around);
      }
    }
  }
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geom.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  geom.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geom.setIndex(idx);
  const mesh=add(parent,new THREE.Mesh(geom,material),name);
  mesh.receiveShadow=true;
  return mesh;
}

function leatherNose(head,m,grainTex) {
  const root=node(head,'Scent',0,-56,177);
  const wet=new THREE.MeshStandardMaterial({map:grainTex,bumpMap:grainTex,
    bumpScale:.33,roughness:.542,vertexColors:true,metalness:.009});
  wet.onBeforeCompile=lightNose;
  // Each naris curves into a lateral vent cut underneath the wing. The
  // dark cartilage and the curved upper lip of the vent are one surface.
  const planum=m.surface(root,'Nasal planum',116,53,(u,v)=>{
    const A=(u-.5)*TAU,B=(v-.5)*PI;
    const a=A-.49*sin(A),b=B-.189*sin(2*B);
    const h=sin(b),cb=max(0,cos(b));
    // A rounded bridge sits above two soft alae. Their lateral vents
    // sweep back at different angles and one fold hangs slightly lower.
    const sag=sat(-.19,-.86,h);
    const x=30.41*sin(a)*pow(cb,.991-.209*sag)*(1+.049*h-.047*sag);
    const s=abs(x),side=Math.tanh(.27*x),dx=s-13.41-.338*side;
    const y=22.37*h-1.28*sq(x/28)-2.41*gauss((x+1.17)/18.3)*sat(-.21,-.95,h)+
      .127*gauss(dx/8.8)*sat(.43,.93,h)+.087*sin(.287*x)+.67*side*cb+
      sag*(.483*gauss(x/4.9)-.497*gauss((x-13.4)/7.33));
    const f=sat(.009,.37,cos(a));
    const ovalX=(dx+(.173+.093*side)*y)/(7.04+.74*sat(-1,-6,y)+.239*side);
    const ovalY=(y+.037+.173*dx+.019*dx*dx-.74*side)/(7.47-.67*sat(.4,6,dx)-.34*side);
    const d=pow(pow(abs(ovalX),2.08)+pow(abs(ovalY),2.11),1/2.09);
    const path=-6.51-.41*gauss((s-17)/3.33)+(.066-.021*side)*sq(s-19.4)+.71*side;
    const vent=(y-path)/(2.53-1.24*sat(17,29,s));
    const slit=(1-sat(.48,1.31,abs(vent)))*sat(11.1,16.84,s)*sat(31,27,s);
    // A small shelf of cartilage curls into the lateral end of the opening.
    const shelf=gauss((s-19.61)/4.07,(y+2.16+.27*(s-19))/1.97);
    const hole=(1-sat(.706,1.103,d))*(1-.83*shelf);
    const ridge=gauss((d-1.16)/.291)*(.183+.36*sat(16,8,s)+.39*sat(1,6,y));
    const groove=gauss((x+.046*(y+9)+.216*sin(.27*y))/(1.06+.38*sat(-4,13,y)))*sat(6.6,-11,y);
    const brow=gauss((s-12.8)/10.64,(y-9.4)/5.12);
    const wing=gauss((s-22.27)/6.86,(y+.96)/7.81);
    const rim=gauss((s-14.31)/6.41,(y+7.85+.21*dx)/1.75);
    const flare=gauss((s-21.03)/6.15,(y+1.42+.087*sq(s-19))/2.13);
    const hollow=gauss(x/4.49,(y-12.81)/7.37);
    let z=20.46*spow(cos(a),.844)*pow(cb,.764);
    z+=f*(-12.15*hole-6.41*slit+1.86*ridge-1.77*groove+1.57*brow+
      4.14*wing+.71*rim+.93*flare+.79*shelf-.42*hollow+.116*fleck(x,y,0)
      +1.77*gauss((x+.62)/15.1,(y+13.41)/7.31));
    if(f>.63 && max(hole,slit)>.31)z=max(5.41,z);
    let c=mix([.037,.019,.012],[.083,.049,.034],sat(-5,15,y));
    c=mix(c,[.113,.054,.027],.41*gauss((x+11.47)/7.82,(y+11.6)/4.17));
    const ao=clamp(1-1.23*slit-1.34*hole-.87*groove+.11*ridge+.07*brow+.069*wing,.025,1.37);
    c=scale(c,ao*(1+.109*fleck(x,y,z)));
    return [x,y,z,c,x/22.62,y/21.43];
  },wet);
  // The raised lateral wings open on an inhale. The cartilage at the
  // centre of the nose stays fixed, including the philtrum.
  const g=planum.geometry,{position:p,normal:n}=g.attributes;
  const neutral=p.array.slice(),baseNormal=n.array.slice();
  const open=new Float32Array(p.array.length);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const dx=abs(x)-13.68,strength=sat(2,8,z)*gauss(dx/12.71,(y+.19)/11.52);
    const outer=sat(5,19,abs(x));
    const u=Math.sign(x)*(.247*dx+.746*outer)*strength;
    const v=(.213*(y+.38)+.549*outer)*strength;
    const w=(.42+.82*outer)*strength;
    open[3*i]=u;open[3*i+1]=v;open[3*i+2]=w;
    p.setXYZ(i,x+u,y+v,z+w);
  }
  g.computeVertexNormals();
  const crease=new Float32Array(n.array.length);
  for(let k=0;k<n.array.length;k++)crease[k]=n.array[k]-baseNormal[k];
  p.array.set(neutral);n.array.set(baseNormal);
  // The two sides do not flare at precisely the same instant. Split the
  // shape smoothly across the septum so its surface normals stay joined.
  const alae=data=>{
    const left=new Float32Array(data.length);
    for(let i=0;i<p.count;i++){
      const w=sat(4.6,-4.6,p.getX(i));
      for(let k=i*3;k<i*3+3;k++){
        left[k]=data[k]*w;
        data[k]-=left[k];
      }
    }
    return [new THREE.BufferAttribute(left,3),new THREE.BufferAttribute(data,3)];
  };
  g.morphAttributes={position:alae(open),normal:alae(crease)};
  g.morphTargetsRelative=true;
  planum.updateMorphTargets();
  return {root,planum};
}

function whiskerPad(head,m,random,coat,skin) {
  const whiskers=[],roots=[],lips=[];
  for(const s of [-1,1]){
    for(let k=0;k<12;k++){
      const j=floor(k/3),i=k%3;
      const [x,y,span,z]=vibrissae[s<0?0:1][k];
      const len=18+random()*31+i*4.58,dy=(random()-.56)*23+(j-2)*8.3,dz=(random()-.54)*27;
      const tint=random()>.54?[.413,.317,.227]:[.119,.065,.039];
      whiskers.push({points:[[x-.23*s,y,z-.64],[x+s*len*.35,y+dy*.23+1.64,z+dz*.34+5.81],
        [x+s*len*.73,y+dy*.59+.34,z+dz*.71+4.47],[x+s*len,y+dy-4.31,z+dz]],
        radius:t=>.324*(1-.82*t),tint:t=>scale(tint,.77-.23*sat(.38,.97,t))});
      const r=.39*span;
      roots.push({points:[[x-1.25*s,y+.24,z-1.24],[x,y,z+.091],[x+.41*s,y-.24,z+.357]],
        radius:t=>r*(1-t*t),tint:scale(charcoal,2.84+random()*1.41)});
    }
    for(let i=0;i<5;i++){
      const x=s*(39+i*3.91+random()*3),y=17+i*.53+random()*3,z=faceAt(x,y);
      whiskers.push({points:[[x,y,z-1.45],[x+s*5.7,y+9.73,z+7.33],[x+s*(9+random()*15),y+14+random()*11,z+14]],
        radius:t=>.232*(1-.85*t),tint:[.374,.177,.097]});
    }
    // A moist lip margin curls down around each pad and folds back
    // towards the mouth. Both ridges share the same smile and bite weights.
    const margin=[];
    for(let i=0;i<=11;i++){
      const t=i/11,section=loft(skullSections,.186+.018*t-.011*sin(PI*t));
      const p=headContour(s*Math.asin((1.1+43*t)/section[1]),section);
      p[1]+=.21*sin(t*16.31);p[2]+=.34;
      margin.push(p);
    }
    lips.push({points:margin,radius:t=>.41+.93*sin(PI*t),
      tint:t=>mix([.021,.009,.006],[.093,.034,.023],.58+.31*sin(21*t+.71*s))});
  }
  strokes(head,'Whiskers',whiskers,skin,7,4);
  strokes(head,'Follicles',roots,skin,3,5);
  strokes(head,'Lip margins',lips,skin,15,5);
  return whiskers;
}

// A wet, flexible muscle swept along a changing centreline. The base remains
// in the mouth while the tip curls up to wet the bridge of the nose.
function makeTongue(head,m) {
  const count=32,bands=22;
  const wet=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.421});
  wet.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 tongueUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      tongueUV=uv;
    `);
    shader.fragmentShader='varying vec2 tongueUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float x=sin(6.2831853*(tongueUV.x-.5));
      float v=tongueUV.y;
      vec2 grain=tongueUV*vec2(91.,106.);
      vec2 p=fract(vec2(117.1,263.9)*floor(grain));
      float bead=fract(34.63*p.x*p.y);
      float wet=1.-smoothstep(.048,.157,length(fwidth(tongueUV)));
      float r=x+.041*sin(13.7*v+sin(3.8*x));
      float detail=sin(v*156.+8.2*x*x+2.5*sin(11.8*x));
      float ridge=exp(-pow(abs(abs(r)-.415)*9.5,2.));
      float vein=exp(-pow(abs(r)*8.3,2.));
      vec3 eye=normalize(vViewPosition);
      vec3 light=normalize(mat3(viewMatrix)*houndSun);
      float gloss=max(0.,dot(normal,normalize(eye+light)));
      float rim=pow(max(0.,1.-abs(dot(eye,normal))),3.);
      float shine=.246*pow(gloss,91.)+.042*pow(gloss,19.)
        +.027*ridge+.063*rim;
      float saliva=wet*(.678*bead+.284*detail);
      outgoingLight+=diffuseColor.rgb*vec3(.122,.098,.077)*houndSky.x;
      outgoingLight*=1.+wet*(.237*(bead-.5)+.059*detail)-.157*vein;
      outgoingLight+=smoothstep(.021,.57,diffuseColor.r)*(
        vec3(.039,.005,.008)*smoothstep(.43,.74,v)
        +vec3(.81,.79,.738)*shine*(.79+saliva)*smoothstep(.14,.73,v));
      #include <opaque_fragment>
    `);
  };
  const shape=m.surface(head,'Tongue blade',count,bands,(u,v)=>{
    const a=(u-.5)*TAU;
    const pink=mix([.196,.014,.017],[.689,.161,.153],sat(.18,.78,v));
    const x=sin(a), y=cos(a);
    const mottled=.871+.125*fleck(x*23,v*74,y*8)+.064*sin(TAU*v*8.2+x*.71)-.188*gauss(x/.116);
    return [x,y,v,scale(pink,mottled*(.924+.076*y))];
  },wet,true);
  shape.frustumCulled=false;
  shape.castShadow=false;
  shape.visible=false;
  const geo=shape.geometry,pos=geo.attributes.position;
  pos.setUsage(THREE.DynamicDrawUsage);
  geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  const arc=Array.from({length:count+1},(_,i)=>{
    const a=(i/count-.5)*TAU,cu=cos(a),su=sin(a);
    return [su,cu,1.41*gauss((abs(su)-.427)/.321)-1.69*gauss(su/.113)];
  });
  const lickPath=[
    [0,-94,107,14,4],[0,-99,139,22,6.5],[0,-106,159,20,6.2],
    [-1,-110,177,19,6.1],[-4,-107,191,17.6,5.6],[-5,-95,197,16.8,5.4],
    [-2,-80,198,16,4.6],[3,-65,202,16,4.2],[10,-50,202,17,4.06],
    [15,-39,199,16,3.7],[19,-33,191,13,3.2]
  ];
  const curve=Array.from({length:bands+1},()=>new Float32Array(5));
  const radius=curve.map((_,j)=>sqrt(1-sq(clamp((j/bands-.73)/.27))));
  const normal=geo.attributes.normal;
  return (t,open,pant,out,lick,side,swipe,hang)=>{
    if(out<.008&&lick<.014){shape.visible=false;return}
    shape.visible=true;
    const bob=sin(t*18.2+.18*sin(t*3.1));
    const wag=sin(t*9.8+.81*sin(t*3.74))*out;
    const length=out*(1-.92*lick);
    const inside=(1-sat(.22,.67,out))*(1-sat(.01,.34,lick));
    wet.color.setRGB(1-.64*inside,1-.78*inside,1-.75*inside);
    const route=[
      [0,-91,86,10,3],[0,-92-29*open,114,19,6],
      [0,-93-56*open,132+5*length,23,7],[-.6,-95-54*open,143+20*length,23,7],
      [1.2*wag,-97-58*open,144+35*length,22,6.8],
      [2*wag,-99-61*open-2*length,145+47*length,21.9,6.2],
      [3.1*wag,-99-65*open-12*length,146+(58+pant*5)*length,21,6.3],
      [4.2*wag,-100-68*open-(27+6*bob)*length,147+(57+6*pant)*length,20.9,5.6],
      [4.9*wag,-100-72*open-(42+7*bob)*length,147+(55+6*pant)*length,19.2,5]
    ];
    const alpha=sat(0,.57,lick);
    for(let j=0;j<=bands;j++){
      const v=j/bands;
      const p=loft(route,v),q=loft(lickPath,v*(.39+.61*lick));
      q[0]=q[0]*side+swipe*v*v+2.1*side*sin(PI*v)*lick;
      const section=curve[j],tip=radius[j];
      for(let i=0;i<3;i++)section[i]=lerp(p[i],q[i],alpha);
      const flop=length*sat(.39,.967,v);
      section[0]+=15.74*hang*flop;
      section[1]-=inside*7.4*sin(PI*v)+1.34*flop*(.43+wag);
      section[2]-=3.12*abs(hang)*flop;
      section[2]-=inside*5.23*v;
      section[3]=lerp(p[3],q[3],alpha)*(.019+.981*tip);
      section[4]=lerp(p[4],q[4],alpha)*(.025+.975*tip)*(1-.274*inside-.136*length);
    }
    // Orient each transverse profile perpendicular to the blade. A roll at
    // the tip follows the nostril as the tongue sweeps across the muzzle.
    const width=count+1;
    for(let j=0;j<=bands;j++){
      const v=j/bands,here=curve[j],before=curve[max(0,j-1)],after=curve[min(bands,j+1)];
      const dx=after[0]-before[0],dy=after[1]-before[1],dz=after[2]-before[2];
      const yz=sqrt(dy*dy+dz*dz)+.00001,inv=1/sqrt(yz*yz+dx*dx);
      const sx=yz*inv,sy=-dx*dy*inv/yz,sz=-dx*dz*inv/yz;
      const uy=dz/yz,uz=-dy/yz;
      const roll=.183*side*alpha*sin(PI*v)+(.093*wag+.241*hang)*v*length;
      const c=cos(roll),s=sin(roll);
      const ridge=sat(.15,.52,v)*(.98-.39*alpha)*radius[j];
      for(let i=0;i<=count;i++){
        const [x,y,groove]=arc[i];
        const h=y*here[4]+(max(0,y)+.245*min(0,y))*groove*ridge+.907*x*x*ridge;
        const ax=x*here[3]*c-h*s,ay=x*here[3]*s+h*c;
        pos.setXYZ(j*width+i,here[0]+ax*sx,here[1]+ax*sy+ay*uy,here[2]+ax*sz+ay*uz);
      }
    }
    const p=pos.array;
    for(let j=0;j<=bands;j++){
      const a=max(0,j-1)*width,b=min(bands,j+1)*width;
      for(let i=0;i<=count;i++){
        const l=3*(j*width+(i===0?count-1:i-1));
        const r=3*(j*width+(i===count?1:i+1));
        const k=3*(b+i),h=3*(a+i);
        const ux=p[r]-p[l],uy=p[r+1]-p[l+1],uz=p[r+2]-p[l+2];
        const vx=p[k]-p[h],vy=p[k+1]-p[h+1],vz=p[k+2]-p[h+2];
        const nx=vy*uz-vz*uy,ny=vz*ux-vx*uz,nz=vx*uy-vy*ux;
        const w=1/sqrt(nx*nx+ny*ny+nz*nz+1e-14);
        normal.setXYZ(j*width+i,nx*w,ny*w,nz*w);
      }
    }
    pos.needsUpdate=normal.needsUpdate=true;
  };
}

const lowerSections=[
  [38,5,-92,-105],[58,38,-89,-122],[82,43,-91,-132],[107,41,-99,-136],
  [131,36,-108,-134],[151,31,-106,-131],[162,25,-101,-124],[169,17,-96,-119],[176,.33,-106,-107]
];
function lowerJaw(head,m,coat,skin) {
  const hinge=node(head,'Jaw hinge',0,-78,58);
  const jaw=node(hinge,'Lower jaw',0,78,-58);
  const chin=m.surface(jaw,'Chin',52,22,(u,v)=>{
    const t=(u-.5)*TAU,[z,r,top,base]=loft(lowerSections,v);
    const x=r*spow(sin(t),.85);
    const pad=gauss((z-155)/16,(x+1.91)/19);
    const y=lerp(base-.96*pad,top+1.41*pad,.5+.5*spow(cos(t),.73));
    const edge=sat(top-6.21,top-.87,y+fleck(x,y,z)*1.57)*sat(5,21,r);
    const line=gauss((x+3.8)/20,(y+103.71+.009*sq(x-3.81)-.76*cos(.29*x))/2.14)*sat(146,166,z);
    const spots=gauss((x+25)/5,(y+118)/4)+.65*gauss((x-17)/3,(y+112)/3);
    const c=mix(scale(cream,.486),charcoal,clamp(edge+.057*gauss(x/19)+.21*line+.38*spots));
    return [x,y,z+.56*line+.84*pad,scale(c,grain(x,y,z)*(1-.41*sat(160,66,z))),t*.61,z*.013];
  },coat,true);
  m.fur(chin,1610,(x,y,z)=>[x*.017,-1,-.29,6.3,.48,.42],.49,
    (x,y,z)=>.31+sat(123,161,z));
  const lower=m.surface(jaw,'Lower lip',46,15,(u,v)=>{
    const t=TAU*u,[z,r,top]=loft(lowerSections,v);
    const x=r*.96*sin(t),y=top-1.5+2.87*cos(t)*sat(0,11,r);
    return [x,y,z-4.33*sat(22,1,r),scale(lip,.28+.65*(1-cos(t)))];
  },skin,true);
  lower.castShadow=false;
  // Lower canines are sheathed in the flews. Only the tips and a few
  // incisor edges catch light during a call or an open-mouthed pant.
  for(let side of [-1,1])for(let tooth=0;tooth<4;tooth++){
    const canine=tooth===3;
    const x=[3.1,9.7,15.5,22.6][tooth];
    const z=[163.7,162.3,159,147.6][tooth];
    const base=canine?-108:-105;
    const tip=canine?-98.13:-100.12-.53*tooth;
    m.surface(jaw,'Enamel',12,7,(u,v)=>{
      const a=u*TAU, taper=1-.98*pow(v,canine?1.83:5.1);
      const w=(canine?3.97:2.89)*taper;
      const c=mix([.042,.019,.016],[.132,.094,.069],sat(.22,.94,v));
      return [x*side+sin(a)*w+side*.72*v,lerp(base,tip,v),
        z+cos(a)*w-1.57*v*v,scale(c,.69+.086*cos(a))];
    },skin).castShadow=false;
  }
  combineStatic(jaw,['Lower lip','Enamel']);
  const tongue=makeTongue(head,m);
  // The dark inner mouth stretches between the flews and the mandible.
  const mouth=node(head,'Palate',0,-88,105);
  const throat=[[-43,17,9],[-13,37,13],[7,39,14],[18,34,14],[26,24,11],[29,.3,1]];
  m.surface(mouth,'Inner lip',38,13,(u,v)=>{
    const t=TAU*u;
    const [z,w,h]=loft(throat,v);
    const floor=sat(-.21,.92,cos(t));
    const colour=mix([.014,.003,.003],[.137,.019,.023],floor*sat(.14,.87,v));
    const crease=.37*gauss((abs(sin(t))-.84)/.26);
    return [w*sin(t),-h*(.53+.56*cos(t)),z+1.74*sin(t*3.0),
      scale(colour,.31+.58*v-.16*crease)];
  },skin,true).castShadow=false;
  return {hinge,tongue,mouth};
}

// Long pendulous leather. The far edge falls away from the cheek, then
// folds back over itself. Two slightly different profiles avoid mirrored ears.
const earProfile=[
  [57,49,49.6,8,8,.33],[54,56,91,26,-7,14],[44,58,107,44,-14,18],
  [31,61,118,52,-22,25],[11,65,130,58,-27,27],[-8,69,145,65,-32,26],
  [-24,73,151,69,-34,23],[-42,75,153,68,-24,21],[-61,76,146,69,-11,20],
  [-78,77,138,67,6,17],[-92,79,127,64,17,14],[-107,81,116,59,23,11],
  [-117,82,106,57,32,7],[-124,85,99,52,39,4],[-127,92,92.5,47,47,.22]
];
function pinna(head,m,side,coat) {
  const pivot=node(head,side===1?'Right ear':'Left ear',side*73,40,0);
  const root=node(pivot,'Auricle',-side*73,-40,0);
  const segments=64;
  const ear=m.surface(root,'Ear fold',segments,42,(u,v)=>{
    const t=(u-.5)*TAU,q=.5+.5*sin(t),f=cos(t);
    const [h,a,b,z0,z1,depth]=loft(earProfile,v);
    const drape=sat(.08,.47,v),tip=sat(.62,.92,v);
    const offset=(.51+.49*side)*.091;
    const ridge=.235+.092*cos(v*6.7+offset)+offset;
    const margin=gauss((q-.049)/.069);
    const rib=gauss((q-ridge)/.16);
    const channel=gauss((q-ridge-.18)/.135);
    const trough=gauss((q-.70-.12*cos(v*4.3+side*.89))/.149);
    const lip=sin(PI*v)*(.72+.28*drape)*(1-.46*tip);
    const pocket=gauss((q-.67)/.19,(v-.35-.19*(q-.5))/.119);
    const rootFold=gauss((q-.49+.37*v)/.131,(v-.249)/.164);
    const roll=depth*(.76*rib-.54*channel-.63*trough+.277*gauss((q-.86)/.145))*drape*(1-.76*tip)
      +9.37*rootFold-9.12*pocket;
    const wave=sin(v*10.77+side*.83+q*1.31)*lip;
    const x=side*(lerp(a,b,q)+side*drape*2.18+.33*depth*f+.21*roll+
      3.27*wave+.32*side*roll*tip+2.73*margin*lip+
      (3.14+side*2.19)*sin(8.76*v)*sat(.31,.94,q)*lip);
    const y=h+side*(2.08-5.64*v)+4.23*wave+.478*roll-.171*depth*f
      -6.65*lip*gauss((q-.53)/.32)+side*3.12*tip*(1-tip)*(2*q-1)
      -5.81*rootFold+3.4*pocket;
    let z=lerp(z0,z1,q)+depth*spow(f,.91)+roll+3.43*side*drape+4.74*gauss((v-.19)/.124)+
      depth*.137*sin(v*11.34+q*6.83+side*.88)*drape+
      lip*(5.12*margin-3.17*gauss((q-.14)/.072))+2.62*tip*sin(q*PI)*lip;
    const rootBlend=sat(.34,.136,v)*sat(83,64,abs(x))*sat(-.22,.61,f);
    if(rootBlend>.001)z=lerp(z,faceAt(x,y)+1.6+2.13*wave,.71*rootBlend);
    const inside=sat(.16,-.32,f),edge=1-sat(.02,.53,abs(f));
    const marbling=clamp(.293+.29*sat(.023,.58,q)+.135*gauss((q-.7)/.43,(v-.36)/.29)
      +.167*fleck(x*.13,y*.063,z*.09)+.105*sin(19*q+9*v+side*.53));
    let c=mix(sable,copper,marbling);
    c=mix(c,sable,.43*gauss((q-.088)/.123,(v-.24)/.18));
    c=mix(c,[.713,.218,.068],.37*gauss((q-.069)/.094,(v-.59)/.27));
    c=mix(c,umber,.37*sat(.32,.93,v));
    c=mix(c,[.242,.073,.054],.72*inside);
    c=mix(c,sable,clamp(.384*sat(.693,.973,v)+.24*channel+
      (side<0?.11:.289)*sat(.244,.82,v)+.147*trough));
    c=mix(c,copper,.36*rootBlend);
    const sheen=.939+.14*wave+.273*rib-.176*trough-.21*channel+
      .137*margin+.184*edge-.16*inside-.29*pocket+.21*rootFold;
    // Travel down the leather, curving into the rolled leading margin.
    const comb=t*.398+.046*sin(8*v+q*2.63)+.082*margin*lip;
    return [x,y,z,scale(c,grain(x,y,z)*sheen),comb,1.81*v+.124*q];
  },coat,side===1);
  m.fur(ear,4360,(x,y,z,i)=>{
    const arc=(i%(segments+1)/segments-.5)*TAU;
    const q=sin(arc),front=cos(arc);
    const leading=sat(-.47,-.92,q);
    const base=sat(-37,36,y),tip=sat(-35,-119,y);
    const edge=(1-abs(front))**2,lock=sin(.113*x-.14*z+.024*y);
    return [side*(.61*base-.79*tip+.12*lock+.23*leading),-1,
      -.21+.14*lock+.41*tip*q+.35*leading,
      7.22+1.97*tip+2.36*edge+1.21*lock,.431+.08*edge,.257+.133*edge];
  },.423,(x,y,z,i)=>{
    const front=cos((i%(segments+1)/segments-.5)*TAU);
    return (front<0?.31:1.11)+1.72*sq(1-abs(front))+.46*sat(-49,-114,y);
  });
  m.fur(ear,428,(x,y,z)=>{
    const tuft=sin(.313*x+.212*z-.176*y);
    return [-side*(1.06+.31*tuft),.47+.51*tuft,.37,8.62+1.49*tuft,.471,.42];
  },.34,(x,y,z)=>sat(104,66,abs(x))*sat(24,54,y)*sat(-3,21,z),rng(side<0?66463:46348));
  return pivot;
}

// A second, softer motion at the tip of each ear. Relative morph targets
// keep the root sewn to the head, including the small silhouette hairs.
function earFlex(pivot,side,anchor) {
  const pinna=pivot.getObjectByName('Ear fold');
  const p=pinna.geometry.attributes.position;
  let end=0;
  for(let i=1;i<p.count;i++)if(p.getY(i)<p.getY(end))end=i;
  anchor.position.fromBufferAttribute(p,end);
  const patches=[];
  pivot.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const geo=mesh.geometry, p=geo.attributes.position, n=geo.attributes.normal;
    const attrs={position:[],normal:[]};
    for(let axis=0;axis<3;axis++){
      const pos=new Float32Array(p.count*3),nor=new Float32Array(p.count*3);
      for(let i=0;i<p.count;i++){
        const v=clamp((35-p.getY(i))/161), d=v*v;
        // Independent torsion about the hanging cartilage. The near
        // edge rolls towards the cheek as the ear leans into a stroke.
        if(axis===2){
          const turn=.467*side*sat(.03,.841,v),s=sin(turn),c=cos(turn)-1;
          const x=p.getX(i)-side*(106.7+8.2*sin(v*2.35)),z=p.getZ(i)-25.3-13.8*v;
          const nx=n.getX(i),nz=n.getZ(i);
          pos[3*i]=c*x+s*z;pos[3*i+2]=c*z-s*x;
          nor[3*i]=c*nx+s*nz;nor[3*i+2]=c*nz-s*nx;
          continue;
        }
        const roll=axis===0?.59*v:-.77*v;
        const edge=abs(p.getX(i))-113;
        const dx=axis===0?43:side*(2.36-.381*(p.getZ(i)-27));
        const dy=axis===0?side*(9.3+.107*edge):5.2+.15*edge;
        const dz=axis===0?1.76:-52+.453*edge;
        pos[3*i]=dx*d;pos[3*i+1]=dy*d;pos[3*i+2]=dz*d;
        const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
        const c=cos(roll),s=sin(roll);
        if(axis===0){
          nor[3*i]=nx*(c-1)-ny*s;nor[3*i+1]=ny*(c-1)+nx*s;
        } else {
          nor[3*i+1]=ny*(c-1)+nz*s;nor[3*i+2]=nz*(c-1)-ny*s;
        }
      }
      attrs.position.push(new THREE.BufferAttribute(pos,3));
      attrs.normal.push(new THREE.BufferAttribute(nor,3));
    }
    geo.morphAttributes=attrs;
    geo.morphTargetsRelative=true;
    mesh.updateMorphTargets();
    patches.push(mesh);
  });
  const sway=track(),sweep=track(),curl=track();
  return (x,z,twist,dt,wet)=>{
    function swing(st,target,speed) {
      const omega=speed*(1-.128*wet),damp=omega*(.48+.059*wet);
      const w=sqrt(omega*omega-damp*damp),r=st.x-target;
      const k=exp(-damp*dt),a=cos(w*dt),b=sin(w*dt)/w;
      st.x=target+k*(r*a+(st.v+damp*r)*b);
      st.v=k*(st.v*a-(st.v*damp+r*omega*omega)*b);
    }
    swing(sway,x,18.5+side*1.5);swing(sweep,z,16.8+side*.9);
    swing(curl,twist,23.2-side*1.84);
    for(const mesh of patches){
      mesh.morphTargetInfluences[0]=clamp(sway.x,-.89,.89);
      mesh.morphTargetInfluences[1]=clamp(sweep.x,-.94,.94);
      mesh.morphTargetInfluences[2]=clamp(curl.x,-.81,.85);
    }
    pinna.getVertexPosition(end,anchor.position);
  };
}

// The brisket slopes down and back into cover. It broadens below the
// collar, with the near scapula crouched slightly ahead of its opposite.
const neckProfile=[
  [-584,1,-31,-163,1],[-498,83,-33,-149,94],[-384,101,-34,-127,122],
  [-287,108,-29,-108,137],[-236,116,-26,-91,146],[-196,112,-25,-79,142],[-169,104,-23,-72,134],
  [-142,90,-19,-68,119],[-110,78,-9,-59,101],[-61,78,-3,-41,90],
  [-18,62,0,-42,51],[16,1,0,-54,1]
];
const backProfile=[
  [-563,2,-33,-236,6],[-477,73,-38,-233,131],[-382,92,-41,-226,161],
  [-259,101,-38,-223,163],[-185,95,-35,-212,151],[-139,84,-36,-203,147],
  [-113,69,-38,-193,127],[-98,49,-39,-191,97],[-87,28,-37,-194,48],[-84,1,-39,-201,.1]
];
// The shoulder sling and collar are cut from the same parameterisation
// as the coat. Their bindings lie against the ribs even in a deep lean.
function brisket(t,row,pad=0) {
  const [y,r,cx,cz,d]=row;
  const shoulder=gauss((abs(t)-1.08)/.42,(y+212+13*sin(t))/51);
  const pinch=gauss((y-sling(t))/(strapHalf(t)+2));
  const roll=gauss((abs(y-sling(t))-strapHalf(t)-7.5)/6.43);
  const belt=-9.41*pinch+2.36*roll;
  const x=cx+(r+shoulder*6+pad+belt)*sin(t);
  const crest=gauss((t-.138)/.433,(y+165)/65);
  const hollow=gauss((abs(t)-.69)/.216,(y+199)/58);
  const z=cz+(d+10.1*shoulder-11*hollow+8*crest+pad+belt)*cos(t);
  return [x,y,z,shoulder,hollow];
}
function bibAt(t,h,pad) {
  let a=0,b=1;
  for(let i=0;i<13;i++){
    const q=(a+b)*.5;
    if(loft(neckProfile,q)[0]<h)a=q;else b=q;
  }
  return brisket(t,loft(neckProfile,.5*(a+b)),pad).slice(0,3);
}
const sling=t=>-243+78*(1-gauss(t/.934))+6*sin(t)-44*sat(1.21,2.67,abs(t));
const strapHalf=t=>13.7+15.4*sat(1.03,2.64,abs(t));
function trunk(body,m,coat,skin,grainTex) {
  const back=m.surface(body,'Saddle',78,37,(u,v)=>{
    const t=(u-.5)*TAU,[y,r,cx,cz,d]=loft(backProfile,v);
    const ridge=gauss((t+.807)/.462,(y+129)/62);
    const blade=gauss((t+1.43)/.59,(y+132-28*sin(2.32*t))/48);
    const fold=sin(8.63*t+.129*y+.61*sin(.11*y-3*t));
    const scruff=(fold*2.38+1.9*sin(.28*y+5.44*t))*sat(-173,-99,y)*sat(-.6,-1.29,t);
    const x=cx+(r+4.38*ridge+9.21*blade+scruff)*sin(t),z=cz+(d+8.3*ridge+scruff)*cos(t);
    const blaze=11.74*fleck(x*.24,y*.15,z*.12)+7.2*fleck(x*.086,y*.09,z*.11);
    const marking=sat(-39,41,-y-151+65*cos(t+.37)+blaze)*sat(-287,-158,z);
    const furrow=gauss((t+1.94+.003*y)/.143,(y+139)/46);
    const flash=sat(-16,17,z+213+.47*(y+131)+blaze+8.97*sin(.09*y+.037*z));
    let c=mix([.116,.053,.027],charcoal,.54+.21*fleck(x*.11,y*.135,z*.092));
    const dark=sat(-12,18,-z+.35*y-129+14.7*sin(t*5.22+.031*y)+blaze);
    c=mix(c,mix(umber,copper,.13+.32*blade),clamp(.57*marking+.64*blade+.23*ridge));
    c=mix(c,sable,.84*dark);
    c=mix(c,cream,.36*flash*sat(-.9,-1.23,t)*sat(-1.84,-1.46,t)*sat(-135,-186,y));
    const h=.22+.57*sat(-257,-82,y)+.121*blade-.26*furrow+.081*fold;
    return [x,y,z,scale(c,grain(x,y,z)*h),t*1.43+.074*sin(.043*y+.67*t),y*.012+.067*cos(t-.078*y)];
  });
  m.fur(back,4870,(x,y,z)=>{
    const wave=sin(.103*y-.079*z+.52*sin(x*.11));
    return [-.46+.11*wave,-.87-.22*wave,-.59+.12*sin(.13*x),8.23+wave*1.92,.426,.294+.084*wave];
  },.29,(x,y,z)=>.061+sat(-259,-118,y)*sat(-347,-215,z)*sat(38,-91,x),rng(8056));
  // Keep the leather against the particular cross-section it wraps.
  // The crimped hairs above the strap hide a little of its rolled edge.
  const throat=t=>-122.5+20.1*cos(t)+6.6*sin(t)+3.34*cos(t*2.1);
  const neck=m.surface(body,'White bib',68,59,(u,v)=>{
    const t=(u-.5)*TAU;
    const [x,y,z,shoulder,hollow]=brisket(t,loft(neckProfile,v));
    const bib=sat(-128,-190,y);
    const stripe=sat(.48,.69,cos(t-.15)+.106*fleck(x*.36,y*.14,z*.15)+.081*fleck(x*.08,y*.094,z*.11)-.26*bib);
    const saddle=sat(.21,-.47,cos(t)+.12*sin(3.6*t)+.104*fleck(x*.16,y*.11,z*.24));
    const russet=mix(umber,copper,.19+.64*shoulder);
    const patches=gauss((t+1.07-.21*sin(.068*y))/.237,(y+192)/42);
    const white=clamp(stripe+.7*sat(.275,.697,patches+.216*fleck(x*.111,y*.11,z*.077)));
    const c=mix(mix(russet,sable,saddle),cream,white);
    const crease=gauss((y-throat(t)+13)/10);
    const ao=.051+(.46+.067*sat(.08,1,cos(t-.26)))*gauss((y+159)/84)*(1-.47*crease-.24*hollow);
    const press=gauss((y-sling(t)+4)/(strapHalf(t)+6.7));
    return [x,y,z,scale(c,grain(x,y,z)*ao*(1-.74*press)),t*1.19-.047*sin(y*.066+t),y*.0094];
  });
  m.fur(neck,4550,(x,y,z)=>[x*.004+.21*sin(y*.047)-.15,-1,-.26,
    10.2+3.46*gauss((y+155)/27),.59,.39],.41,(x,y,z)=>(z<0?.61:1.47)*(.18+gauss((y+152)/72)));
  m.fur(neck,974,(x,y,z)=>[x*.012-.16,-1,.38,10.42,.481,.47],.39,
    (x,y,z)=>sat(-25,31,z)*gauss((y+84-.076*x)/12.24),rng(90627));
  // Longer broken locks curl out over the binding at the near shoulder.
  // Their growth changes direction around the high part of the scapula.
  m.fur(neck,1094,(x,y,z)=>{
    const row=sin(.097*x-.107*z+.218*y+.72*cos(.23*z));
    return [-.76+.31*row,-1+.26*row,.47+.69*row,14.67+4.6*row,.46,.473];
  },.34,(x,y,z)=>sat(-27,-113,x)*gauss((y+129-.193*z)/19)*sat(-142,-83,z),rng(60198));
  // Worn russet collar. Narrow rolled edges rather than a floating ring.
  const band=node(body,'Leather collar');
  const strapPoint=(t,y,r)=>bibAt(t,throat(t)+.716*y,(r-1)*88+1.56);
  const leather=new THREE.MeshStandardMaterial({map:grainTex,bumpMap:grainTex,
    bumpScale:.00059,roughness:.53,vertexColors:true});
  const strap=[[-17,1.002],[-16,1.04],[-14,1.042],[-11,1.026],[11,1.026],[14,1.042],[16,1.04],[17,1]];
  m.surface(band,'Collar strap',68,12,(u,v)=>{
    const t=(u-.5)*TAU,[y,r]=loft(strap,v),[x,h,z]=strapPoint(t,y,r);
    const c=mix([.193,.042,.019],[.089,.018,.009],sat(11,15,abs(y)));
    return [x,h,z,scale(c,grain(x,y,z)*(.123+.388*sat(.21,1.08,abs(t)))),t*2.25,y*.027];
  },leather);
  const detail=[];
  for(const s of [-1,1]){
    for(let i=-14;i<=13;i++){
      const points=[0,.03,.058].map(da=>{
        const t=i*.096+da;
        return strapPoint(t,s*10.6,1.031);
      });
      detail.push({points,radius:.59,tint:scale([.31,.184,.084],.36+.51*sat(1,7,abs(i)))});
    }
  }
  strokes(band,'Waxed thread',detail,skin,3,4);
  // The buckle sits to the left of the throat, mostly hidden by the jaw.
  const brass=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.53});
  const bucklePt=(t,y,d=0)=>strapPoint(t,y,1.058+d*.012);
  const rim=[[-.75,-12],[-.74,-16],[-.68,-17],[-.44,-17],[-.39,-14],
    [-.39,13],[-.41,17],[-.70,17],[-.75,12],[-.75,-12]];
  const patina=t=>mix([.162,.078,.027],[.53,.294,.096],.43+.29*sin(t*27)+.18*sin(t*66));
  strokes(band,'Aged brass slide',[
    {points:rim.map(([t,y])=>bucklePt(t,y)),radius:2.13,tint:patina},
    {points:[bucklePt(-.54,17),bucklePt(-.544,1,1.2),bucklePt(-.54,-17)],radius:1.82,tint:patina},
    {points:[bucklePt(-.56,1,2.1),bucklePt(-.46,2,2.7),bucklePt(-.38,1.4,1.5)],radius:1.37,tint:patina}
  ],brass,23,6);
}

function weave(random) {
  const n=128,data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=i+1.82*sin(j*PI/8),y=j+1.16*sin(i*PI/8);
    const over=(floor(x/8)+floor(y/8))&1;
    const stem=over?sin(y*PI/8):sin(x*PI/8);
    const warp=over?sin(x*PI/8):sin(y*PI/8);
    const height=.016+.68*pow(abs(stem),1.39)+.248*abs(warp)+.12*abs(stem*warp);
    const speck=(random()-.54)*.4;
    const k=clamp(height+speck)*255;
    data.set([k,k,k,255],4*(j*n+i));
  }
  const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  tex.name='Birch • linen weave';
  return tex;
}
// A continuous strip of oilcloth broadens around the rear of the ribs.
// Both cords follow its bound edges to the bottom of the white bib.
function vest(chest,m,random,skin){
  const fabric=weave(random);
  const canvas=new THREE.MeshStandardMaterial({map:fabric,bumpMap:fabric,bumpScale:.00094,
    vertexColors:true,roughness:.92});
  const binding=[.079,.041,.024],linen=[.166,.128,.078];
  const point=(t,w,pad=0)=>{
    const fold=gauss((abs(w)-.865)/.116);
    const lift=3.79+1.52*fold+.41*cos(16*t+.21*w)+pad;
    return bibAt(t,sling(t)+strapHalf(t)*w,lift);
  };
  m.surface(chest,'Waxed canvas',104,12,(u,v)=>{
    const t=(u-.5)*TAU,w=2*v-1;
    const [x,y,z]=point(t,w,-4.43*sat(.869,1,abs(w)));
    const c=mix(linen,binding,sat(.70,.841,abs(w)));
    const light=(.77+.12*cos(t+.27))*(1+.118*sin(8*t+4*w));
    return [x,y,z,scale(c,grain(x,y,z)*light),t*2.93,w*strapHalf(t)*.019];
  },canvas);
  const cords=[];
  for(const s of [-1,1])cords.push({
    points:Array.from({length:49},(_,i)=>point(-1.98+3.96*i/48,s*.82,.214)),
    radius:1.29,tint:t=>scale(binding,.84+.19*sin(101*t))
  });
  strokes(chest,'Canvas piping',cords,skin,48,5);
}

function combineStatic(container,names) {
  const pieces=container.children.filter(o=>o.isMesh&&names.includes(o.name))
    .sort((a,b)=>names.indexOf(a.name)-names.indexOf(b.name));
  if(pieces.length<2)return;
  const first=pieces[0];
  const result=mergeGeometries(pieces.map(o=>o.geometry),false);
  if(!result)return;
  for(const part of pieces){
    if(part!==first)container.remove(part);
    part.geometry.dispose();
  }
  first.geometry=result;
}

// The very narrow strokes on the muzzle share the non-indexed
// guard-hair batch. The packed normals follow the same ear displacement.
function batchStrands(container) {
  const sets=[];
  container.traverse(mesh=>{if(mesh.isMesh&&mesh.name==='Guard hairs')sets.push(mesh)});
  for(const mesh of sets){
    const count=mesh.geometry.attributes.position.count;
    const parts=mesh.parent.children.filter(o=>o.name==='Whiskers');
    if(parts.length){
      const list=[mesh.geometry,...parts.map(o=>o.geometry.toNonIndexed())];
      const g=mergeGeometries(list,false);
      if(g){
        for(const part of parts){part.geometry.dispose();mesh.parent.remove(part)}
        for(const geometry of list)geometry.dispose();
        mesh.geometry=g;
      }
    }
    const g=mesh.geometry,normal=g.attributes.normal.array;
    flattenHairs(g,count);
    const traces=mesh.userData.lashes;
    if(traces){
      const drift=new Int8Array(normal.length);
      for(let i=0;i<traces.length;i+=4){
        const k=3*traces[i];
        for(let j=0;j<9;j++)drift[k+j]=Math.round(8*clamp(traces[i+1+(j%3)],-15.75,15.75));
      }
      g.setAttribute('lidDrift',new THREE.BufferAttribute(drift,3,true));
      delete mesh.userData.lashes;
    }
    const packed=new Int8Array(normal.length);
    for(let i=0;i<normal.length;i++)packed[i]=Math.round(normal[i]*127);
    g.setAttribute('normal',new THREE.BufferAttribute(packed,3,true));
  }
}

// Skin, whiskers and individual hairs use the same muscle weights. They are
// evaluated on the GPU so the whole coat can move without a CPU reskin.
function facialRig(head) {
  const signals={value:new THREE.Vector4()};
  const lids={value:new THREE.Vector2()};
  const vertex=`
    uniform vec4 dogMuscles;
    attribute vec4 dogWeights;
    attribute vec3 dogShift,dogBend;
  `;
  const move=`
    #include <begin_vertex>
    float side=position.x<0.?-1.:1.;
    float brow=side<0.?dogMuscles.x:dogMuscles.y;
    float fold=dogWeights.x*brow;
    float corner=dogWeights.z*dogMuscles.w;
    transformed+=dogShift*(31.75*dogMuscles.z);
    transformed.x+=side*(-1.58*fold+2.95*corner);
    transformed.y+=6.34*fold+10.18*corner;
    transformed.z+=.81*fold-6.82*corner;
  `;
  const attach=(shader,shade)=>{
    shader.uniforms.dogMuscles=signals;
    shader.vertexShader=vertex+shader.vertexShader.replace('#include <begin_vertex>',move);
    if(shade)shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      float pressure=dogWeights.w*dogMuscles.z;
      vColor.rgb*=1.-pressure*.37;
    `).replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      objectNormal+=dogBend*(2.015873*dogMuscles.z);
    `);
  };
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  depth.onBeforeCompile=s=>attach(s,false);
  for(const o of head.children) {
    if(!o.isMesh||!['Guard hairs','Skull and flews'].includes(o.name))continue;
    const g=o.geometry,p=g.attributes.position,attr=new Uint8Array(4*p.count);
    for(let i=0;i<p.count;i++) {
      const x=abs(p.getX(i)),y=p.getY(i),z=p.getZ(i),j=4*i;
      const brow=browAt(x,y,z);
      const lip=sat(-69,-105,y)*sat(95,154,z);
      const corner=gauss((x-41)/17,(y+101)/21)*sat(76,122,z);
      attr[j]=255*brow;attr[j+1]=255*lip;attr[j+2]=255*corner;
      attr[j+3]=255*sat(-71,-113,y)*sat(84,131,z);
    }
    g.setAttribute('dogWeights',new THREE.BufferAttribute(attr,4,true));
    bindBite(g);
    o.material=o.material.clone();
    o.material.onBeforeCompile=s=>{
      lightFur(s,'face');attach(s,true);
      if(g.attributes.lidDrift){
        s.uniforms.dogShut=lids;
        s.vertexShader=`
          uniform vec2 dogShut;
          attribute vec3 lidDrift;
        `+s.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          transformed+=15.875*lidDrift*(position.x<0.?dogShut.x:dogShut.y);
        `);
      }
    };
    o.material.customProgramCacheKey=()=>'houndFaceHair';
    if(o.castShadow)o.customDepthMaterial=depth;
  }
  return {muscles:signals.value,lids:lids.value};
}

function spring(st,value,rate,dt) {
  const delta=value-st.x;
  const e=exp(-rate*dt);
  st.x=value+((st.v-delta*rate)*dt-delta)*e;
  st.v=(st.v*(1-rate*dt)+delta*rate*rate*dt)*e;
  return st.x;
}

// The eyes, skull, shoulder girdle and ear tips settle on different time
// scales. A closed-form damped response remains stable at uneven frame rates.
const track=()=>({x:0,v:0});
function settle(s,target,frequency,damping,dt){
  const a=frequency*damping,w=frequency*sqrt(1-damping*damping);
  const p=s.x-target,e=exp(-a*dt),c=cos(w*dt),k=sin(w*dt)/w;
  s.x=target+e*(p*c+(s.v+a*p)*k);
  s.v=e*(s.v*c-(s.v*a+p*frequency*frequency)*k);
  return s.x;
}
function blinkAt(t,peak,duration){
  const u=(t-peak)/duration;
  return exp(-u*u*(u<0?1.66:.82));
}
function cue(time,start,up,hold,down){
  const f=time-start;
  return sat(0,up,f)*(1-sat(up+hold,up+hold+down,f));
}

export function createDog() {
  const group=new THREE.Group();
  group.name='Birch';
  const sculpt=node(group,'Crouch');
  sculpt.scale.setScalar(S);
  const chest=node(sculpt,'Breath');
  const head=node(sculpt,'Head');
  const random=rng();
  const furMap=fibres(random);
  const coat=new THREE.MeshStandardMaterial({map:furMap,vertexColors:true,roughness:.94});
  coat.onBeforeCompile=lightFur;
  const skin=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62});
  const m=sculptor(random,coat);
  const grainTex=noseGrain(rng(51943));
  const withers=node(chest,'Base of neck',-11,-198,-127);
  const nape=node(withers,'Nape',11,198,127);
  trunk(nape,m,coat,skin,grainTex);
  const jacket=node(nape,'Shoulder harness');
  vest(jacket,m,rng(71242),skin);
  const sides=[-1,1];
  const aural=sides.map(track);
  cranium(head,m);
  const ears=sides.map(s=>pinna(head,m,s,coat));
  const eyes=sides.map(s=>makeEye(head,m,s,coat));
  const whiskers=whiskerPad(head,m,random,coat,skin);
  const {root:nose,planum}=leatherNose(head,m,grainTex);
  const {hinge,tongue,mouth}=lowerJaw(head,m,coat,skin);
  // The payload uses millimetres. Its origin is the compressed centreline
  // between the upper and lower jaws. Inherits the head's full transform.
  const mouthSocket=node(head,'Mouth socket',0,-129.25,154);
  mouthSocket.scale.setScalar(.001/S);
  m.finish();
  combineStatic(nape,['Saddle','White bib']);
  combineStatic(head,['Whiskers','Follicles','Lip margins']);
  combineStatic(nape.getObjectByName('Leather collar'),['Aged brass slide','Waxed thread']);
  batchStrands(sculpt);
  const support=cupMandible(hinge);
  const {muscles,lids}=facialRig(head);
  mouthSocket.userData.grip=jawImprint(head,hinge);
  const waterAnchors=ears.map((ear,i)=>node(ear.getObjectByName('Auricle'),
    i===0?'Left ear tip':'Right ear tip'));
  const flex=ears.map((pivot,i)=>earFlex(pivot,sides[i],waterAnchors[i]));
  const weather=createDogWeather(sculpt,waterAnchors,muscles,whiskers);
  const sx=track(),sy=track(),sj=track(),earTrail=track(),twist=track();
  const listen=track(),surprise=track(),show=track(),pace=track();
  const eyeX=track(),eyeY=track(),bodyRise=track();
  const touch=track(),handSide=track(),sigh=track(),drape=track();
  let stroked=-99,unpatted=-99,prevPet=0,palmSide=1;
  const balance=track(),pointing=track(),earWeight=[track(),track()];
  const tether=V();
  let ready=false,lowSince=-99,lastCarry=0,released=-99,raised=-99,heard=-99;
  let lastVelocity=0,lastFlinch=0,lastYaw=0;
  let shakePhase=-1,called=-99,previousCall=0,visits=0;
  let brushed=-99,brushSide=1,previousNoise=0;
  function update(t,dt,state={}) {
    dt=clamp(dt,0,.091);
    const rise=clamp(state.rise??1,0,1.16),wind=state.wind??.55;
    const lookX=clamp(state.lookX??0,-1,1),lookY=clamp(state.lookY??0,-1,1);
    const carry=clamp(state.carry??0),fetch=clamp(state.fetch??0);
    const rain=clamp(state.weather?.rain??0),wet=clamp(state.weather?.wet??0);
    const gust=clamp(state.weather?.squall??0);
    const flinch=clamp(state.flinch??0),proud=clamp(state.proud??0);
    const curious=clamp(state.curious??0,-1,1),joy=clamp(state.joy??0);
    const run=clamp(state.run??0),stride=state.stride??t*15.4;
    const shake=clamp(state.shake??0,-1,1),alert=clamp(state.alert??0);
    const quarry=state.side===-1?-1:1;
    const pet=clamp(state.pet??0);
    if(pet>.02&&prevPet<=.02)stroked=t;
    if(pet<.06&&prevPet>=.06)unpatted=t;
    prevPet=pet;
    if(pet>.01)palmSide=state.petSide===-1?-1:1;
    const velocity=clamp(state.vel??0,-5.5,5.5);
    if(!ready) {
      sx.x=eyeX.x=lookX;sy.x=eyeY.x=lookY;sj.x=joy;
      earTrail.x=bodyRise.x=rise;listen.x=curious;
      twist.x=lookX;pace.x=run;show.x=proud;
      surprise.x=flinch;lastVelocity=velocity;lastCarry=carry;
      touch.x=sigh.x=pet;handSide.x=palmSide;
      pointing.x=alert*(state.tracking??0);
      lastYaw=lookX*.63;ready=true;
    }
    if(lastFlinch<.13&&flinch>=.13)heard=t;
    if(lastCarry>.76&&carry<=.76)released=t;
    if(rise<.35)lowSince=t;
    if(rise>.59&&lowSince>raised)raised=t;
    lastFlinch=flinch;lastCarry=carry;
    group.visible=rise>.001;
    const at=t%13.72;
    const atHand=t-stroked;
    const rub=clamp(settle(touch,pet,19,.67,dt),0,1.07)*(1-flinch);
    const comfort=clamp(spring(sigh,rub,13,dt));
    const towards=clamp(spring(handSide,palmSide,21,dt),-1,1);
    const sink=sin(8.88*atHand-.41),nuzzle=rub*towards*(.88+.16*sink);
    const rebound=cue(t,unpatted,.107,.01,.31);
    const offerTime=t-raised;
    const handoff=cue(offerTime,.15,.164,.307,.16);
    const offerGaze=cue(offerTime,.61,.076,.158,.149);
    // A short inhalation expands the ribs, then the soft throat settles
    // over a longer exhalation. Stilling the breath precedes a point.
    const cycle=t*3.19+.39*sin(t*1.83)+.21*cos(.714*t);
    const point=clamp(settle(pointing,alert*(state.tracking??0)*(1-pet)*(1-fetch),14,.74,dt));
    const breath=(.846*sin(cycle)+.171*sin(2*cycle+.28)+.074*sin(3*cycle+.63))*(1-.48*point);
    const ribs=(.91*sin(cycle+.415)+.19*sin(2*cycle+1.134))*(1-.31*point);
    const rush=clamp(settle(pace,run,17,.82,dt));
    const happy=clamp(spring(sj,joy,15,dt));
    const startle=clamp(settle(surprise,flinch,28,.74,dt));
    const reveal=clamp(settle(show,proud,17,.71,dt));
    const trackDuck=fetch*(1-carry);
    // A wet hound braces, turns its head, then unwinds the motion into
    // its shoulders. The pinnae lag behind the skull, swinging away
    // from the cheeks at peak speed before falling under their own weight.
    if(state.shakeOff>=0)shakePhase=clamp(state.shakeOff);
    else if(shakePhase>0&&shakePhase<1)shakePhase=clamp(shakePhase+dt/.68);
    else shakePhase=-1;
    const p=shakePhase;
    const loose=(1-startle)*(1-rush)*(1-trackDuck)*(1-carry);
    const readyToShake=loose*(1-clamp(rub))*sat(.49,.89,rise);
    const wring=readyToShake*cue(p,0,.102,.681,.217);
    const dip=readyToShake*cue(p,0,.112,.012,.21);
    const whip=readyToShake*cue(p,.073,.12,.343,.304);
    const ripple=readyToShake*cue(p,.166,.117,.321,.325);
    const dryOff=readyToShake*cue(p,.676,.141,.049,.134);
    const twistPhase=TAU*(3.86*p-.37*p*p)-1.22;
    const snap=whip*sin(twistPhase);
    const fling=whip*cos(twistPhase);
    const shoulder=ripple*sin(twistPhase-1.06);
    const shield=readyToShake*cue(p,.052,.078,.513,.168);
    const free=loose*(1-wring);
    // One ear leads. The muzzle then leans in to meet the caller.
    const callSignal=clamp(state.ownerCall??0);
    if(callSignal>.019&&previousCall<=.019){called=t-.059;visits++}
    previousCall=callSignal;
    const question=t-called;
    const requestSide=visits%2?-1:1;
    const ask=callSignal*free*(1-clamp(rub));
    // When grass rustles, the eyes dart before the neck turns. A separate
    // spring on each ear keeps the far ear quiet and lets the near ear
    // finish settling when a second brush arrives on the opposite side.
    const noise=clamp(state.hear??0),towardSound=state.hearSide===-1?-1:1;
    if(noise>.014&&(previousNoise<=.014||towardSound!==brushSide||
        (t-brushed>.43&&noise>previousNoise+.017))){
      brushed=t-.013;brushSide=towardSound;
    }
    previousNoise=noise;
    const soundAge=t-brushed;
    const earSignal=sqrt(noise)*(1-startle)*(1-rush)*(1-wring)*(1-ask)*
      (1-clamp(rub))*(1-.69*carry);
    const glanceAtGrass=clamp(1.24*earSignal)*(1-sat(.118,.308,soundAge));
    const hear=ask*cue(question,.047,.114,.164,.175);
    const inspect=ask*cue(question,.495,.131,.143,.229);
    const hope=ask*cue(question,.969,.177,.19,.369);
    const reply=ask*cue(question,1.513,.153,.201,.197);
    const owner=free*(1-sat(.13,.6,Math.hypot(lookX,lookY)))*(1-.59*sat(.44,.9,alert))*(1-ask);
    const catchBreath=cue(t,released+.14,.14,.48,.47)*owner;
    const hearing=cue(t,heard+.18,.17,.35,.39);
    const pop=cue(t,raised,.12,.033,.31);
    // A short pair of exploratory glances, an ear lifting to a sound, then a
    // deliberate inclination of the head. Sustained tracking takes priority.
    const dart=owner*(1.34*cue(at,.31,.074,.21,.12)-1.17*cue(at,1.61,.071,.21,.15)
      +2.26*cue(at,4.94,.089,.37,.14)-1.43*cue(at,10.09,.078,.28,.13));
    const tiltRequest=.79*cue(at,.43,.31,.29,.29)-.49*cue(at,1.44,.24,.22,.37)
      -.92*cue(at,5.1,.27,.47,.34)+.66*cue(at,10.18,.27,.6,.35);
    const tiltGoal=clamp(curious+owner*lerp(tiltRequest,.21*curious,
      sat(.06,.29,abs(curious)))-.55*hearing,-1,1);
    const tilt=settle(listen,tiltGoal,14,.68,dt);
    // The opening butterfly has a timed hover and reacts to each sniff.
    // Let the encounter disappear immediately if a shot starts a fetch.
    const insect=clamp(state.insect??0)*free*(1-clamp(rub));
    const recoil=insect*cue(t,2.89,.223,.22,.274);
    const study=insect*cue(t,3.066,.148,.29,.192);
    const brace=insect*cue(t,3.477,.23,.211,.276);
    const sample=insect*(cue(t,3.118,.052,.021,.092)+.92*cue(t,3.303,.062,.021,.104));
    const sn=t-(state.sniffAt??-99),call=t-(state.barkAt??-99);
    const mote=state.fluff||0,wait=state.snort??-2;
    const puff=abs(mote)*gauss(wait/.055);
    const itch=abs(mote)*gauss((wait+.155)/.094);
    const followDown=mote*cue(wait,.034,.134,.047,.217);
    const inhale=sample+cue(sn,0,.044,.024,.095)*(1-insect)+
      .72*inspect*cue(question,.773,.041,.024,.091);
    const sniff=(inhale+.56*dryOff+(1-insect)*(-.43*gauss((sn-.148)/.036)+.15*gauss((sn-.204)/.041))+
      .16*breath+.37*owner*cue(at,.214,.08,.036,.09))*(1-.68*carry);
    const bark=cue(call,0,.039,.036,.11)*(1-carry);
    const close=gauss((call-.198)/.061)*(1-carry);
    const tuck=cue(call,0,.082,.129,.207);
    const greeting=at>.171&&at<.68&&owner>.36;
    const lickAge=sn>=.25&&sn<.85?sn-.25:
      (t-released>=.62&&t-released<1.22?t-released-.62:greeting?at-.188:at-7.81);
    // Between sustained bouts of panting, close the mouth for a breath.
    // Longer pauses clear the lip with a quick sideways lick.
    const waiting=owner*sat(.52,.861,happy)*(1-clamp(rub));
    const rest=waiting*clamp(cue(at,7.429,.284,.523,.437)+cue(at,11.414,.282,.312,.306)+
      cue(sn,-.13,.121,.19,.234));
    const whisk=ask*cue(question,.874,.142,.038,.227)*(1-insect);
    const flickLick=max(cue(t,3.451,.154,.024,.194)*insect,whisk);
    const lick=max(flickLick,waiting*cue(at,7.815,.157,.031,.163),cue(lickAge,0,.166,.031,.213)*owner*
      (1-sat(.36,.87,happy))*(1-tuck)*(1-clamp(rub))*(1-insect));
    const sweepAge=whisk>.001?(question-.874)/.407:flickLick>0?(t-3.451)/.372:lickAge/.41;
    const swipe=12.76*sin(PI*(clamp(sweepAge)-.48));
    const pant=.5+.5*sin(t*(18.29)+.93*sin(t*2.19));
    const smile=clamp(happy+.54*catchBreath+.33*owner*cue(at,6.51,.27,.67,.35)+
      .69*comfort+.21*rebound+.48*insect*(1-.91*study));
    const excited=smile*(1-carry)*(1-startle)*(1-wring)*(1-.916*hear-.561*inspect)*(1-.971*rest)*(1-.529*glanceAtGrass)
      *(1-ask*cue(question,.747,.104,.457,.184));
    const load=clamp(carry);
    const perched=load*sat(.48,.94,rise),showHeight=perched*max(0,rise-.916)*.57/S;
    const report=cue(t,raised+.258,.187,.083,.197)*perched;
    // Check the bird, draw it snugly into the mouth, then offer it higher.
    const check=offerGaze*perched*(1-comfort);
    const beam=cue(offerTime,.737,.228,.104,.28)*perched*(1-comfort);
    const grip=cue(offerTime,.58,.077,.044,.139)*perched;
    const vx=settle(eyeX,lookX,39,.78,dt),vy=settle(eyeY,lookY,39,.78,dt);
    const lx=clamp(settle(sx,lookX,13.8,.755,dt),-1.08,1.08);
    const ly=clamp(settle(sy,lookY,13.1,.77,dt),-1.05,1.05);
    const spine=clamp(settle(twist,lx,8.1,.83,dt),-1,1);
    const trail=rise-settle(earTrail,rise,16,.58,dt);
    const sag=rise-spring(bodyRise,rise,21,dt);
    const braking=clamp((lastVelocity-velocity)*.21,-1,1);
    lastVelocity=velocity;
    const vertical=clamp(velocity*.21,-1,1);
    const lift=sin(stride),double=cos(2*stride-.31),lope=sin(stride-.77);
    const bob=rush*(.73*double+.35*lope);
    const bobHead=rush*(.72*cos(2*stride-1.81)+.21*sin(stride-1.3));
    const cock=tilt*(1-.21*carry)*(1-.71*rush)*(1-.63*rub)*(1-wring);
    const still=free*(1-rub)*(1-ask)*(1-insect);
    const watch=still*(.48+.52*point);
    const observer=(1-startle)*(1-rush)*(1-wring)*(1-trackDuck)*(1-insect);
    const cameraYaw=clamp(state.eyeLine??0,-.209,.209);
    const cameraPitch=clamp(state.eyeHeight??.113,-.085,.32);
    const listenSide=.023*sin(2.73*t-.26)+.016*cos(t*4.13-.71);
    const yaw=(.665-.137*load)*lx*(1-.76*rub)*(1-.81*wring)+.054*owner*sin(1.72*t)+.036*dart-.121*nuzzle
      +.089*rush*lope-.082*startle+.062*trackDuck*sin(5.23*t)+.156*shake+.044*report*quarry+.294*snap+.146*fling-.081*dip+
        requestSide*(-.125*hear+.134*hope-.092*reply)+.38*observer*cameraYaw+.69*still*listenSide;
    const freePitch=-.075+.112*watch-.411*ly*(1-.873*wring)-.043*sniff+.017*breath
      +.23*(1-rise)+.193*trackDuck+.215*startle-.105*bark+.046*close-.055*lick
      -.079*vertical-.07*pop+.064*bobHead-.038*excited*pant+.069*recoil-.079*brace
      -.061*ask-.046*insect-.13*watch*sat(.42,.97,abs(lx));
    const deliveryPitch=-.086-.171*ly+.019*breath-.034*vertical+.041*bobHead
      -.044*reveal+.085*report+.054*shake;
    const pitch=lerp(freePitch,deliveryPitch,load)-.098*rub+.033*sink*rub+.035*rebound-.38*observer*(cameraPitch-.113)+
      .042*check-.044*beam+.224*dip+.116*whip+.043*whip*cos(twistPhase*2.1)-.048*dryOff+
      rain*.046*free+.039*hear-.045*hope+.069*itch-.082*puff-.043*abs(followDown);
    const roll=-.104*lx+.31*cock+.019*sin(t*3.17)+excited*.044*sin(t*7.6)-.352*nuzzle+.073*rebound*towards
      +still*(.066+.012*ribs-.018*cos(t*3.21))
      +.084*rush*lift+quarry*(.113*beam-.058*check-.068*load)+.071*startle-.167*shake+.964*snap-.139*dip+requestSide*(.059*hear+.064*reply);
    const turn=clamp((yaw-lastYaw)/max(dt,.009),-4,4);
    lastYaw=yaw;
    // A prone hound lies across the bed. One shoulder supports the turn,
    // the far side stays under cover as the muzzle reaches over the stems.
    const lean=spring(balance,free*(.69*nuzzle+.18*spine)+.23*shoulder,12.8,dt);
    const low=(1-.58*rush)*(1-.44*wring);
    const reach=low*(.716+.284*watch)+.089*point+.118*ly+.126*sniff;
    sculpt.position.set(0,.676-(1-rise)*.57,0);
    chest.rotation.set(-.196*low-.056*load+.046*bob-.052*pop+.063*whip+.017*ribs,
      .431*low+.179*spine+.113*rush*lift+.137*shoulder-.022*ribs,
      -.193*low-.064*spine-.034*tilt+.074*rush*lift+.218*shoulder-.048*lean+.022*ribs,'YXZ');
    chest.position.set(-11.2*low+13*spine+8.7*rush*lift+10.6*nuzzle+10.2*lean+8.31*brace-21.5*shoulder+2.37*ribs,
      -18.2*low+4.68*ribs-13.2*sag+2.1*inhale+3.6*bark+10.75*bob-8.47*startle-12.6*perched-.205*showHeight-6.8*dip-2.8*whip-4.7*comfort,
      12.1*reach+7.6*reveal+6.8*rush*lope+3.41*ribs-13.8*recoil+15.1*brace+10.1*ask+8.6*inspect);
    chest.scale.set(1+.074*low+ribs*.031,1+.014*ribs+.009*perched+.00061*showHeight,1+ribs*.029);
    withers.rotation.set(.028*ly+.029*sniff-.042*recoil+.038*brace+.021*reveal-.029*startle+.114*load,
      .088*lx+.027*shake-.049*nuzzle+.137*load,.09*roll-.039*lx-.072*nuzzle+.124*whip*sin(twistPhase-.53),'YXZ');
    withers.position.y=-198+8.22*reveal+2.39*sniff+3.66*rub+14.88*load;
    head.rotation.set(pitch,yaw,roll,'YXZ');
    // Pivot at the atlas behind the jaw, instead of spinning in eye space.
    tether.set(0,47,64).applyEuler(head.rotation);
    head.position.set(.57*tether.x+10.8*spine+7.8*rush*lope+sin(t*1.72)*2.1+32.7*nuzzle+quarry*(6.47*check-7.8*beam)-8.6*snap-requestSide*7.1*hope,
      .55*(tether.y-56.4)+breath*2.91+ly*4.11+excited*pant*3.1+trail*6.7+
        8.5*bobHead+9.8*pop-21.2*startle+18.74*reveal+13.1*carry-8.5*trackDuck-7.3*report+10.12*rub+5.29*rub*sink+5.29*check+3.4*beam-19.6*dip+5.74*dryOff-3.6*whip,
      34.1*reach+.57*(tether.z-55.6)+sniff*7.41+breath*3.21+trail*7.4+6.94*bark
        +9.45*rush*lift-16.7*startle+14.6*trackDuck+16.6*reveal+15.9*report+21.8*rub-27.3*recoil+18.7*brace+9.7*beam-9.5*whip+14.4*dip+20.3*ask+17.8*inspect);
    const opening=-.079+.004*breath+excited*(.333+.095*pant)+.133*rush*(1-load);
    const jaw=lerp(lerp(lerp(opening,.393,bark),-.017,close),.163,lick);
    const pressure=gripAngle+.009*breath+.007*reveal+.013*bobHead+.012*shake-.017*grip;
    articulate(hinge,lerp(jaw,pressure,load),load);
    // Fill out the corner of the cheek and fold the chin under the keel.
    support(load*(1+.057*grip));
    mouthSocket.position.set(1.84*quarry*load,-102.4-32.6*load-(.58*breath+.94*reveal+.98*bobHead)*load+1.21*grip,
      157-13.2*load+.73*breath*load-1.61*grip);
    mouth.scale.y=1.21+max(0,hinge.rotation.x)*4.06;
    const out=max(sat(.33,.822,excited)*(1-.87*tuck),.246*sat(.049,.23,hinge.rotation.x))*
      (1-sat(0,.22,carry))*(1-sat(.02,.47,lick));
    const flickSide=whisk>.001?requestSide:cos((flickLick>0?3.451:t-lickAge)*.65)>0?1:-1;
    const hang=settle(drape,clamp(-1.42*roll+.472*sin(1.23*t)+.152*sin(3.31*t)-.076*turn,-1,1),
      13.6,.54,dt);
    tongue(t,hinge.rotation.x,pant,out,lick,flickSide,swipe,hang);
    nose.scale.set(.928+.024*sniff+.042*puff,.981-.014*sniff-.038*itch,1+.021*sniff);
    const flare=.17*breath+.81*sniff+.193*excited*pant+.49*itch+.64*puff+.22*bark+.169*grip;
    const lag=.067*sin(4.12*t)+.171*sniff*sin(t*17.2)+.147*itch-.085*grip;
    planum.morphTargetInfluences[0]=clamp(flare-lag,-.25,1);
    planum.morphTargetInfluences[1]=clamp(flare+lag,-.25,1);
    nose.position.y=-56+1.68*sniff+.91*lick+1.98*itch-1.67*puff;
    nose.rotation.z=.021*sniff-.036*lick;
    const blink=max(shield,.72*puff,
      .23*bark,.23*inhale,.414*lick,1.08*startle,.45*sat(.09,.47,-trail),
      .19*excited*(.5+.5*pant),.038*reveal,.19*abs(shake),.63*flickLick);
    const attention=clamp(.23*abs(sx.v)+.19*abs(sy.v)+.41*load+.51*trackDuck+hearing+.56*alert);
    const dilation=.49*attention+.47*excited+.23*owner-.41*reveal;
    // Look toward the bird first. Check the handler's eyes as the load
    // comes forward, steal a side glance, and restore direct eye contact.
    const lock=perched*(.33+.49*handoff+.31*sat(.85,1.1,offerTime))*
      (1-.67*sat(.17,.66,abs(lookX)));
    const exFree=lerp(clamp(vx*8.86-lx*4.43+dart,-6.24,6.24),-yaw*11.83+.36*quarry,lock)+
      .239*sin(2.91*t)+quarry*(2.66*check-.97*handoff*perched)+2.42*nuzzle;
    const eyFree=lerp(clamp(vy*6.74-ly*3.41+1.82*startle,-4.45,5.48),
      .26+10.28*(pitch+.125)+.79*reveal,perched)+.37*breath-3.11*check-.66*perched*handoff;
    const ex=lerp(lerp(exFree,-yaw*10.7+requestSide*(.76*hear-1.86*hope+.39*reply),ask),
      5.43*brushSide,glanceAtGrass);
    const ey=lerp(lerp(eyFree,.67+10.42*(pitch+.156)-1.26*inspect+.93*hope,ask),-1.74,glanceAtGrass);
    let left=0,right=0;
    for(let i=0;i<2;i++){
      const side=sides[i];
      const earSignalOnSide=side===brushSide?earSignal:0;
      const cup=clamp(settle(aural[i],earSignalOnSide,51,.707,dt),0,1.07);
      const pulse=cup*cos((soundAge-.126)*25.67)*gauss((soundAge-.126)/.185);
      const rainHit=rain*cue((t+.42*i)%(i===0?4.23:3.41),1.45,.036,.048,.112);
      const flick=pow(max(0,cos(t*1.79+side*1.37)),35)*sin(t*23.4+side)+.79*rainHit+.516*pulse
        +.65*bark-.26*close+.23*sniff*side+.42*pop+.43*hearing*side+.69*shake*side-.38*recoil*side+.28*brace+
          (side===quarry?.47:-.16)*beam*sin((offerTime-.74)*18.6);
      const high=side*tilt+side*requestSide*(.51*hear-.31*reply);
      const press=rub*(.5+.5*side*towards);
      const perk=clamp(.38*attention+.72*max(0,high)+.58*pop+.45*reveal+.49*hear+.28*hope);
      const weight=clamp(settle(earWeight[i],.78*trail+.112*sy.v+.37*flick+side*.089*turn+.216*press,
        i?16.41:18.63,.464+.192*wet,dt),-1,1);
      ears[i].position.set(side*(72-2.6*perk-4.1*whip-3.9*cup),39+6.93*perk+8.23*cup-4.78*startle-2.77*rush*lift*side-11.6*press-2.32*wet-4.18*whip,-.8*perk-8.9*press+4.62*whip+5.19*cup);
      ears[i].rotation.set(
        .097*ly+.17*trail+.026*sy.v+.027*sin(3.83*t+side)+.071*flick+.146*weight
          +.156*rush*sin(stride-.45*side)+.16*startle+.277*press+.339*fling*side+.126*snap+.21*hear*side*requestSide-.182*cup,
        -.093*lx-.032*turn+side*(.051*perk-.146*press+.145*cup-.071*watch)-.21*fling,
        -.391*roll-.394*fling+.055*gust-.046*watch+side*(-.041+.091*max(0,trail)+.031*wind*sin(4*t+side)+.081*flick+.097*weight+
          .062*excited*(pant-.36)+.058*perk+.13*startle+.147*rush*(.5+.5*double)-.175*press+.108*rebound+.558*whip+.287*abs(fling)-.039*wet+.211*cup*(1-.34*sat(.169,.39,soundAge))),
        'ZXY');
      flex[i](
        -.64*roll-.064*turn+.169*gust-.418*fling+side*(.62*max(0,trail)+.29*flick+.143*wind*sin(4*t+side)+
          .34*excited*(pant-.42)+.33*perk+.65*rush*sin(stride*2-.39*side)+.61*braking-.25*press+.39*rebound+.33*whip-.16*dryOff+.364*cup),
        .82*trail+.114*sy.v-side*.126*turn+.32*flick+.082*sin(3.15*t+side)+
          .091*wind*sin(5.14*t)+.89*rush*sin(stride*2-1.46+.29*side)+.67*startle+.55*snap*side-.291*cup,
        -.76*press+.49*cup+.23*rebound+.119*side*turn-.58*side*fling+
          .174*flick-.172*wet+.104*wind*sin(4.8*t+side)+.23*trail,dt,wet);
      const brow=clamp(.11+.46*attention+.74*high-.41*excited-.79*startle+.21*pop-.48*press-.36*comfort-.53*wring+.35*dryOff-.12*rain+.36*hear+.39*hope+.642*cup-.172*earSignal+
          side*(.18*dart+quarry*(.39*beam-.33*check))+.118*sin(t*3.82+side*1.38),-1,1);
      const soothe=comfort*(.48-.076*sink+.229*gauss((atHand-.381)/.211));
      const rested=soothe+.182*press+
        perched*(.141+.078*handoff+.041*reveal+.049*side*quarry*offerGaze+.027*sin(5.23*t+side))*(1-.59*comfort);
      const eyelidTime=at-side*(.007+.006*high);
      const resting=max(blinkAt(eyelidTime,2.06,.073),blinkAt(eyelidTime,5.73,.062),
        blinkAt(eyelidTime,9.71,.069),.74*blinkAt(eyelidTime,10.03,.054),blinkAt(eyelidTime,12.81,.077));
      const reactive=load*.87*blinkAt(offerTime,.397+.009*side,.049);
      const squint=clamp(max(resting*(1-load)*(1-.93*earSignal),reactive,blink+.077*max(0,-high)+.051*excited+.049*study+
        .061*rain+.32*rainHit+.085*(1-side)*dryOff,rested));
      lids.setComponent(i,squint);
      const focusX=observer*(cameraYaw*9.44-.061*side)+watch*clamp(lx*7.78,-1.96,1.96);
      const focusY=observer*((cameraPitch-.113)*9.91+.49)+watch*(1.39+.61*ly);
      eyes[i](ex+focusX-side*2.89*study+3.58*followDown+1.67*itch*mote,
        ey+focusY-2.13*study-1.84*itch+1.66*abs(followDown),
        squint,yaw-cameraYaw,pitch+cameraPitch-.113,brow,dilation,attention,roll);
      if(i===0)left=brow;else right=brow;
    }
    muscles.set(left,right,carry+.057*grip,excited-.22*startle+.36*lick+.36*sample+.13*beam+.39*bark);
    weather(t,dt,state.weather,whip);
  }
  return {group,update,mouthSocket,waterAnchors,nose};
}
