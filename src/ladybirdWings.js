import * as T from "three";
import {ramp,TAU} from "./math.js";

const membraneVS=/*glsl*/`
varying vec2 st;
varying vec3 wp;
varying float sampleWeight;
attribute float weight;
void main(){
  st=uv;
  sampleWeight=weight;
  vec4 p=modelMatrix*vec4(position,1.);
  wp=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;

const membraneFS=/*glsl*/`
uniform vec3 lightDir;
uniform vec4 climate;
uniform float shutter;
varying vec2 st;
varying vec3 wp;
varying float sampleWeight;
float strut(vec2 p,vec2 a,vec2 b){
  vec2 delta=b-a;
  vec2 d=p-a;
  return length(d-delta*clamp(dot(d,delta)/dot(delta,delta),.0,1.));
}
void main(){
  vec3 v=normalize(cameraPosition-wp);
  vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
  if(dot(n,v)<0.)n=-n;
  vec2 p=st*vec2(2.51,1.);
  vec2 root=vec2(0.,.67),joint=vec2(1.16,.64),kink=vec2(1.68,.76);
  float vein=strut(p,root,joint);
  vein=min(vein,strut(p,joint,kink));
  vein=min(vein,strut(p,kink,vec2(2.51,.72)));
  vein=min(vein,strut(p,vec2(.16,.62),vec2(1.33,.28)));
  vein=min(vein,strut(p,vec2(1.33,.28),vec2(1.93,.32)));
  vein=min(vein,strut(p,vec2(1.93,.32),vec2(2.34,.04)));
  vein=min(vein,strut(p,vec2(1.93,.32),kink));
  vein=min(vein,strut(p,joint,vec2(1.33,.28)));
  vein=min(vein,strut(p,vec2(.62,.48),vec2(1.02,.02)));
  vein=min(vein,strut(p,vec2(.08,.22),vec2(.84,.16)));
  float border=min(st.y,1.-st.y);
  float aa=min(.12,length(fwidth(p))*.43);
  float dark=1.-smoothstep(.003,.015+aa,vein);
  dark=max(dark,1.-smoothstep(.003,.032+aa,border));
  dark=max(dark,.73*smoothstep(.85,.96,st.y));
  float nv=clamp(dot(v,n),0.,1.);
  float sun=pow(max(.0,dot(n,normalize(v+lightDir))),61.);
  float tint=.5+.5*sin(st.x*41.+st.y*11.+nv*17.);
  vec3 silver=mix(vec3(.327,.379,.328),vec3(.624,.471,.291),tint);
  vec3 film=mix(silver,vec3(.072,.036,.009),dark);
  film+=vec3(.641,.762,.896)*pow(1.-nv,2.)*.69;
  film+=climate.x*sun*vec3(1.74,1.34,.791);
  float alpha=.385+.45*dark+.092*(1.-nv)+.3*sun;
  gl_FragColor=vec4(film,alpha*mix(1.,shutter,1.-step(.5,sampleWeight))*sampleWeight);
  #include <colorspace_fragment>
}`;

// A hindwing doubles back at a transverse fold beneath the hard case. The
// distal fan straightens after the first part of the wing has swung out.
export function makeFlightWings(parent,uniforms) {
  const geo=new T.BufferGeometry();
  const rows=26,cols=7;
  const vertices=(rows+1)*(cols+1);
  const position=new T.BufferAttribute(new Float32Array(vertices*6*3),3);
  position.setUsage(T.DynamicDrawUsage);
  const uv=[],weight=[],index=[];
  for(let frame=0;frame<3;frame++) {
    for(let side=0;side<2;side++) {
      const start=(frame*2+side)*vertices;
      for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
        uv.push(j/rows,i/cols);
        weight.push(frame===0?1:.197);
        if(j*i) {
          const b=start+j*(cols+1)+i,a=b-cols-1;
          index.push(a-1,b-1,b,a-1,b,a);
        }
      }
    }
  }
  geo.setAttribute("position",position);
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setAttribute("weight",new T.Float32BufferAttribute(weight,1));
  geo.setIndex(index);
  const shutter={value:0};
  const mat=new T.ShaderMaterial({vertexShader:membraneVS,fragmentShader:membraneFS,
    uniforms:{...uniforms,shutter},transparent:true,depthWrite:false,side:T.DoubleSide});
  mat.forceSinglePass=true;
  // A transparent wing still has a focus distance. Write the central
  // pose to the focal plane, after blending its weaker shutter samples.
  // Otherwise the blur kernel sees the field through the membrane and
  // only the part crossing the sharp leaf survives the focus pull.
  const central=new T.ShaderMaterial({
    vertexShader:membraneVS,fragmentShader:membraneFS,uniforms:mat.uniforms,
    transparent:true,depthWrite:true,side:T.DoubleSide,forceSinglePass:true});
  const primary=rows*cols*2*6;
  geo.addGroup(primary,primary*2,0);
  geo.addGroup(0,primary,1);
  const wings=new T.Mesh(geo,[mat,central]);
  wings.name="Hindwings • radial veins, transverse fold";
  wings.frustumCulled=false;
  wings.visible=false;
  parent.add(wings);
  return function unfold(age,spread,air) {
    wings.visible=spread>.013;
    if(!wings.visible)return;
    shutter.value=air;
    const frames=air>.03?3:1;
    geo.setDrawRange(0,rows*cols*2*6*frames);
    for(let frame=0;frame<frames;frame++){
      const t=age+(frame===0?0:frame===1?.0039:-.0039);
      for(let side=0;side<2;side++){
        const sign=side?-1:1;
        const start=(2*frame+side)*vertices;
        const phase=TAU*(12.3*t+4.74*t*t)+sign*.094;
        // Before the beetle clears the blade, beat above the back. The first
        // two downstrokes lengthen as the feet and the wing tips rise.
        const drop=ramp(.031,.198,t);
        const flap=.036+.065*spread+air*((.347+.333*drop)*Math.sin(phase)+.241-.368*drop);
        const turn=.23+.824*ramp(.0,.76,spread)+air*.183*Math.cos(phase);
        const up=Math.sin(flap),out=Math.cos(flap);
        const fold=2.97*(1-ramp(.32,.996,spread));
        const foldX=Math.cos(fold),foldY=Math.sin(fold);
        const elbow=6.62*ramp(.07,.69,spread);
        for(let j=0;j<=rows;j++) {
          const u=j/rows;
          const sweep=turn-.403*ramp(.29,.89,u)*spread;
          const c=Math.cos(sweep),s=Math.sin(sweep);
          const tip=Math.max(0,u-.545)*19.66;
          const length=19.66*Math.min(u,.545)+tip*foldX;
          const wide=(.19+3.73*Math.sin(Math.PI*u)**.71)*(.34+.66*ramp(.24,.53,u))*
            (.33+.67*ramp(.21,.91,spread));
          const lag=.97*air*u*u*Math.cos(phase-.537);
          for(let i=0;i<=cols;i++) {
            const v=i/cols*2-1;
            const chord=(v-.11)*wide-tip*foldY*.939;
            const curve=.11*(1-v*v)*wide-tip*foldY*.117+
              lag*(.6-.57*v)+.21*Math.sin(u*8.76+v*.6)*u;
            // The first few millimetres route below the raised shoulder.
            // From that elbow the wing can sweep without cutting the shell.
            const held=Math.min(length,elbow);
            const r=held+out*(length-held)-up*curve;
            const x=2.52-c*r+s*chord;
            const y=sign*(1.89+s*r+c*chord);
            const z=4.34-2.27*ramp(.0,.39,u)*ramp(.03,.68,spread)+up*(length-held)+out*curve;
            position.setXYZ(start+j*(cols+1)+i,x,y,z);
          }
        }
      }
    }
    position.needsUpdate=true;
  };
}
