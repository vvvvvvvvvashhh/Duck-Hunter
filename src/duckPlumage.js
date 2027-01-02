import * as THREE from 'three';
import {profiles,markings} from './field-marks.js';

const {sin,cos,sqrt,round,floor,min,max,abs}=Math;
const clamp=x=>max(0,min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};

// A coat is indexed by original anatomical station and angle around the
// body. The same pattern survives cervical motion, folding and compression
// under the jaws. RGB holds the hen's pigment. Alpha holds a separate tile
// of tiny beads of water for both birds.
let sheet;
// A microscope-sized strip of vane. The thin barbs grow obliquely from the
// shaft. Some rows join in clumps, while others part near the margin. Filter
// each channel down to a stable average before the feather is a pixel wide.
let web;
function vaneStrip(){
  if(web)return web;
  const w=96,h=512;
  const data=new Uint8Array(w*h*4),ticks=new Float32Array(h*8);
  let s=19843;
  for(let i=0;i<ticks.length;i++){
    s^=s<<13;s^=s>>>17;s^=s<<5;
    ticks[i]=(s>>>0)/4294967296-.5;
  }
  const noise=(f,mask,offset)=>{
    const i=floor(f),t=f-i;
    return mix(ticks[offset+(i&mask)],ticks[offset+((i+1)&mask)],t);
  };
  for(let i=0;i<w;i++){
    const u=(i+.5)/w,v=u*u;
    for(let j=0;j<h;j++){
      // Perturb the rows smoothly so all four channels tile on the long axis.
      const bow=(noise(j/32,15,0)*10+noise(j/8,63,32)*2.1)*v;
      const along=j-u*41-v*25-bow;
      const clump=noise(along/16,31,128),tuft=noise(along/4,127,192);
      const f=along+u*(3.81*clump+1.19*tuft);
      const barb=noise(f,511,512),fine=noise(f*2,511,1024);
      const grain=ticks[(i*193+j*433)&4095];
      const seam=clamp((barb+.83*tuft+.74*clump-.337)*4.3);
      const gap=clamp((tuft-.097*clump-.268)*8.1)*smooth(.39,.99,u);
      const relief=clamp(.48+.55*barb+.63*tuft+.51*clump+.34*grain);
      const k=(i+j*w)*4;
      data[k]=round(255*clamp(.51+.34*barb+.53*tuft+.42*clump+.216*fine+.17*grain));
      data[k+1]=round(255*clamp(.29+.19*tuft+.17*grain+.49*gap+.25*seam));
      data[k+2]=round(255*relief);
      data[k+3]=round(255*clamp(.19+.18*grain+.19*fine+.47*seam+.31*gap));
    }
  }
  web=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);
  web.wrapS=THREE.ClampToEdgeWrapping;
  web.wrapT=THREE.RepeatWrapping;
  web.magFilter=THREE.LinearFilter;
  web.minFilter=THREE.LinearMipmapLinearFilter;
  web.generateMipmaps=true;
  web.needsUpdate=true;
  return web;
}
function contourMap() {
  if(sheet)return sheet;
  const width=1024,height=512;
  // The inner scan covers an arc of body circumference. Store that axis
  // contiguously to avoid stepping a whole memory page between pixels.
  const data=new Uint8Array(width*height*4),pixels=new Uint32Array(data.buffer);
  let state=547169;
  const random=()=>{
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)/4294967296;
  };
  const noise=new Float32Array(4096),ripple=new Float32Array(256);
  for(let i=0;i<noise.length;i++)noise[i]=random()-.5;
  for(let i=0;i<256;i++)ripple[i]=cos(i*Math.PI/128);
  const shades=[
    [20,17,16],[44,34,29],[76,56,41],[119,93,69],[163,131,94],
    [191,161,119],[220,196,155],[244,226,189],[249,239,218]
  ];
  const table=new Uint8Array(256*4),palette=new Uint32Array(table.buffer);
  for(let i=0;i<256;i++){
    const k=i>>5;
    for(let c=0;c<3;c++)table[4*i+c]=mix(shades[k][c],shades[k+1][c],(i&31)/32);
    table[4*i+3]=128;
  }
  // Each tract overlaps the bases in the previous row. Short pointed marks
  // on the breast give way to broader buff margins on the flanks.
  const tracts=[];
  let row=0;
  for(let x=-252;x<311;){
    const neck=smooth(116,174,x),rump=smooth(-126,-194,x);
    const chest=smooth(-12,84,x)*(1-.62*neck);
    const dx=(1-.63*neck-.22*rump)*(13.7-2.9*chest);
    const widthMM=(17.3-3.6*chest)*(1-.67*neck-.28*rump);
    const count=round(Math.PI*(76-44*neck-42*rump)/widthMM);
    const space=height/count;
    const centre=(x+224)*width/528;
    for(let j=-2;j<count+2;j++){
      const yc=(j+.51*(row%2)+.43*(random()-.5))*space;
      const y=clamp(yc/height);
      const dorsal=1-smooth(.1,.49,y),belly=smooth(.49,.91,y);
      const span=space*(.57+.327*random());
      const length=dx*width/528*(1.971+.66*random());
      const at=centre+length*(.276*(random()-.5)+.25*sin(y*7.1+x*.021));
      const drift=space*(.98*(random()-.5)+.62*sin(y*Math.PI)*sin(.014*x));
      const tone=(random()-.5)*.186+.181+.266*belly-.067*dorsal+.072*chest;
      const rear=1-.47*belly-.35*neck;
      const trim=.089+.216*random();
      const buff=(.287+.258*random())*rear;
      const vein=.019+random()*.206;
      const fork=.027+random()*.286-.13*chest;
      const seed=floor(4096*random());
      tracts.push({at,length,yc,drift,span,seed,trim,fork,chest,tone,buff,vein,rear});
    }
    x+=dx;row++;
  }
  // Work from the exposed vane inward. A pixel covered by the next row
  // never needs to evaluate or store the underlying feather.
  for(let j=tracts.length-1;j>=0;j--){
    const {at,length,yc,drift,span,seed,trim,fork,chest,tone,buff,vein,rear}=tracts[j];
    const last=min(width,at+length);
    for(let i=max(0,Math.ceil(at));i<last;i++){
      const u=(i-at)/length,mid=yc+u*drift,extent=span*sqrt(u*(2-u));
      const low=max(0,Math.ceil(mid-extent)),high=min(height-1,floor(mid+extent));
      const core=(1-u)*(1-u);
      for(let k=low;k<=high;k++){
        const p=k+i*height;
        if(pixels[p])continue;
        const v=(k-mid)/span,q=abs(v);
        const grain=noise[(k*157+i*977+seed)&4095];
        const shaft=noise[(k*63+seed)&4095];
        const vane=ripple[floor((u-.54*q)*1847+seed)&255];
        const d=core+v*v+.081*shaft+.033*grain;
        const margin=clamp((d-(1-trim))/.158);
        const chevron=clamp((q-fork-.89*u+.09*shaft)*5.48);
        const quill=clamp(1-q*13);
        const streak=clamp((q-.092)*4.61);
        const pigment=tone+buff*(.351*margin+.717*chevron)+.051*streak*rear+
          .063*v+vein*quill+.126*streak*chest+.033*vane+.081*grain+.108*shaft;
        pixels[p]=palette[round(255*clamp(pigment))];
      }
    }
  }
  table.set([119,79,51,128]);
  for(let k=0;k<pixels.length;k++)if(!pixels[k])pixels[k]=palette[0];
  // With the light coming from the upper left, a meniscus has two opposing
  // highlights and a small dark contact crescent. Neutral alpha vanishes
  // under minification so those glints never turn into distant white noise.
  for(let i=0;i<384;i++){
    const cx=width*random(),cy=height*random(),size=random();
    const ry=1.32+6.3*size*size*size,rx=ry*(1.09+random()*.8);
    const scatter=.47+.53*random();
    for(let y=-Math.ceil(ry);y<=ry;y++)for(let x=-Math.ceil(rx);x<=rx;x++){
      const u=x/rx,v=y/ry,r2=u*u+v*v;
      if(r2>1)continue;
      const rim=smooth(.24,.87,r2);
      const glint=1-smooth(.01,.162,(u+.26)**2+(v+.37)**2);
      const edge=1-smooth(.08,.34,(u-.28)**2+(v-.48)**2);
      const delta=scatter*(glint*174+edge*86+9-rim*48)*(1-smooth(.82,1,r2));
      const k=4*((round(cy+y)&511)+(round(cx+x)&1023)*height)+3;
      data[k]=max(0,min(255,128+round(delta)));
    }
  }
  sheet=new THREE.DataTexture(data,height,width,THREE.RGBAFormat);
  sheet.wrapS=sheet.wrapT=THREE.RepeatWrapping;
  sheet.magFilter=THREE.LinearFilter;
  sheet.minFilter=THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps=true;
  sheet.needsUpdate=true;
  return sheet;
}

