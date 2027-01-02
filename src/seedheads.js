import * as T from 'three';
import {random,TAU,ramp} from './math.js';
import {fieldInstances,airFlow} from './fieldGust.js';
import {trace,upland} from './fieldSlope.js';

// Tapered ribbons rooted in separate points on the bank. A second,
// shorter generation of fine blades breaks the edges of the open clods.
function blades(count,lod,r){
  const v=[],leaf=[],edge=[],ids=[];
  const fine=random(97302+lod);
  for(let i=0;i<count+(lod===0?8:16);i++){
    const short=i>=count;
    const sample=short?fine:r;
    const th=sample()*TAU,rad=(short?.893:.632)*Math.sqrt(sample());
    const x=rad*Math.sin(th),z=rad*Math.cos(th);
    const ear=!short&&(lod===0?i%9===0:i%6===0);
    const lean=(ear?.224:.74)*(x+.437*(sample()-.5));
    const depth=(ear?.236:.81)*(z+.472*(sample()-.5));
    const k=ear?1.069+sample()*.296:short?.34+sample()*.354:.57+sample()*.74;
    const seed=sample();
    const w=(.692+sample()*.694)*(short?.00438:lod===0?.00487:.00684);
    let last=-1;
    function pair(t,width,dye=0,twist=0){
      const j=v.length/3;
      for(let side=-1;side<2;side+=2){
        v.push(x,t,z);
        leaf.push(lean,depth,k,seed);
        edge.push((side*width+twist)*w,.94+side*.13,short?-1:dye);
      }
      if(last>=0)ids.push(last,last+1,j,last+1,j+1,j);
      last=j;
    }
    function point(t,dye=0,twist=0){
      const j=v.length/3;
      v.push(x,t,z);
      leaf.push(lean,depth,k,seed);
      edge.push(twist*w,1.13,short?-1:dye);
      ids.push(last,last+1,j);
    }
    if(ear){
      pair(0,.46);
      pair(.519,.37);
      pair(.795,.29);
      pair(.861,1.08,.87,.147);
      pair(.926,.83,1.,-.263);
      point(1.031,.97,.549);
      for(const side of [-1,1]){
        const j=v.length/3;
        const lift=side<0?.031:0;
        for(const [t,b] of [[.819,.022],[.862,.61],[.984,1.943]]){
          v.push(x,t+lift,z);
          leaf.push(lean,depth,k,seed);
          edge.push(b*w*side,.89+.33*(t-.8),.913);
        }
        ids.push(j,j+1,j+2);
      }
    }else{
      pair(0,1.);
      if(!short){
        pair(.442,.926);
        pair(.749,.633);
      }
      point(1.);
    }
  }
  const g=new T.InstancedBufferGeometry();
  for(const [name,data,size] of [['position',v,3],['leaf',leaf,4],['edge',edge,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  g.setIndex(ids);
  return g;
}

const vertex=/*glsl*/`
  attribute vec4 base,sway,hill;
  attribute float turn;
  attribute vec4 leaf;
  attribute vec3 edge;
  ${airFlow}
  centroid varying vec3 tone;
  void main(){
    float d=base.y;
    mat2 twirl=mat2(sway.w,sway.z,-sway.z,sway.w);
    vec2 offset=base.w*twirl*position.xz;
    vec2 q=vec2(base.x,-d)+offset;
    float y=hill.x-dot(hill.zw,offset);
    float route=hill.y+offset.x+turn*offset.y;
    float seed=abs(sway.x);
    #if LAYER==0
      // The last small tussocks move with the aspect-dependent olive.
      // Keep them registered to the buried rather than the visible root.
      if(sway.x<0.){
        q.x+=hedge.x;
        route+=hedge.x;
        y=.218;
      }
    #endif
    // A long lens can reject much of the bank before sampling the
    // two shadow maps. The bound follows the entire blade, not a tip.
    vec4 clip=projectionMatrix*viewMatrix*vec4(q.x,y,q.y,1.);
    vec2 margin=(1.82*base.z*leaf.z+.218)*vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    if(any(greaterThan(abs(clip.xy),margin+clip.w))){
      tone=vec3(0.);
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float baseLevel=y;
    vec4 bed=seedBed(q,route,y);
    float rise=smoothstep(5.05,6.62,-q.y);
    y=mix(baseLevel,y,rise);
    float u=position.y,small=1.-step(-.5,edge.z);
    vec3 air=fieldWind(q,seed+.061*leaf.w);
    float dry=dryness(q);
    float gold=bed.w;
    float bare=bed.y;
    float prone=bed.z;
    float shoulder=prone*(1.-bare)*smoothstep(.51,1.17,abs(bed.x))*
      (1.-smoothstep(2.03,3.19,abs(bed.x)));
    float flutter=sin(seed*18.2+leaf.w*49.1+windPhase*3.72);
    vec2 lean=twirl*leaf.xy*(1.-.447*gold)+air.xy;
    lean+=vec2(.129*(sway.y-.31)+.067*flutter*wind,.071*(leaf.w-.5));
    lean=mix(lean,vec2(.464+.492*(seed-.47),-1.429)+.376*lean,.91*prone);
    float low=textureLod(grain,q*vec2(.00373,.0031),0.).r;
    float h=base.z*leaf.z*(1.+.219*gold)*(.81+.417*low);
    float clump=.5+.5*sin(1.68*q.x+1.04*q.y+sin(1.53*q.y));
    float wold=1.-smoothstep(12.,32.,d);
    float gap=smoothstep(.15,.91,abs(sin(.81*q.x+.48*q.y+.53)));
    h*=1.+wold*(.307*clump-.291*gap+.148*(low-.51));
    h*=(1.-.49*bare)*(1.-.312*prone);
    h=mix(h,.771*h+.036,small);
    if(sway.x<0.)h=base.z*leaf.z;
    float fall=dot(lean,lean);
    float hull=rise*(.046+.122*smoothstep(11.,37.,d))*(1.-bare)*(1.-.79*prone);
    vec3 p=vec3(q.x,y-.031+small*(.017+.799*hull),q.y);
    p.xz+=lean*h*u*(.12+.762*u)*inversesqrt(1.+.317*fall);
    float twist=.96*sin(31.91*leaf.w+9.47*seed)+.57*(u-.376);
    vec2 side=vec2(cos(twist),sin(twist));
    p.xz+=side*edge.x*(1.+.107*prone)*(1.-.24*bare);
    p.y+=h*u*inversesqrt(1.+1.481*u*fall+.092*wxAir.z);
    // Flattened grass follows the shoulder rather than disappearing
    // into it when the full length of a stem projects up the incline.
    p.y-=prone*dot(hill.zw,p.xz-q);
    p.y+=u*shoulder*(.047+.043*seed+.024*leaf.w);
    vec3 root=vec3(q.x,y+.24,q.y);
    float cover=canopyShadowAt(p);
    float irradiance=cropShade(root,vec3(hill.z,1.,hill.w),cover);
    vec3 weather=weatherPatch(root.xz,cover);
    float straw=clamp(.691*dry+.179*sway.y+.106*leaf.w+.122*smoothstep(19.,49.,d),0.,1.);
    straw=mix(straw,.973,.811*prone);
    vec3 stem=mix(vec3(.169,.246,.109),vec3(.464,.371,.163),straw);
    vec3 ear=mix(vec3(.469,.389,.184),vec3(.829,.671,.378),.17+.61*leaf.w+.22*sway.y);
    stem=mix(stem,ear,gold);
    float fleck=smoothstep(.694,.96,leaf.w*.52+seed*.48);
    stem+=vec3(.094,.106,.072)*(u-.23)+vec3(.126,.113,.079)*fleck;
    stem*=.701+.399*leaf.w+.219*sway.y;
    vec3 oat=mix(vec3(.386,.319,.155),vec3(.811,.692,.471),seed);
    vec3 col=mix(stem,oat,max(0.,edge.z));
    col+=vec3(.071,.058,.034)*prone;
    float glint=1.-smoothstep(0.,.126,abs(.573*lean.x-.226*lean.y+.452*leaf.w-.398));
    float gleam=(.135*glint+.163*air.z)*smoothstep(.24,1.,u);
    float edgeLight=dot(fieldSun.xz,side)*.179*sign(edge.x)*wxLight.w;
    col=col*(edge.y+edgeLight)*(.442+.641*smoothstep(.04,.916,u));
    col+=vec3(.624,.631,.417)*gleam;
    col*=.69+.257*low+.147*dry+.153*clump-.089*gap;
    col*=irradiance;
    col+=vec3(.014,.047,.113)*max(0.,1.-irradiance);
    col+=vec3(.184,.137,.067)*max(0.,irradiance-1.);
    float gloss=glint*.61*u;
    col=fieldDistance(col,p);
    col=surface(col,weather,gloss);
    #if LAYER>0
      col=wetCrop(col,cropSpray(q,irradiance,weather.y),gloss);
    #endif
    tone=pow(max((col+.055)/1.055,vec3(.008)),vec3(2.4));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

const fragment=/*glsl*/`
  centroid varying vec3 tone;
  void main(){
    gl_FragColor=vec4(tone,1.);
    #include <colorspace_fragment>
  }`;

function layer(uniforms,lod,min,max,count,r,shade){
  const roots=[],sway=[];
  // Uniform area sampling avoids bands of clumps across the contour.
  const n=lod===0?2350:2376;
  for(let i=0;i<n;i++){
    const d=Math.sqrt(min**2+(max**2-min**2)*r());
    const x=(r()-.5)*(d*2.04+.63);
    const a=Math.sin(1.037*x+.674*d)*Math.cos(.4*x-.815*d);
    const b=Math.cos(2.664*x-1.482*d)*Math.cos(.738*x+1.92*d);
    const clump=.57*a+.43*b;
    const gully=ramp(.77,.12,Math.abs(x-trace(d)))*(1.-ramp(14,28,d));
    const width=lod===0?.223+.119*r():.431+.174*r();
    const vigour=(.73+.467*r()+.224*clump)*(1.-.284*gully);
    const length=vigour*(.247+.066*ramp(8,16,d)+.086*ramp(19,39,d));
    roots.push(x,d,length,width);
    const angle=TAU*r();
    sway.push(r(),r(),Math.sin(angle),Math.cos(angle));
  }
  const geometry=blades(count,lod,r);
  // Sparse short shoots surrounding the tread, never an empty rectangle
  // under the canopy. Give these their own stream so the hillside is stable.
  {
    const rare=random(433608+lod);
    for(let i=0;i<(lod===0?165:179);i++){
      const d=min+(Math.min(max,23.73)-min)*rare();
      const x=trace(d)+1.963*(rare()-.602);
      const a=TAU*rare();
      roots.push(x,d,.107+.118*rare(),.12+.147*rare());
      sway.push(rare(),rare(),Math.sin(a),Math.cos(a));
    }
    if(lod===0)for(let i=0;i<72;i++){
      const a=TAU*rare(),f=rare();
      const x=.17+1.19*f+(rare()-.47)*.471;
      const d=11.9-.932*f-.48*rare()-.04;
      roots.push(x,d,.091+.193*rare(),.09+.14*rare());
      sway.push(-rare(),rare()*.61,Math.sin(a),Math.cos(a));
    }
    // The uphill bank is foreshortened in the normal view but can be
    // examined from the side. Grow a mix of heights across the shoulder.
    if(lod===1)for(let i=0;i<152;i++){
      const d=13.72+1.72*rare()+4.37*rare()**2;
      const x=trace(d)-.236-1.663*rare();
      const a=TAU*rare();
      roots.push(x,d,.149+.163*rare(),.184+.191*rare());
      sway.push(rare(),rare()*.81,Math.sin(a),Math.cos(a));
    }
  }
  const material=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment,defines:{LAYER:lod}
  });
  const m=new T.Mesh(geometry,material);
  m.name=lod===0?'Bentgrass and wild oats':'Long grass along the bank';
  fieldInstances(m,roots,sway);
  const hill=new Float32Array(roots.length),root=geometry.attributes.base;
  const bend=new Float32Array(root.count);
  for(let i=0;i<root.count;i++){
    const x=root.getX(i),d=root.getY(i),k=Math.max(.16,d*.011);
    hill[i*4]=upland(x,d);
    hill[i*4+1]=x-trace(d);
    bend[i]=(trace(d+.11)-trace(d-.11))/.22;
    hill[i*4+2]=(upland(x-k,d)-upland(x+k,d))/(2*k);
    hill[i*4+3]=(upland(x,d+k)-upland(x,d-k))/(2*k);
    if(geometry.attributes.sway.getX(i)>=0)shade(x,d,root.getZ(i),root.getW(i));
  }
  geometry.setAttribute('hill',new T.InstancedBufferAttribute(hill,4));
  geometry.setAttribute('turn',new T.InstancedBufferAttribute(bend,1));
  return m;
}

export function meadowStems(uniforms){
  const r=random(303318);
  // A very low layer of occlusion at the root of each physical tuft.
  // The second channel carries the taller, displaced clump shadows.
  const W=1024,H=512,mask=new Uint8Array(W*H*2);
  function shade(x,d,h,width){
    const cx=(x+34)*W/68,cy=d*H/34;
    const rad=(width*.564+.042)*H/34;
    for(let j=Math.max(0,Math.floor(cy-rad));j<Math.min(H,cy+rad);j++){
      for(let i=Math.max(0,Math.floor(cx-rad));i<Math.min(W,cx+rad);i++){
        const q=Math.max(0,1-((i+.5-cx)**2+(j+.5-cy)**2)/(rad*rad));
        const index=(i+W*j)*2;
        mask[index]=Math.min(255,mask[index]+q*q*228);
        mask[index+1]=Math.min(255,mask[index+1]+q*h*631);
      }
    }
  }
  const layers=[layer(uniforms,0,5.86,14.21,13,r,shade),layer(uniforms,1,13.67,31.76,10,r,shade)];
  const t=new T.DataTexture(mask,W,H,T.RGFormat);
  t.generateMipmaps=true;
  t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;
  t.needsUpdate=true;
  uniforms.swardContact={value:t};
  return layers;
}
