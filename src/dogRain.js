import {cinema} from './edition.js';
import * as THREE from 'three';
import {followFace} from './dogFace.js';

const {min,max,abs,sin,cos,sqrt,floor,exp,PI}=Math;
const clamp=(a,l=0,h=1)=>min(h,max(l,a));
const sat=(a,b,x)=>{const f=clamp((x-a)/(b-a));return f*f*(3-2*f)};
const V=()=>new THREE.Vector3();
function sequence(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}

// Pack dry fibre brightness, wet fur clumps, the transverse slope of the
// clumps and small beads of water in the four channels of the same map.
export function coatChannels(pixels,size) {
  const rand=sequence(371910),mask=size-1;
  const field=new Float32Array(size*size),beads=new Uint8Array(size*size);
  for(let i=0;i<1641;i++){
    const cx=rand()*size,cy=floor(rand()*size);
    const w=1.26+rand()*2.18,len=12+floor(rand()*35);
    const slope=(rand()-.5)*.473,bend=(rand()-.5)*4.8;
    const gain=.72*rand()+.54;
    for(let y=0;y<len;y++){
      const k=y/len,arc=sin(PI*k),x=cx+y*slope+arc*bend;
      const row=((cy+y)&mask)*size;
      const lo=floor(x);
      const r=w*(.48+.57*arc);
      for(let j=-4;j<=5;j++) {
        const q=(lo+j-x)/r,u=q*q;
        if(u>2.9)continue;
        // A wet lock gathers around a small ridge between two seams.
        field[row+((lo+j)&mask)]+=gain*arc*(1-2.31*u)*exp(-1.57*u);
      }
    }
  }
  for(let i=0;i<249;i++){
    const x=floor(size*rand()),y=floor(size*rand()),k=.48+.52*rand();
    for(let j=-2;j<=2;j++)for(let h=-1;h<=1;h++){
      const idx=((y+j)&mask)*size+((x+h)&mask);
      beads[idx]=max(beads[idx],floor(255*k*exp(-.76*(h*h+.61*j*j))));
    }
  }
  for(let i=0;i<field.length;i++){
    const x=i&mask,row=i-x;
    const d=field[row+((x+1)&mask)]-field[row+((x-1)&mask)];
    pixels[4*i+1]=clamp(.48+.343*field[i])*255;
    pixels[4*i+2]=clamp(.5+.312*d)*255;
    pixels[4*i+3]=beads[i];
  }
}

// Slide just the coat tips closer to the skin as the fur gets wet.
// The whiskers in the same batch stay clear of this displacement.
export function flattenHairs(geometry,count) {
  const {position:p,normal:n}=geometry.attributes;
  const delta=new Int8Array(p.count*3);
  const across=V(),tip=V();
  for(let i=0;i<count;i+=3){
    const a=3*i,b=a+3,c=a+6;
    // Attract nearby fibres to the same small locks without sliding
    // their roots. Project the gradient across the local grain so that a
    // curl on the ear gathers in its own plane, just like the cheek.
    const x=p.array[c],y=p.array[c+1],z=p.array[c+2];
    const dx=x-.5*(p.array[a]+p.array[b]);
    const dy=y-.5*(p.array[a+1]+p.array[b+1]);
    const dz=z-.5*(p.array[a+2]+p.array[b+2]);
    const d=dx*n.array[c]+dy*n.array[c+1]+dz*n.array[c+2];
    across.set(p.array[b]-p.array[a],p.array[b+1]-p.array[a+1],p.array[b+2]-p.array[a+2]).normalize();
    const gather=.544*sin(.821*x+.063*y+.347*z+.63*sin(.104*y-.149*z));
    const curl=.417*sin(.335*x+.131*y-.767*z+.71*cos(.141*y+.058*x));
    const lock=(across.x*(gather+.32*curl)+across.z*(.424*gather-curl)+
      across.y*(.139*gather+.23*curl))*sat(1.2,4.41,dx*dx+dy*dy+dz*dz);
    tip.copy(across).multiplyScalar(lock);
    for(let k=0;k<3;k++){
      const v=.149*(p.array[a+k]-p.array[b+k]);
      delta[a+k]=Math.round(21*v);delta[b+k]=-delta[a+k];
      const lay=.669*d*n.array[c+k]+tip.getComponent(k);
      delta[c+k]=Math.round(21*clamp(lay,-6,6));
    }
  }
  geometry.setAttribute('rainLay',new THREE.BufferAttribute(delta,3,true));
}

