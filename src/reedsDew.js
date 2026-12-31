import {addRunoff} from './reedsTracks.js';
import * as THREE from 'three';

// Use a sparse set of real leaf locations, including the raised halves of
// folded leaves. The same vertex program moves each bead and its blade.
function anchors(rows) {
  const p=[],n=[],w=[],uv=[],habit=[],bead=[];
  let seed=811;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(const {g} of rows) {
    const a=g.attributes;
    const pos=a.position.array, style=a.habit.array, ribbon=a.plant.array;
    const normal=a.normal.array,side=a.across.array;
    let goal=2,paired=false;
    for(let i=0;i<a.position.count-1;i++){
      const k=i*4;
      if(ribbon[k+2]!==-1)continue;
      const s=ribbon[k+3];
      if(s===0) {
        goal=random()>.578 ? 2 : .374+.552*random();
        paired=false;
      }
      if(s<goal || s>.96 || ribbon[k+7]!==s)continue;
      goal=2;
      const dry=s+style[k+1]/23500;
      if(dry>1.058 || pos[i*3+1]<.274)continue;
      const fold=ribbon[k+6]===0;
      const across=(random()-.5)*1.72;
      const left=fold && across>0 ? i+1:i;
      const along=fold ? (across<0 ? 1+across : across):.5+.5*across;
      const r=(.00108+.00193*random()+.00136*random()**5)*(paired ? .53:1);
      const width=Math.hypot(pos[3*left]-pos[3*left+3],
        pos[3*left+1]-pos[3*left+4],pos[3*left+2]-pos[3*left+5]);
      if(width<(fold ? r:2*r))continue;
      for(let c=0;c<3;c++) {
        const id=left*3+c;
        p.push(pos[id]+(pos[id+3]-pos[id])*along);
        n.push(normal[i*3+c]);
      }
      for(let c=0;c<4;c++){
        habit.push(style[k+c]);
        w.push(side[k+c]);
      }
      uv.push(ribbon[k],ribbon[k+1],across,s);
      bead.push(r);
      if(!paired && r>.0026 && random()<.42) { goal=s+.021; paired=true; }
    }
  }
  const extra=addRunoff(rows,{p,n,w,uv,habit,bead});
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Int16BufferAttribute(n,3,true));
  g.setAttribute('across',new THREE.Int16BufferAttribute(w,4,true));
  g.setAttribute('plant',new THREE.Float32BufferAttribute(uv,4));
  g.setAttribute('habit',new THREE.Int16BufferAttribute(habit,4,true));
  g.setAttribute('bead',new THREE.Float32BufferAttribute(bead,1));
  g.setAttribute('flow',new THREE.BufferAttribute(extra.flow,4));
  g.userData.fixed=extra.fixed;
  g.userData.tips=extra.tips;
  // Keep both a dry and a rainy index range, sorted by the horizontal
  // projection of the roots. A tracking shot only needs the middle slice.
  const rank=new Float32Array(bead.length);
  const order=new Uint16Array(bead.length+extra.fixed);
  const all=order.subarray(extra.fixed);
  for(let i=0;i<all.length;i++){
    all[i]=i;rank[i]=uv[4*i]/-uv[4*i+1];
  }
  all.sort((i,j)=>rank[i]-rank[j]);
  let dry=0;
  for(const i of all)if(i<extra.fixed)order[dry++]=i;
  const keys=new Float32Array(order.length);
  for(let i=0;i<order.length;i++)keys[i]=rank[order[i]];
  g.setIndex(new THREE.BufferAttribute(order,1));
  g.setDrawRange(0,extra.fixed);
  return {g,tracks:extra.texture,keys};
}

function lowerBound(keys,value,lo,hi){
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(keys[mid]<value)lo=mid+1;
    else hi=mid;
  }
  return lo;
}

