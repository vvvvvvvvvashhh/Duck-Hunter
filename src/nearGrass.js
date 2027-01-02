import {cinema} from './edition.js';
import * as T from 'three';
import {random,TAU} from './math.js';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {castGlsl} from './flightShade.js';

// The leaves closest to the observer occupy their own interval in
// depth, in front of the dog, flowers and field. An isolated plate of
// radiance and coverage lets a point on an edge go out of focus in
// *both* directions, instead of prescribing a sharp cut-out at the tip.
function plants(){
  const rnd=random(813721),rand=(a,b)=>a+(b-a)*rnd();
  const pos=[],base=[],colour=[],surf=[],idx=[];
  function vertex(p,root,h,v,u,m,mode,shade){
    pos.push(p.x,p.y,p.z);
    base.push(root[0],root[1],root[2],h);
    colour.push(m.r*shade,m.g*shade,m.b*shade);
    surf.push(u,v,mode,root[3]);
  }
  function quad(a,b,c,d){idx.push(a,b,d,b,c,d)}
  const dye=new T.Color(),V=T.Vector3;
  const axis=new V(),side=new V(),normal=new V(),at=new V(),pt=new V();
  // Each tuft has a manual location, but its phyllotaxis is irregular.
  // Axils grow towards the opening, then turn outward under tip weight.
  function tuft(fx,z,tall,hair,n,extent){
    const dir=fx<.5?1:-1;
    const s=rnd()*TAU;
    for(let j=0;j<n;j++){
      const p=s+j*2.39996+rand(-.17,.17);
      const co=Math.cos(p),si=Math.sin(p);
      const root=[fx,z+rand(-.118,.112),rand(-.055,.055),rand(0,TAU)];
      const h=j===0?tall:rand(.658,tall-.026);
      const bend=j===0?dir*extent:co*rand(.123,.303);
      const curl=j===0?-.223:rand(-.223,.075);
      const slopeD=rand(.085,.304)*si;
      const hinge=rand(-.06,.06);
      const twist=rand(-1.19,1.37)+(j===0?.64:0);
      const outset=rand(-.58,.65);
      const half=rand(.006,.0158);
      const scorch=(j>0&&rnd()<.21);
      dye.setHex(scorch?0xA4813F:rnd()<.4?0x667336:0x546429).multiplyScalar(rand(.70,1.24));
      const steps=20;
      for(let k=0;k<=steps;k++){
        const f=k/steps,q=.32+.68*f;
        // Fold the lamina about a real ridge. At low grazing angles
        // one side catches light while the neighbouring face goes dark.
        const ddy=2.93*curl*q*q+(.96*h-curl);
        const a=outset+twist*(q*q-.16);
        const w=half*((.7+q*.54)*Math.sqrt(Math.max(.0002,1.-q*q)))*(.97+.035*Math.sin(q*43+p));
        at.set(bend*q*q+hinge*q+co*.02,.04+(.96*h-curl)*q+curl*q*q*q,si*.013+slopeD*q*q);
        axis.set(2*bend*q+hinge,ddy,2*slopeD*q).normalize();
        side.set(Math.cos(a),0,Math.sin(a));
        normal.crossVectors(side,axis).normalize();
        side.crossVectors(axis,normal).normalize();
        const I=pos.length/3;
        for(const u of [-1,0,1]){
          pt.copy(at).addScaledVector(side,u*w).addScaledVector(normal,Math.abs(u)*w*(.41-.286*q));
          vertex(pt,root,q,q,u,dye,scorch?.5:0,u===0?1.143:1.);
        }
        if(k>0)for(let u=0;u<2;u++)quad(I+u-3,I+u-2,I+u+1,I+u);
      }
    }
    if(!hair)return;
    // A wild oat panicle droops from a single culm. Both the seed and
    // the finer awn are solid, tapered structures. No billboard texture.
    const root=[fx,z+.106,rand(-.04,.03),s];
    const h=tall+hair;
    function reed(t){
      return new V(.023+dir*(.316*t*t-.151*t),.02+h*t-.128*t**5,.119*t*t);
    }
    function rod(p,q,w0,w1,t0,t1,albedo,brightness){
      axis.subVectors(q,p).normalize();side.set(1,0,0);
      normal.crossVectors(side,axis).normalize();
      side.crossVectors(axis,normal);
      dye.setHex(albedo);
      const start=pos.length/3;
      for(let i=0;i<5;i++){
        let a=i*TAU/5;
        for(let j=0;j<2;j++){
          let w=j?w1:w0;
          pt.copy(j?q:p).addScaledVector(side,w*Math.cos(a)).addScaledVector(normal,w*Math.sin(a));
          vertex(pt,root,j?t1:t0,.48,0,dye,1,brightness);
        }
        let k=start+2*i,l=start+2*((i+1)%5);
        quad(k,l,l+1,k+1);
      }
    }
    for(let i=0;i<14;i++){
      const u=.44+.04*i;
      rod(reed(u),reed(u+.04),.0021-.0015*u,.0021-.0015*(u+.04),u,u+.04,0xb5a153,.85);
    }
    for(let k=0;k<9;k++){
      const f=.873+.0139*k,r=rand(.013,.041)*(1.45-.1*k);
      const a=k*2.43;
      const start=reed(f),tip=start.clone().add(new V(r*Math.cos(a)+dir*.022,r*.58,r*Math.sin(a)));
      rod(start,tip,.00094,.00056,f,f,0xBA9349,1.);
      const r1=rand(.011,.026);
      const bottom=tip.clone().add(new V(.003*Math.cos(a),-r1,.004*Math.sin(a)));
      const center=tip.clone().lerp(bottom,.46);
      rod(tip,center,.00074,.0031,f,f,0xb7883a,.82);
      rod(center,bottom,.0031,.0007,f,f,0xe1b361,1.);
      rod(bottom,bottom.clone().add(new V(dir*.011,-.026,0)),.00046,.0001,f,f,0xfcd78d,1.);
    }
  }
  tuft(-.024,1.564,1.071,.161,10,.201);
  tuft(.128,1.862,.934,0,10,.158);
  tuft(.244,1.572,.793,0,6,.066);
  tuft(.386,1.748,.767,0,5,.087);
  tuft(cinema?.652:.633,1.645,cinema?.704:.762,0,5,.099);
  tuft(.752,1.787,.821,0,9,-.29);
  tuft(.928,1.573,.984,0,12,.136);
  tuft(1.021,1.941,1.074,.124,11,.217);
  // Beyond the frame, lean reveals neighbouring clumps.
  tuft(-.152,1.647,1.051,0,7,.19);
  tuft(1.163,1.82,.922,0,8,.194);
  if(cinema){
    // Two different distances, with a clear line through the centre.
    tuft(.051,1.76,1.022,.163,5,.09);
    tuft(.847,1.395,.948,.069,4,-.102);
    tuft(.298,1.282,.812,0,4,-.172);
    tuft(.716,1.349,.797,0,4,.122);
  }
  const g=new T.BufferGeometry();
  for(const [key,data,width] of [['position',pos,3],['axil',base,4],['surface',surf,4],['pigment',colour,3]])
    g.setAttribute(key,new T.Float32BufferAttribute(data,width));
  g.setIndex(idx);
  return g;
}
const vertex=/*glsl*/`
uniform float time,wind,aspect;
uniform vec4 gustLight,contact;
attribute vec4 axil,surface;
attribute vec3 pigment;
varying vec3 normPos,colour,blade;
varying float folded;
void main(){
  float d=axil.y;
  float t=axil.w;
  float x=(axil.x-.5)*.72794047*d*max(.667,aspect)+axil.z;
  float scale=mix(.71,1.,smoothstep(.66,1.571,aspect));
  vec3 p=position;
  p.x*=scale;
  // At the narrow edge of the worn run leave only shorter sedges in
  // the clear sightline. Root positions and the outer stems stay fixed.
  float verge=(1.-smoothstep(.445,.77,aspect))*(1.-smoothstep(.14,.43,abs(x)));
  p.y-=.093*verge*t;
  float K=t*t;
  float phase=surface.w;
  float flow=1.912*time-2.58*x-2.11*d;
  float noise=(sin(flow+phase*.52)+.119*sin(time*9.309+phase)+.392*sin(flow*2.116+phase));
  float yaw=.412+.43*noise+.724*sin(time*1.563-1.331*x+.62*d);
  float gust=gustLight.y;
  float advance=(.04+.95*clamp((gustLight.x+.034)*.627,0.,1.)-.5)*3.77;
  float front=gust*exp(-1.35*(x-advance)*(x-advance));
  float brush=exp(-53.*(contact.x-x)*(contact.x-x))*contact.z;
  float drag=(.049*yaw*wind+.187*front+.113*brush*contact.y)*K;
  p.x+=x+drag;
  p.z-=d+.029*K*(noise*.49+.37*sin(flow+phase))*wind;
  p.y-=K*(.43*abs(drag)+.039*brush+.102*front+.021*wind*(.63+noise*.51));
  normPos=p;
  blade=surface.xyz;
  colour=pigment;
  folded=K;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const fragment=/*glsl*/`
