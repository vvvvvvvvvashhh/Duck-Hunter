import * as T from 'three';
import {cloudFieldGLSL} from './cloudLight.js';
import {canopyGLSL} from './canopyLight.js';
import {clamp,ramp,mix,random,TAU} from './math.js';

const V=(...xyz)=>new T.Vector3(...xyz);
const {sin,cos,exp}=Math;

// Newly released olive leaf, ribbed and slightly curled along the stem.
function leaf(){
  const g=new T.BufferGeometry(),p=[],tex=[],idx=[];
  for(let i=0;i<13;i++){
    const u=i/12, w=Math.pow(Math.sin(Math.PI*u),.68)*(.174+.023*u);
    for(let j=-1;j<=1;j++){
      const tip=j*w;
      const a=p.length/3;
      p.push(tip+.035*sin(u*3.4),u-.5-.019*Math.abs(j),
        .096*sin(3.3*u)+.041*Math.abs(j)+.41*(u-.5)*tip);
      tex.push(j,u);
      if(i>0&&j>-1)idx.push(a-4,a-1,a,a-4,a,a-3);
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}
function shedding(scene,grove){
  const r=random(771912),matrix=new T.Object3D(),leaves=[];
  const m=new T.InstancedMesh(leaf(),new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:grove.light,vertexShader:`
      varying vec2 st; varying vec3 n,tint,point;
      void main(){
        st=uv;n=mat3(instanceMatrix)*normal;tint=instanceColor;
        point=(instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      ${cloudFieldGLSL}
      ${canopyGLSL}
      uniform vec3 uRay,uReflection;
      uniform vec4 uWater,uSkylight,uBeam;
      varying vec2 st; varying vec3 n,tint,point;
      void main(){
        // Even a detached leaf turns in and out of the moving canopy
        // shadow. Separate reflected sky from light through the blade.
        vec3 V=normalize(cameraPosition-point);
        vec3 N=normalize(n);
        bool underside=dot(N,V)<0.;
        if(underside)N=-N;
        float d=dot(N,uRay);
        float over=smoothstep(.14,.86,uSkylight.w);
        float wet=uWater.x;
        float open=cloudDirect(point)*(1.-.93*canopyShade(point,1.3));
        float midvein=1.-smoothstep(.016,.113+fwidth(st.x)*.24,abs(st.x));
        float fibre=.5+.5*sin(61.*(st.y-.103*abs(st.x))+.67*st.x);
        float sky=smoothstep(-.7,.86,N.y);
        vec3 base=tint*(.82+.14*st.y+.11*fibre);
        if(underside)base=mix(base,vec3(.23,.255,.131),.26);
        base=mix(base,vec3(.41,.374,.113),.51*midvein);
        vec3 skyColor=mix(vec3(.59,.506,.381),vec3(.70,.83,1.04),sky);
        vec3 ambient=uSkylight.rgb*skyColor*(.52+.34*sky-.19*over);
        vec3 c=base*(1.-.2*wet)*ambient;
        vec3 direct=uBeam.rgb*(.24+.76*open);
        float trans=max(-d,0.)*(1.-.41*midvein);
        c+=base*direct*(1.83*max(0.,d)+vec3(1.57,1.42,.81)*trans);
        float key=max(0.,dot(N,normalize(uRay+V)));
        float shine=smoothstep(.03,.69,reflect(-V,N).y);
        c+=direct*vec3(.292,.266,.166)*pow(key,18.+13.*wet);
        c+=uReflection*(.015+.071*wet)*shine*(.62+.38*sky);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }),28);
  const palette=[0x7c8d30,0x8b9537,0x8d782e,0xb29531,0xbf9239,0x708239].map(n=>new T.Color(n));
  m.setColorAt(0,palette[0]);
  scene.add(m);m.name='Olive chaff';
  m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  let next=1.17,previous=0;
  function drop(tree,count,e=1){
    const src=tree?grove.tree:grove.bush;
    const x0=(tree?.87:-.76)+src.position.x;
    const y0=tree?2.96+1.56*r():1.23+.48*r();
    for(let i=0;i<count&&leaves.length<28;i++){
      const scale=(.071+.069*r())*(tree?1:.89);
      leaves.push({p:V(x0+(r()-.5)*.48,y0+(r()-.5)*.65,src.position.z+.37+r()*.79),
        v:V((tree?.565:-.154)+.819*r(),(r()-.34)*e*1.5,1.031+r()*1.82),
        phase:r()*TAU,age:0,scale,spin:r()*3.7+2.1,rate:.62+.54*r(),c:palette[(r()*palette.length)|0]});
    }
  }
  function update(t,dt,wind){
    if(t>next&&(wind>.843||t>next+2.52)){
      drop(r()<.79,wind>1.04?4:2);
      next=t+2.72+r()*2.48;
    }
    if(t>0&&previous===0)drop(true,1,.36);
    previous=t;
    for(let i=leaves.length-1;i>=0;i--){
      const a=leaves[i];
      if(a.p.y<.278||a.age>6.7){leaves.splice(i,1);continue}
      const phi=a.spin*a.age+a.phase;
      const arc=sin(phi+cos(phi*.61));
      const du=1-exp(-dt*4.1);
      a.v.x+=du*((.75+.63*arc)*wind+.58*sin(phi*1.265)-a.v.x);
      a.v.z+=du*(.471*cos(phi*1.4)+.69+.86*wind-a.v.z)*.46;
      a.v.y+=du*(-.828*a.rate+.444*cos(phi*2.02)-a.v.y);
      a.p.addScaledVector(a.v,dt);
      a.age+=dt;
    }
    m.count=leaves.length;
    m.visible=m.count>0||!t;
    if(!m.count)return;
    for(let i=0;i<m.count;i++){
      const a=leaves[i],phase=a.phase+a.age*a.spin;
      matrix.position.copy(a.p);
      matrix.scale.setScalar(a.scale*(1-ramp(6.33,6.7,a.age)));
      matrix.rotation.set(phase+.84*sin(.6*phase),.65*phase+sin(1.7*phase),2.13*sin(phase*.803)+a.phase);
      matrix.updateMatrix();m.setMatrixAt(i,matrix.matrix);m.setColorAt(i,a.c);
    }
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
  }
  return {drop,update};
}

// Water shaken out of the grass, bits of oat, and plume seeds. The
// refraction highlight is stretched only along the projected velocity.
function spindrift(scene){
  const r=random(386472),max=480,bag=[];
  const g=new T.BufferGeometry(),p=new Float32Array(max*3),data=new Float32Array(max*4),dirs=new Float32Array(max*3);
  const put=(name,a,w)=>g.setAttribute(name,new T.BufferAttribute(a,w).setUsage(T.DynamicDrawUsage));
  put('position',p,3);put('spray',data,4);put('motion',dirs,3);
  const u={height:{value:960},t:{value:0},focus:{value:5},z:{value:1}};
  const sprites=new T.Points(g,new T.ShaderMaterial({
    uniforms:u,depthWrite:false,transparent:true,
    vertexShader:`
      attribute vec4 spray;attribute vec3 motion;
      varying vec4 data;varying vec3 speed;
      uniform float height,t,focus,z;
      void main(){
        vec4 at=viewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*at;
        vec3 d=mat3(viewMatrix)*motion;
        float depth=max(.41,-at.z);
        vec2 sm=(d.xy+at.xy*d.z/depth)*vec2(1.,-1.);
        float s=length(sm);
        float nearBlur=height*.00232*abs(1./depth-1./focus);
        float blink=pow(max(.0,cos(t*22.1+spray.z*73.+position.x)),8.);
        float dew=step(spray.x,.5);
        float k=height*projectionMatrix[1][1]*.5/depth;
        float radius=k*spray.y+nearBlur;
        float stretch=clamp(1.+s*.0019*k/max(1.,radius),1.,2.87);
        gl_PointSize=clamp(radius*stretch*(dew>.5?2.6:1.54),1.4,31.);
        speed=vec3(sm/max(s,.0001),stretch);
        data=vec4(spray.x,blink,spray.z,spray.w*(.56+.44*min(1.,radius)) / max(1.,nearBlur*1.42));
      }`,
    fragmentShader:`
      varying vec4 data;varying vec3 speed;
      void main(){
        vec2 p=(gl_PointCoord-.5)*2.;
        vec2 q=vec2(dot(p,speed.xy),dot(p,vec2(speed.y,-speed.x))*speed.z);
        float d=dot(q,q);
        float v=data.y;
        vec3 c=mix(vec3(.51,.334,.13),vec3(1.33,1.078,.585),data.z);
        float a;
        if(data.x<.5){
          float core=1.-smoothstep(.005,.27,d);
          float disc=1.-smoothstep(.18,.49,d);
          c=mix(vec3(.223,.249,.181),vec3(1.78,1.63,1.435),.44+.41*v+core*.414);
          a=.443*core+.21*disc+.57*v*exp(-3.1*d);
        }else{
          float seed=(1.-smoothstep(.17,.71,abs(q.x)))*(1.-smoothstep(.1,.54,abs(q.y)));
          a=seed*(.82+v*.26)+.163*exp(-4.5*d);
          if(data.x>1.8){
            c=vec3(1.18,1.084,.841);
            a=.32*(1.-smoothstep(.1,.81,d))+.51*seed;
          }
        }
        gl_FragColor=vec4(c,clamp(a*data.w,.0,.95));
        #include <colorspace_fragment>
      }`
  }));
  sprites.name='Dew and thistledown';sprites.frustumCulled=false;sprites.renderOrder=23;scene.add(sprites);
  function burst(x,y,z,power,kind){
    const count=Math.round((kind==='shake'?39:kind==='emerge'?65:kind==='land'?43:14)*power);
    for(let i=0;i<count;i++){
      const type=r()<.53?0:r()<.58?1:2;
      const az=TAU*r(),dx=cos(az),dz=sin(az);
      const mag=(.38+r()**.63*1.26)*power;
      const life=type===0?.49+.29*r():type===1?.72+r()*.43:1.042+r()*.812;
      const radius=kind==='shake'?.136:kind==='land'?.139:.224;
      bag.push({x:x+radius*dx*(.21+.91*r()),y:y+(r()-.41)*.114,z:z+radius*dz,
        vx:dx*mag+.068,vy:mag*(type===0?1.92:type===1?1.28:.788)+.27,
        vz:dz*mag+.34,a:0,life,k:r(),type,size:type===0?.0021+.0032*r():.0041+.0092*r()});
    }
    if(bag.length>max)bag.splice(0,bag.length-max);
  }
  function fling(origin,velocity,power,n){
    for(let j=0;j<n;j++){
      const a=TAU*r(),d=power*(.76+1.42*r());
      const mag=.44+.34*r(),pace=r(),kind=r();
      bag.push({x:origin.x+.021*(r()-.5),y:origin.y+.029*(r()-.5),z:origin.z+.035*(r()-.5),
        vx:velocity.x*mag+d*Math.cos(a),vy:velocity.y*mag+.33+pace*1.57*power,
        vz:velocity.z*mag+d*Math.sin(a),a:0,life:.36+r()*.438,k:kind,type:0,
        size:.0018+.00472*r()**1.67});
    }
    if(bag.length>max)bag.splice(0,bag.length-max);
  }
  function update(t,dt,w,h,f,zoom){
    u.t.value=t;u.height.value=h;u.focus.value=f;u.z.value=zoom;
    let n=0;
    for(let i=bag.length-1;i>=0;i--){
      const a=bag[i];
      a.a+=dt;
      if(a.a>a.life||a.y<.32){bag.splice(i,1);continue}
      const plume=a.type===2;
      const drag=1-exp(-dt*(plume?3.7:a.type===1?1.81:.53));
      a.vx+=drag*(w*.65+.268*cos(t*11.+a.k*52)-a.vx);
      a.vz+=drag*(.23*sin(t*8.74+a.k*31)-a.vz);
      a.vy+=dt*(plume?-1.738:a.type===1?-6.48:-9.81)-drag*a.vy;
      p[n*3]=a.x+=dt*a.vx;p[n*3+1]=a.y+=dt*a.vy;p[n*3+2]=a.z+=dt*a.vz;
      dirs[n*3]=a.vx;dirs[n*3+1]=a.vy;dirs[n*3+2]=a.vz;
      data[n*4]=a.type;data[n*4+1]=a.size;data[n*4+2]=a.k;
      data[n*4+3]=ramp(a.life,a.life*.61,a.a);
      n++;
    }
    g.setDrawRange(0,n);sprites.visible=!!n||!t;
    if(n)for(const att in g.attributes)g.attributes[att].needsUpdate=true;
  }
  return {burst,fling,update};
}

export function createGusts(scene,grove){
  const leaves=shedding(scene,grove),drops=spindrift(scene);
  function update(t,dt,wind,h,f,zoom){
    leaves.update(t,dt,wind);drops.update(t,dt,wind,h,f,zoom);
  }
  return {update,drop:leaves.drop,spray:drops.burst,fling:drops.fling};
}