const weatherUniforms=`
  uniform vec4 houndAir;
  uniform vec4 houndSky;
  uniform vec3 houndSun;
  ${cinema?'uniform vec4 houndLoad[4];':''}
`;
const sunVector=`
    vec3 sun=normalize(mat3(viewMatrix)*houndSun);
    float wet=houndAir.y;
    float dusk=houndSky.x*(1.-smoothstep(-.52,.14,sun.z));
    float straw=.28+.72*max(0.,dot(normal,normalize(vec3(.35,-.51,.83))));
    vec3 fieldLight=vec3(1.,.738,.472)*dusk*straw;
    float day=houndAir.w*(1.+.26*houndSky.z)+.75*houndSky.y;
    vec3 warmth=mix(vec3(1.,.793,.602),vec3(1.07,.559,.248),houndSky.x);
    vec3 skyColour=mix(vec3(.53,.73,1.),vec3(.67,.786,.9),houndAir.z)
      +houndSky.y*vec3(.72,.79,1.);
`;

export function lightFur(shader,mode) {
  const mask=mode==='lid'?'smoothstep(3.16,7.45,vTearLine.z)':'1.';
  const onFace=mode==='face'||mode==='lid';
  shader.vertexShader=`
    uniform vec4 houndAir;
    varying vec3 vPelt;
    #ifndef USE_MAP
      attribute vec3 rainLay;
    #endif
  `+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vPelt=position;
    #ifdef USE_MORPHCOLORS
      // Only the chin and its hairs have a grip colour target. While
      // tucked in, the leading edge sits in the shadow of the upper lip.
      float rest=1.-smoothstep(0.,.82,morphTargetInfluences[0]);
      float fold=smoothstep(144.,174.,position.z)*smoothstep(-122.,-104.,position.y);
      vColor.rgb*=1.-.723*rest*fold;
    #endif
    #ifndef USE_MAP
      transformed-=6.048*houndAir.y*rainLay;
    #endif
  `);
  shader.fragmentShader='varying vec3 vPelt;\n'+shader.fragmentShader
  .replace('#include <map_fragment>',`
    float coatMask=${mask};
    float damp=houndAir.y*coatMask;
    vec4 coat=vec4(.897,.58,.5,0.);
    #ifdef USE_MAP
      coat=texture2D(map,vMapUv);
      diffuseColor.rgb*=mix(.923+.079*coat.r,coat.r,coatMask);
      diffuseColor.rgb*=1.-damp*(.59-.49*coat.g);
    #else
      diffuseColor.rgb*=1.-.46*damp;
    #endif
  `)
  .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.579-.213*coat.g,damp);
  `)
  .replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    #ifdef USE_MAP
      vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
      vec3 comb=dFdy(vViewPosition)*ux.y-dFdx(vViewPosition)*uy.y;
      comb*=sign(ux.x*uy.y-uy.x*ux.y)*inversesqrt(max(1e-20,dot(comb,comb)));
      // The shallow groove between fibres tightens when a wet lock forms.
      float groove=mix(.082,.463,damp)*(coat.b-.5);
      normal=normalize(normal-groove*comb);
    #endif
  `)
  .replace('#include <opaque_fragment>',`
    vec3 eyeDir=normalize(vViewPosition);
    ${sunVector}
    vec3 skinLight=outgoingLight;
    float incident=dot(normal,sun);
    float glint=max(0.,dot(normal,normalize(eyeDir+sun)));
    float rim=pow(max(0.,1.-abs(dot(normal,eyeDir))),2.);
    float fibre=smoothstep(.69,.99,coat.r);
    float strength=smoothstep(.016,.45,diffuseColor.r)*(.18+.82*fibre);
    float backLight=pow(max(0.,dot(normal,normalize(vec3(.42,.87,-.61)))),2.);
    outgoingLight*=.807+.247*smoothstep(-.18,.57,incident);
    // A dark hollow around the eye, cool skylight across the bridge and
    // the warm bounce from yellow grass below the muzzle. Flews are
    // soft volumes, so the transition spans several millimetres.
    float back=1.-smoothstep(-181.,-79.,vPelt.z);
    float outward=smoothstep(-.63,.69,normal.y);
    float daylight=(1.-.62*houndAir.z)*(1.-.54*houndSky.x);
    float openSky=(.34+.66*outward)*(.49+.51*daylight);
    vec3 returnLight=mix(vec3(.081,.058,.027),vec3(.037,.045,.055),outward);
    float wrap=smoothstep(-.59,.26,incident)*(1.-smoothstep(.11,.77,incident));
    returnLight+=vec3(.091,.052,.031)*wrap*daylight;
    float proximity=${onFace?'1.':'.46'};
    outgoingLight+=diffuseColor.rgb*returnLight*proximity*(1.-.31*wet);
    outgoingLight+=vec3(.096,.072,.048)*sqrt(max(vec3(0.),diffuseColor.rgb))*
      openSky*proximity*(.59+.41*fibre)*(1.-.52*wet);
    float fill=.182*(1.-.57*smoothstep(-.06,.57,incident));
    outgoingLight+=diffuseColor.rgb*fieldLight*fill*(1.-.31*wet);
    // Transmitted light lives only on the edge facing the setting sun.
    float facing=max(0.,dot(normal,normalize(vec3(sun.xy,.129))));
    float transmission=pow(rim,.817)*facing*(.31+.69*fibre);
    outgoingLight+=vec3(1.,.424,.128)*transmission*dusk*
      (.086+.36*smoothstep(.017,.48,diffuseColor.r));
    float tuft=mix(.32*pow(glint,26.)+.048*pow(glint,8.),
      (.4+.86*coat.g)*pow(glint,58.)+.11*pow(glint,9.),wet);
    float edge=rim*(.24*smoothstep(-.4,.56,incident)+.42*backLight);
    float velvet=.041*daylight*(1.-wet)*smoothstep(.29,.94,glint);
    outgoingLight+=warmth*strength*day*(tuft+edge*(1.-.18*wet)+velvet)*(1.-.71*back);
    ${cinema?`
    // A second, softer lobe is elongated along the direction in which the
    // hairs lie. It breaks up along locks as they take on water.
    #ifdef USE_MAP
      vec3 halfDir=normalize(eyeDir+sun);
      float along=abs(dot(comb,halfDir));
      float silk=exp(-along*along*mix(13.,33.,wet));
      float fringe=pow(max(0.,1.-abs(dot(normal,eyeDir))),1.63);
      float wrapSky=smoothstep(-.33,.54,normal.y)*(.52+.48*smoothstep(-.36,.64,reflect(-eyeDir,normal).y));
      vec3 skyRim=vec3(.56,.73,1.)*wrapSky*(.031+.058*wet);
      vec3 warmRim=warmth*day*silk*smoothstep(-.37,.25,incident)*(.12+.14*fibre);
      outgoingLight+=(skyRim+warmRim)*fringe*(.48+.52*fibre);
    #endif`:''}
    float under=smoothstep(98.,216.,-vPelt.y)*smoothstep(14.,110.,-vPelt.x);
    outgoingLight*=1.-.31*back-.28*under;
    float reflected=reflect(-eyeDir,normal).y;
    float viewSky=smoothstep(-.36,.64,reflected);
    float water=wet*smoothstep(.013,.16,diffuseColor.r);
    vec3 skyGlow=skyColour*(.006+.032*viewSky)*(.19+coat.g);
    float glitter=max(0.,coat.a-.058)*(.032+.203*viewSky+.54*day*glint);
    outgoingLight+=water*(skyGlow+glitter*vec3(.891,.924,1.))*${cinema?'.66':'1.'};
    #ifdef USE_MAP
      // A narrow cool reflection breaks up along the combed wet ridges.
      float lock=smoothstep(.411,.897,coat.g)*(.41+.59*fibre);
      float crest=1.-abs(dot(comb,eyeDir));
      float ribbon=exp(-pow(abs(reflected-.354)*4.9,2.));
      outgoingLight+=water*skyColour*lock*crest*(.013+.084*ribbon);
    #endif
    float shower=smoothstep(.23,.937,houndAir.z)*(.35+.65*wet);
    outgoingLight*=mix(vec3(1.),vec3(.587,.736,.919),shower);
    outgoingLight+=shower*viewSky*skyColour*(.006+.024*fibre)*smoothstep(-.2,.82,normal.y);
    outgoingLight=mix(skinLight,outgoingLight,coatMask);
    ${cinema?`
    if(houndLoad[0].w>0.){
      // Ambient visibility lost to the two breasts and their hanging
      // wings. Each proxy subtends a solid angle at this point on the fur.
      vec3 world=cameraPosition-vViewPosition*mat3(viewMatrix);
      vec3 ns=normal*mat3(viewMatrix);
      float remain=1.;
      for(int i=0;i<4;i++){
        vec4 form=houndLoad[i];
        vec3 toWing=form.xyz-world;
        float d2=max(.00001,dot(toWing,toWing));
        float incident=smoothstep(-.41,.96,dot(ns,toWing)*inversesqrt(d2));
        float loss=min(.81,form.w*form.w/d2)*(.34+.66*incident);
        remain*=1.-loss*(1.-smoothstep(.018,.086,d2));
      }
      outgoingLight*=mix(vec3(.21,.167,.148),vec3(1.),remain);
    }`:''}
    #include <opaque_fragment>
  `);
}

export function lightNose(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 eyeDir=normalize(vViewPosition);
    ${sunVector}
    float glint=clamp(dot(normal,normalize(eyeDir+sun)),0.,1.);
    float lit=smoothstep(.005,.029,vColor.r);
    outgoingLight*=.155+.845*lit;
    vec4 leather=texture2D(map,vMapUv,-.38);
    float coarse=texture2D(map,vMapUv*.513).a;
    float fine=texture2D(map,vMapUv*1.84+vec2(.412,.063)).r;
    float ridge=smoothstep(.42,.853,leather.r);
    float moisture=clamp(.24*leather.a+.537*coarse+.423*fine,0.,1.);
    vec2 point=vMapUv*vec2(22.62,21.43);
    float dx=abs(point.x)-13.41-.338*sign(point.x);
    vec3 light=mix(vec3(1.,.89,.807),warmth,.73*houndSky.x);
    float edge=point.y+7.84+.179*dx+.194*sin(point.x*1.37+.45)-.73*sign(point.x);
    float flicker=exp(-pow(abs(edge)*1.66,2.)-pow(abs(dx)*.171,2.));
    float rim=point.y-7.31+.087*dx*dx+.194*dx-.63*sign(point.x);
    float beading=exp(-pow(abs(rim)*1.17,2.)-.024*dx*dx);
    float film=flicker*(.048+.084*glint)+beading*(.031+.091*glint);
    float capillary=.732+.268*sin(2.16*point.x+1.18*point.y+leather.a*3.9);
    film*=capillary*(.59+.41*glint);
    float slick=smoothstep(.289,.769,moisture)*ridge;
    outgoingLight+=light*lit*film*(.146+1.41*slick);
    float sparkle=1.06*pow(glint,201.)+.162*pow(glint,39.)+.027*pow(glint,8.);
    outgoingLight+=light*lit*day*sparkle*(.071+1.518*slick);
    vec3 skyRay=reflect(-eyeDir,normal);
    float skyline=skyRay.y;
    // The nose keeps a cool skylight above the gold strip of the field.
    float horizon=exp(-pow(abs(skyline-.168)*6.73,2.));
    float skylight=exp(-pow(abs(skyRay.x+.31)*2.46,2.)-pow(abs(skyline-.59)*4.59,2.));
    outgoingLight+=lit*dusk*(.26+1.13*slick)*(
      vec3(.089,.051,.023)*horizon+vec3(.32,.297,.27)*skylight);
    outgoingLight+=fieldLight*lit*(.004+.029*slick);
    ${cinema?`
    // Broken specular at the edge of the nostril. Slight variation
    // across the nose leather keeps the wet surface from reading as glass.
    float pores=clamp(.57*ridge+.93*slick+.17*coarse,.18,1.1);
    float arc=pow(max(0.,dot(skyRay,normalize(vec3(-.24,.82,.52)))),11.);
    outgoingLight+=lit*skyColour*pores*(.019+.142*arc)*(.58+.42*wet);
    outgoingLight+=lit*light*film*(.28+.71*coarse);
    `:''}
    float band=exp(-pow(abs(skyline-.42)*6.4,2.));
    outgoingLight+=lit*mix(vec3(.036,.018,.009),vec3(.012,.01,.008),ridge)*
      (.37+.48*max(0.,normal.y))*(1.-.47*wet);
    outgoingLight+=lit*skyColour*(.27+.73*wet)*(.003+.031*smoothstep(-.04,.54,skyline)
      +band*(.009+.119*slick));
    #include <opaque_fragment>
  `);
}