export function createDew(rows,uniforms,vertexShader,common,varyings,visibility,span){
  const fragmentShader=/* glsl */`
    ${common}
    ${varyings}
    ${visibility}
    varying vec4 vDew;
    void main(){
      // A spherical cap, resolved in camera space. Widen the glint with
      // pixel footprint while conserving its energy at small sizes.
      float diameter=vDew.x;
      vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y)*(2.*vDew.y/diameter);
      vec3 eye=normalize(cameraPosition-vWorld);
      vec3 across=normalize(vec3(eye.z,0.,-eye.x));
      vec3 up=cross(eye,across);
      float hung=sat((vDew.z-1.)/.79);
      if(vDew.z>.001){
        // Stretch along the blade during sliding, then toward gravity.
        vec3 along=cross(vNormal,vSide);
        vec2 axis=vec2(dot(along,across),dot(along,up));
        if(axis.y>0.)axis=-axis;
        axis=normalize(mix(axis,vec2(0.,-1.),max(hung,vDew.w))-vec2(0.,.0001));
        vec2 axial=axis*dot(p,axis);
        p+=(p-axial)*(.119*vDew.z+.183*vDew.w+.226*hung*p.y)-axial*(.122*vDew.z+.152*vDew.w);
      }
      float r=length(p),aa=min(1.9,1./diameter);
      float covered=1.-smoothstep(1.-aa,1.+aa,r);
      float contact=(1.-vDew.w)*(1.-.82*hung)*smoothstep(1.7,4.1,diameter);
      if(covered<.003 && (r>1.42 || contact<.003))discard;
      vec3 h=normalize(eye+L);
      vec2 solar=vec2(dot(across,h),dot(up,h));
      vec3 n=normalize(vNormal-vSide*vStyle.w*vLeaf.x);
      n*=dot(n,eye)<0.?-1.:1.;
      float direct=sunlight(vSun,dot(n,L))*vCanopy.w;
      float alignment=sat(dot(n,h));
      float spec=direct*(.118+.882*alignment*alignment);
      float blur2=.062+.571*aa*aa;
      vec2 q=p-solar;
      float glint=exp2(-1.84*dot(q,q)/blur2)*(.062/blur2);
      vec2 f=p+1.52*solar;
      float caustic=exp2(-6.2*dot(f,f));
      float rim=smoothstep(.31,1.04,r);
      float sky=sat(.51+.68*p.y);
      float lens=1.-smoothstep(.16,.91,r);
      float field=1.-smoothstep(-.57,.06,p.y+.26*solar.y);
      vec3 pearl=mix(vec3(.013,.023,.009),vec3(.413,.658,.868),rim*sky);
      pearl*=uSkyTint;
      // A curved underside turns the reflected strip of grass upside down.
      pearl+=vec3(.049,.071,.019)*lens*(.29+.71*field)*(.53+abs(vStyle.x));
      pearl+=uSunTint*direct*caustic*vec3(.72,.68,.36);
      pearl+=uSunTint*spec*glint*vec3(7.81,7.68,7.43);
      pearl+=uSunTint*direct*pow(alignment,13.)*exp2(-1.31*r*r)*vec3(.53,.49,.32);
      pearl+=uSky.z*uSkyTint*(.061+.182*uSky.y)*sky*(.22+rim);
      float energy=smoothstep(.27,1.46,diameter);
      float alpha=covered*energy*(.43+.28*rim+.94*spec*glint+.125*uSky.z+.117*vDew.z);
      pearl*=vCanopy.x;
      float shade=.37*contact*direct*(1.-covered)*(1.-smoothstep(.64,1.14,length(p+.49*solar)));
      gl_FragColor=vec4(pearl*(alpha/max(.0001,alpha+shade)),sat(alpha+shade));
      #include <colorspace_fragment>
    }
  `;
  const {g,tracks,keys}=anchors(rows);
  const height={value:1080};
  const material=new THREE.ShaderMaterial({
    uniforms:{...uniforms,uRunoff:{value:tracks},uViewportHeight:height},defines:{BEAD:1},
    vertexShader,fragmentShader,transparent:true,depthWrite:false
  });
  const drops=new THREE.Points(g,material);
  const viewport=new THREE.Vector4();
  drops.name='Morning dew';
  drops.renderOrder=-1;
  drops.onBeforeRender=renderer=>{
    height.value=renderer.getCurrentViewport(viewport).w;
    const sky=uniforms.uSky.value;
    const wet=sky.w>.001||sky.z>.34;
    let start=wet?g.userData.fixed:0,end=wet?g.index.count:g.userData.fixed;
    if(span.frame===renderer.info.render.frame){
      start=lowerBound(keys,span.min,start,end);
      end=lowerBound(keys,span.max,start,end);
    }
    g.setDrawRange(start,end-start);
  };
  return drops;
}