export function plumageUniforms(){
  return {
    contourMap:{value:contourMap()},hen:{value:false},breed:{value:0},crossing:{value:0},
    vaneMap:{value:vaneStrip()},
    sun:{value:new THREE.Vector3(-.73,.74,-.31).normalize()},
    beam:{value:new THREE.Vector4(1.37,1.062,.762,1)},
    fill:{value:new THREE.Vector4(1,1,1,0)},
    climate:{value:new THREE.Vector4()}
  };
}
export function setPlumage(u,state){
  u.hen.value=!!state.hen;
  u.breed.value=state.kind??0;
  u.crossing.value=state.crossing??0;
  const w=state.weather;
  const gold=w?.gold??0, cloud=w?.overcast??0,flash=w?.flash??0;
  const opening=w?.sunbreak??0;
  const strength=(w?.sun??1)*(1+.105*opening);
  u.sun.value.set(w?.sunX??-.73,w?.sunY??.74,w?.sunZ??-.31).normalize();
  u.beam.value.set(1.37*strength*(1+.13*gold),1.062*strength*(1-.115*gold),
    .762*strength*(1-.328*gold),strength);
  u.fill.value.set(1-.122*cloud+.129*gold+.42*flash,1-.062*cloud+.055*gold+.515*flash,
    1+.081*cloud+.111*gold+.734*flash,cloud);
  u.climate.value.set(w?.wet??0,w?.rain??0,opening,gold);
}