function linkClimate(root,values){
  const visited=new Set(),damp=[];
  root.traverse(o=>{
    if(!o.isMesh||visited.has(o.material))return;
    const m=o.material;
    visited.add(m);
    if(m.isShaderMaterial){
      if(m.uniforms.sheen){
        Object.assign(m.uniforms,values);
        m.fragmentShader=weatherUniforms+m.fragmentShader;
      }
      return;
    }
    if(!m.isMeshStandardMaterial)return;
    const hook=m.onBeforeCompile,key=m.customProgramCacheKey();
    m.onBeforeCompile=(shader,renderer)=>{
      hook.call(m,shader,renderer);
      Object.assign(shader.uniforms,values);
      shader.fragmentShader=weatherUniforms+shader.fragmentShader;
    };
    m.customProgramCacheKey=()=>key+'-birch5';
    const response={
      'Waxed canvas':[.41,.29],
      'Collar strap':[.29,.17],
      'Aged brass slide':[.05,.097],
      'Nasal planum':[.052,.092],
      'Eyelid & tear film':[.013,.091]
    }[o.name];
    if(response)damp.push([m,m.roughness,...response]);
  });
  return wet=>{
    for(const [m,r,d,s] of damp){m.color.setScalar(1-d*wet);m.roughness=r-s*wet}
  };
}