varying vec3 normPos,colour,blade;
varying float folded;
uniform vec4 skyLight;
uniform vec3 uWorldSun,lightEvent;
${cloudFieldGLSL}
${canopyGLSL}
${castGlsl}
void main(){
  vec3 n=normalize(cross(dFdx(normPos),dFdy(normPos)));
  vec3 eye=normalize(cameraPosition-normPos);
  vec3 l=uWorldSun;
  float illum=cloudDirect(normPos)*(1.-canopyShade(normPos,2.07));
  float direct=illum*(1.-.96*skyLight.x)*(1.-flyover(normPos));
  float wet=lightEvent.z;
  float gold=skyLight.z;
  float f=dot(n,l);
  float wrap=.11+.89*max(f,0.)+.58*max(.0,-f);
  float gleam=pow(max(.0,dot(n,normalize(eye+l))),19.+wet*14.);
  vec3 sun=mix(vec3(1.08,1.,.742),vec3(1.44,.68,.307),gold);
  float edge=smoothstep(.72,.998,abs(blade.x));
  float bleached=smoothstep(.873,1.,blade.y+.046*sin(17.*blade.y+blade.x*.54));
  vec3 leaf=mix(colour,vec3(.387,.238,.069),bleached*.79);
  vec3 c=leaf*(vec3(.146,.189,.203)+sun*(.26+.972*direct)*wrap);
  float ridge=1.-smoothstep(.021,.087,abs(blade.x));
  float fibres=sin(32.*blade.x+sin(blade.y*1.418));
  float bladeOnly=1.-step(.95,blade.z);
  c*=1.+bladeOnly*(.072*fibres+.47*ridge+.41*edge);
  c+=sun*direct*(.129+.075*wet)*gleam+sun*direct*edge*folded*.061;
  c*=mix(.281,1.,smoothstep(.43,1.01,normPos.y));
  c=mix(c,c*vec3(.751,.888,1.14),skyLight.x);
  c+=lightEvent.x*(.05+.76*folded)*vec3(.087,.12,.19);
  ${cinema?`
  float oat=1.-bladeOnly;
  float fringe=pow(1.-abs(dot(eye,n)),2.);
  float hot=pow(max(0.,dot(n,normalize(eye+l))),72.);
  c+=sun*direct*folded*(oat*(.35+.43*fringe)+hot*(.96+1.3*wet));
  float cover=smoothstep(.55,1.04,normPos.y+.086*blade.y);
  c*=1.-.52*(1.-cover)*(1.-.77*skyLight.x)*(1.-.57*direct*folded);
  c+=vec3(.031,.047,.039)*(.43+.57*folded)*mix(.162+.35*wet,1.,cover);
  `:''}
  gl_FragColor=vec4(c,1.);
}`;
// Thin-lens gather in linear light. The prefilter contains premultiplied
// radiance. Bilinear coverage outside a silhouette still contributes.
export const closeLayer=/*glsl*/`
uniform sampler2D nearCover;
uniform vec3 span;
vec3 inTheGrass(vec3 rgb,vec2 uv,vec2 filmPos,float invD){
  if(filmPos.y>.589||invD>1.04||span.z<.00001)return rgb;
  float radius=span.z;
  float lod=max(.0,log2(radius*span.y*.64));
  vec4 base=textureLod(nearCover,uv,lod+.41);
  if(base.a<.0009)return rgb;
  vec2 r=vec2(1./aspect,1.)*radius;
  float kernel=max(.0,lod-1.09);
  vec4 c=textureLod(nearCover,uv,kernel)*1.45;
  vec2 p=vec2(.951057,.309017);
  mat2 stepA=mat2(.62349,.78183,-.78183,.62349);
  for(int i=0;i<7;i++){
    c+=textureLod(nearCover,uv+p*r*(i%3==0?.526:.815),kernel);
    p=stepA*p;
  }
  c=mix(c/8.45,base,.226);
  float fade=1.-smoothstep(.625,.831,invD);
  return mix(rgb,rgb*(1.-c.a)+c.rgb,fade);
}
`;
export function createForeground(renderer,camera,uniforms){
  const target=new T.WebGLRenderTarget(8,8,{depthBuffer:true,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true});
  target.texture.name='Nearest blades and seed heads';
  const own={contact:{value:new T.Vector4(0,0,0,-20)}};
  const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,
    uniforms:{...uniforms,...own},toneMapped:false});
  const mesh=new T.Mesh(plants(),mat);mesh.name='Eye-level sedge';mesh.frustumCulled=false;
  const span=new T.Vector3(),bg=new T.Color();
  uniforms.span={value:span};uniforms.nearCover={value:target.texture};
  function resize(w,h,low,ultra){
    const k=low?.371:ultra?.657:.519;
    span.set(Math.min(1480,Math.round(w*k)),Math.min(884,Math.round(h*k)),.0039);
    target.setSize(Math.max(16,span.x),Math.max(16,span.y));
  }
  function touch(x,delta,t){
    const v=own.contact.value;
    v.x=x;
    if(Math.abs(delta)>.003)v.y=delta>0?1:-1;
    v.z=1;v.w=t;
  }
  function draw(t,focus,zoom,shutter){
    if(!this.enabled){span.z=0;return}
    const v=own.contact.value,age=t-v.w;
    if(age>=0)v.z=Math.exp(-4.13*age)*Math.cos(11.2*age);
    const r=1/Math.max(1.02,1.721+camera.position.z)-1/Math.max(1.05,focus);
    span.z=Math.min(.021,.00046+Math.abs(r)*(.00811+.0131*Math.max(0,zoom-1))+.0013*shutter);
    if(cinema)span.z=Math.min(.024,span.z*1.94+.0007);
    const rect=uniforms.frame.value;
    if(rect.y-.5*rect.w>.581){span.z=0;return}
    const clearAlpha=renderer.getClearAlpha();
    renderer.getClearColor(bg);renderer.setClearColor(0,0);
    renderer.setRenderTarget(target);
    renderer.render(mesh,camera);
    renderer.setClearColor(bg,clearAlpha);
  }
  return {enabled:true,draw,touch,resize,compile:()=>renderer.compile(mesh,camera)};
}