export const featherShape=`
${profiles}
uniform bool hen;
uniform vec4 climate;
void smoothDown(inout vec3 p){
  profileShape(p);
  float x=p.x;
  if(hen){
    if(info.x>3.5 && info.x<4.5 && info.w>2.5 && info.w<3.5){
      // The hen lacks the drake's upturned central tail feathers.
      p.x=-155.-106.*uv.y;
      p.y=29.-51.*smoothstep(0.,.92,uv.y)+.33*uv.x;
    }
    if(x>125.){
      float throat=smoothstep(132.,217.,x);
      p.z*=1.-.036*throat;
      p.y-=2.7*throat;
    }
    if(info.x<1.5 && !held) p.yz*=1.+.031*(1.-smoothstep(25.,151.,abs(x)));
  }
  if(climate.x>.001 && info.x>.5 && info.x<1.5){
    vec2 radial=p.yz-vec2(mix(-4.,26.,smoothstep(96.,226.,x)),0.);
    float settled=climate.x*uv.y*(1.-.53*info.w)*(.61+.45*info.z);
    p.yz-=settled*radial/max(4.,length(radial));
  }
}
`;

export const plumageFunctions=`
${markings}
uniform bool hen;
uniform float crossing;
uniform vec4 climate;
uniform vec4 beam;
uniform vec4 fill;
uniform sampler2D contourMap;
uniform sampler2D vaneMap;

vec3 henFace(vec3 p,vec3 fleck,vec3 tufts,float relief){
  // A pale supercilium follows the dark eye stripe from the nape to the
  // lores. Each area has a different feather direction and margin.
  float x=p.x;
  float dx=x-265.;
  float stripe=40.6+.136*dx-.0018*dx*dx-.014*max(0.,dx)*max(0.,dx);
  float y=p.y-stripe+3.06*tufts.r+1.81*fleck.g+relief*3.52;
  float head=smoothstep(165.,222.,x);
  float eye=band(-4.74,3.42,y,2.41)*head*.943;
  float brow=band(3.77,10.81,y,3.39)*head*.764;
  float cap=smoothstep(10.,16.7,y);
  float line=band(-20.3,-14.8,y,2.56)*(.54+.46*tufts.b)*head;
  float chin=(1.-smoothstep(-35.,-19.,y))*head;
  vec3 straw=mix(vec3(.714,.551,.361),vec3(.918,.822,.653),.42+.46*chin);
  vec3 bark=vec3(.209,.127,.084)+vec3(.34,.233,.128)*sat(.324+tufts.r+fleck.b);
  vec3 coat=mix(straw,bark,cap);
  coat=mix(coat,vec3(.998,.847,.612),brow);
  coat=mix(coat,vec3(.142,.082,.059),eye);
  coat=mix(coat,vec3(.251,.148,.085),line);
  float stipple=smoothstep(.016,.243,relief+.39*tufts.g+.33*fleck.b);
  coat*=1.-stipple*(.507-.307*chin)*(1.-.72*brow);
  return coat*(.993+.21*fleck.r+.26*tufts.g);
}

vec3 henBody(vec3 p,float arc,vec3 fleck,vec3 tufts,float relief){
  vec2 axis=vec2((p.x+224.)/528.,arc*.31831);
  vec2 tuft=noiseAt(vec2(p.x*.061,arc*5.32)).gb;
  axis+=vec2(.0037,.0076)*tufts.xy+vec2(.009,.018)*tuft;
  axis.y+=.013*sin(p.x*.021+.67*arc)*sin(arc);
  // This channel runs from the back to the keel. Unlike the repeating
  // droplet field it must never wrap through the opposite tract.
  axis.y=clamp(axis.y,.012,.988);
  vec3 torso=texture2D(contourMap,axis.yx).rgb;
  if(held){
    float worn=smoothstep(.471,.864,torso.r);
    vec3 cinnamon=mix(vec3(.269,.188,.122),vec3(.638,.478,.35),smoothstep(.52,.976,axis.y));
    torso=mix(torso,cinnamon,.142+.182*worn+.067*tufts.r);
  }
  vec3 cheek=henFace(p,fleck,tufts,relief);
  return mix(torso,cheek,smoothstep(124.,187.,p.x+tufts.g*12.));
}
vec3 henVanes(vec3 c,vec3 p,float kind,float part,vec2 q,float id,float top) {
  float u=abs(q.x),t=q.y;
  float grain=noiseAt(vec2(q.x*7.+id*188.,q.y*73.-u*12.)).b;
  float trim=smoothstep(.79,.984,max(.923*u,t+.086*u*u)+.067*grain);
  vec3 cream=vec3(.947,.785,.514);
  if(kind>3.5){
    float bar=band(.57,.761,t+.126*u+.037*grain,.064);
    c=mix(vec3(.356,.215,.131),cream,sat(.61*trim+.31*bar));
    c*=.82+.38*id+.21*grain;
  } else if(kind>2.5){
    c=mix(vec3(.908,.741,.512),vec3(.456,.268,.153),top);
  } else if(part>2.5||part< -2.5) {
    vec3 ochre=mix(vec3(.292,.189,.121),vec3(.512,.348,.206),id);
    float buff=sat(.71*trim+grain*.19+.13*band(.38,.67,u,.17));
    if(part>6.5) buff*=.67;
    c=mix(vec3(.918,.774,.573)*(.86+.22*id),mix(ochre,cream,buff),top);
  } else if(part>1.5){
    c=mix(vec3(.256,.182,.124),cream,sat(.68*trim))*(.73+.28*id);
  } else if(part>.5){
    // Both sexes carry a blue-violet speculum and contrasting pale bars.
    c=mix(c,c*vec3(1.11,.891,1.054),smoothstep(.04,.19,c.b-c.r));
  } else {
    c*=vec3(.971,1.011,1.036);
  }
  return c;
}

void rainSheen(vec2 surface,float nh,float nl,float rim,float sky,
               inout vec3 gloss,inout float gain){
  // Wet barbs gather into slim dark bundles. A cool, broad sky reflection
  // survives cloud cover while the direct glints move with the sun.
  float wet=climate.x;
  vec3 thread=noiseAt(surface*vec2(.12,.85));
  float bundle=smoothstep(-.22,.31,thread.g+.29*thread.r);
  float fleck=(texture2D(contourMap,surface.yx/vec2(121.,211.)).a-.502)*2.;
  float bead=max(0.,fleck);
  gain*=1.+wet*(-.092-.123*bundle+.236*min(0.,fleck));
  float streak=pow(nh,29.)*(.144+.267*bundle)*beam.w;
  float pearl=bead*bead*(.42+.74*sat(nl+.33));
  gloss+=wet*(vec3(.64,.812,.979)*(.153*rim+.024*bundle)*(.17+.83*sky)
    +vec3(.983,.926,.852)*(streak+pearl));
}
`;