export function createDogWeather(root,anchors,muscles,whiskers) {
  const air=new THREE.Vector4(0,0,0,1),sky=new THREE.Vector4();
  const sun=new THREE.Vector3(-.68,.78,.42).normalize();
  const values={houndAir:{value:air},houndSky:{value:sky},houndSun:{value:sun}};
  if(cinema){
    root.userData.load=Array.from({length:4},()=>new THREE.Vector4(0,0,0,0));
    values.houndLoad={value:root.userData.load};
  }
  const coat=linkClimate(root,values);
  const droplets=beadedWater(root,anchors,values,muscles,whiskers);
  let shed=0;
  return (t,dt,w,spin)=>{
    const rain=w?.rain??0;
    const water=clamp((w?.wet??0)*.961+rain*.271);
    shed=max(spin,shed*exp(-dt*(.092+rain*.593)))*min(1,water*4);
    const wet=water*(1-.16*shed);
    air.set(rain,wet,w?.overcast??0,w?.sun??1);
    sky.set(w?.gold??0,w?.flash??0,w?.sunbreak??0,w?.squall??0);
    if(Number.isFinite(w?.sunX)&&Number.isFinite(w.sunY)&&Number.isFinite(w.sunZ))
      sun.set(w.sunX,w.sunY,w.sunZ);
    else sun.set(-.68,.78-.332*sky.x,.42);
    if(sun.lengthSq()<1e-6)sun.set(-.68,.78,.42);
    sun.normalize();
    coat(wet);
    droplets(dt,water,rain,shed);
  };
}

// One draw for the small convex caps of water. The highlights form on the
// upper arc, a tiny caustic gathers near the lower edge, and the coat shows
// through the centre. Local gravity stretches heavy drops at each ear tip.
function beadedWater(root,anchors,values,face,whiskers) {
  const rand=sequence(231226);
  const batches=[];
  const tracks=[],tips=[];
  function batch(target){
    let group=batches.find(b=>b.target===target);
    if(!group){group={target,matrix:new THREE.Matrix4()};batches.push(group)}
    return group;
  }
  function bead(mesh,u,start,end,size,speed,threshold=rand()*.84) {
    const cols=mesh.userData.surfaceColumns,rows=mesh.geometry.attributes.position.count/cols;
    const stream={space:batch(mesh),mesh,cols,rows,column:Math.round(u*(cols-1)),
      start,end,size,threshold,phase:rand(),speed};
    tracks.push(stream);
    // Broken strings of satellite droplets follow long runs down the
    // bridge and in the creases of the ears, in the same instanced draw.
    if(abs(end-start)>.22){
      const trail=abs(end-start)>.45?2:1;
      for(let i=1;i<=trail;i++)tracks.push({...stream,phase:(stream.phase+1-.032*i)%1,
        size:size*(.658-.147*i),threshold:threshold+.089*i});
    }
  }
  const skull=root.getObjectByName('Skull and flews');
  for(let i=0;i<31;i++){
    const u=.252+.49*rand(),start=.784+.156*rand();
    bead(skull,u,start,start-.026-.041*rand(),.53+1.09*rand(),.33+.47*rand());
  }
  for(let i=0;i<4;i++){
    const v=.81+rand()*.091;
    bead(skull,.456+.084*rand(),v,v-.25,.85+rand()*.66,.39+rand()*.27);
  }
  for(let i=0;i<2;i++){
    const side=i===0?-1:1;
    for(let j=0;j<14;j++){
      const start=.463+.176*rand();
      bead(skull,.5+side*(.177+.091*rand()),start,start-.077,
        .61+rand()*.93,.28+.59*rand());
    }
    for(let j=0;j<6;j++){
      const start=.435+.038*rand();
      bead(skull,.5+side*(.112+.047*rand()),start,start-.109,
        .58+rand()*1.05,.26+.34*rand());
    }
    const ear=anchors[i].parent.getObjectByName('Ear fold');
    for(let j=0;j<21;j++){
      const start=.119+.619*rand();
      bead(ear,.31+.38*rand(),start,min(.98,start+.037+rand()*.185),
        .63+1.36*rand(),.31+.514*rand());
    }
    for(let j=0;j<3;j++){
      const lane=.338+j*.134;
      bead(ear,lane,.181+.12*rand(),.994,1.67+rand()*.5,.442+.09*j,.14+rand()*.58);
    }
    const tip={space:batch(anchors[i]),tip:true,size:3.42,speed:1.13+rand()*.376,
      phase:i===0?.55:.15,threshold:.053,last:-1,age:1,previous:V(),origin:V(),speed0:V()};
    // Expose the actual release, once per bead, to the grass-water pass.
    // The trajectory stays in metres after leaving the moving ear.
    tip.drip=anchors[i].userData.drip={serial:0,origin:tip.origin,speed:tip.speed0,age:-1,size:0};
    tracks.push(tip);tips.push(tip);
  }
  const nose=root.getObjectByName('Nasal planum');
  for(let i=0;i<7;i++){
    bead(nose,.321+rand()*.329,.778+rand()*.13,.676+rand()*.11,
      .64+rand()*.63,.52+rand()*.29);
  }
  for(const {points} of whiskers){
    if(points.length!==4||rand()<.64)continue;
    const p=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    const strand=p.getPoint(.471+.272*rand());
    const x=abs(strand.x),y=strand.y,z=strand.z;
    const faceMask=new THREE.Vector3(0,sat(-69,-105,y)*sat(95,154,z),
      exp(-((x-41)**2/289+(y+101)**2/441))*sat(76,122,z));
    tracks.push({space:batch(skull),strand,faceMask,size:.847+rand()*.693,
      phase:rand(),speed:.441+rand()*.37,threshold:.19+.57*rand()});
  }
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -1,-1,0,1,-1,0,1,1,0,-1,1,0
  ],3));
  geometry.setIndex([0,1,2,0,2,3]);
  function stream(name,n){
    const a=new THREE.InstancedBufferAttribute(new Float32Array((tracks.length+tips.length)*n),n);
    a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name,a);
    return a;
  }
  const points=stream('dropOrigin',3),form=stream('dropShape',4);
  geometry.instanceCount=0;
  const material=new THREE.ShaderMaterial({
    uniforms:values,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 dropOrigin;
      attribute vec4 dropShape;
      varying vec2 q;
      varying vec2 volume;
      void main(){
        q=position.xy;
        volume=dropShape.zw;
        vec4 p=modelViewMatrix*vec4(dropOrigin,1.);
        float r=dropShape.x*length(modelViewMatrix[0].xyz);
        p.xy+=r*vec2(q.x,q.y*dropShape.y);
        p.z+=r*.34;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:weatherUniforms+`
      varying vec2 q;
      varying vec2 volume;
      void main(){
        vec2 p=q;
        p.x/=1.-volume.y*(.19+.42*p.y);
        float r2=dot(p,p);
        if(r2>=1.)discard;
        float curve=sqrt(1.-r2);
        vec2 sunAt=mix(vec2(-.31,.424),houndSun.xy*.629,smoothstep(-.21,.32,houndSun.z));
        vec2 hot=p-sunAt;
        float sun=exp(-dot(hot,hot)*12.)*(1.+.82*houndAir.w);
        float sky=smoothstep(.15,.68,p.y+.54*p.x*p.x);
        float lower=-p.y-.376*p.x*p.x-.558;
        float caustic=exp(-lower*lower*39.)*(.73+.27*curve);
        float edge=pow(1.-curve,1.79);
        float flash=(houndSky.y+.6*houndSky.z)*.448;
        vec3 warm=mix(vec3(1.,.946,.837),vec3(1.,.643,.294),houndSky.x);
        vec3 skyTint=mix(vec3(.41,.63,.88),vec3(.611,.722,.864),houndAir.z);
        vec3 colour=vec3(.048,.037,.019)+skyTint*(sky*.55+.18*edge+flash)
          +warm*(1.96*sun+.671*caustic);
        float a=.143+edge*.543+sun*.72+caustic*.456+sky*.34;
        gl_FragColor=vec4(colour,min(1.,a)*volume.x);
        #include <colorspace_fragment>
      }
    `
  });
  const sheet=new THREE.Mesh(geometry,material);
  sheet.name='Rain on short fur';sheet.frustumCulled=false;
  sheet.visible=false;root.add(sheet);
  const local=new THREE.Matrix4();
  const centre=V(),target=V(),normal=V(),n=V(),dn=V(),q=V(),weights=V();
  const weightsAttr=skull.geometry.attributes.dogWeights;
  let age=0;
  return (dt,level,storm,shed)=>{
    for(const b of tips)if(b.drip.serial)b.drip.age+=dt;
    const supply=level*(.357+.711*storm)*(1-.81*shed);
    if(supply<.063){
      sheet.visible=false;
      for(const b of tips){b.last=-1;b.age=1}
      return;
    }
    age+=dt*(.081+1.147*storm);
    root.updateWorldMatrix(true,false);
    local.copy(root.matrixWorld).invert();
    for(const group of batches){
      group.target.updateWorldMatrix(true,false);
      group.matrix.multiplyMatrices(local,group.target.matrixWorld);
    }
    let index=0;
    for(const b of tracks){
      const presence=sat(b.threshold-.037,b.threshold+.32,supply);
      if(presence<.017)continue;
      const t=(b.phase+b.speed*age)%1;
      let grow=sat(0,.194,t)*sat(1,.877,t);
      let size=b.size*(.56+.44*grow)*presence;
      let length=1.014+.137*grow;
      if(b.tip){
        grow=sat(.018,.59,t)*sat(.982,.891,t);
        size=b.size*(.327+.643*grow)*presence;
        length=1.21+.462*grow+.758*sat(.726,.932,t);
        centre.setFromMatrixPosition(b.space.matrix);
        centre.y-=size*(length-.52)+.07;
        target.copy(centre).applyMatrix4(root.matrixWorld);
        // At the necking point the bead detaches in world coordinates.
        // Subsequent head movement can no longer pull the drop sideways.
        if(b.last>=0&&b.last<.92&&t>=.92&&dt>.00001&&presence>.39){
          b.origin.copy(target);
          b.speed0.subVectors(target,b.previous).divideScalar(dt).clampLength(0,1.29);
          b.speed0.y=min(-.056,b.speed0.y);
          b.age=0;
          b.drip.serial++;
          b.drip.age=0;
          b.drip.size=b.size*.777*presence*abs(root.scale.x);
        }else b.age+=dt;
        if(b.age<.168){
          const tFall=b.age;
          q.copy(b.origin).addScaledVector(b.speed0,tFall);
          q.y-=4.905*tFall*tFall;
          if(q.distanceToSquared(target)<.1225){
            q.applyMatrix4(local);
            const fade=sat(0,.017,tFall)*sat(.168,.105,tFall);
            points.setXYZ(index,q.x,q.y,q.z);
            form.setXYZW(index,b.size*.777*presence,1.14+.47*sat(0,.1,tFall),fade,.279);
            index++;
          }
        }
        b.previous.copy(target);b.last=t;
      }else if(b.strand){
        centre.copy(b.strand);
        followFace(centre,b.faceMask,face);
        centre.applyMatrix4(b.space.matrix);
        centre.y-=size*.491;
        length+=.174;
      }else{
        const {mesh,column,cols,rows}=b;
        const row=(b.start+(b.end-b.start)*t*t)*(rows-1);
        const j=floor(row),a=j*cols+column,c=a+cols,f=row-j;
        mesh.getVertexPosition(a,centre);
        mesh.getVertexPosition(c,target);
        if(mesh===skull){
          followFace(centre,weights.fromBufferAttribute(weightsAttr,a),face);
          followFace(target,weights.fromBufferAttribute(weightsAttr,c),face);
        }
        centre.lerp(target,f);
        const normals=mesh.geometry.attributes.normal;
        normal.fromBufferAttribute(normals,a).lerp(n.fromBufferAttribute(normals,c),f);
        const morphs=mesh.geometry.morphAttributes.normal;
        if(morphs){
          for(let k=0;k<morphs.length;k++){
            const value=mesh.morphTargetInfluences[k];
            if(abs(value)<.004)continue;
            dn.fromBufferAttribute(morphs[k],a).lerp(n.fromBufferAttribute(morphs[k],c),f);
            normal.addScaledVector(dn,value);
          }
        }
        normal.normalize();
        centre.addScaledVector(normal,mesh===nose?size*.39:size*.42+.41);
        centre.applyMatrix4(b.space.matrix);
        length+=.198*t;
      }
      points.setXYZ(index,centre.x,centre.y,centre.z);
      form.setXYZW(index,size,length,presence*grow,b.tip?.97:b.strand?.37:0);
      index++;
    }
    sheet.visible=index>0;
    geometry.instanceCount=index;
    points.needsUpdate=form.needsUpdate=true;
  };
}
