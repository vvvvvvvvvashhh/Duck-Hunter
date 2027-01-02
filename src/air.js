import {cinema} from './edition.js';
import * as T from 'three';
import {sunFrame,apertures} from './sunlight.js';
import {random,clamp,mix,TAU,ramp} from './math.js';

function pollen(scene,camera){
  const r=random(3403),pts=[],settings=[];
  for(let i=0;i<(cinema?327:203);i++){
    const z=1.2+r()*10;
    if(i<203)pts.push((r()-.5)*2.21*z, (i<139?.72:1.28)+.95*r()**2,-z);
    else {
      const d=4.9+6.6*r();
      pts.push(-d*(.143+.52*r()),.61+r()*2.91,-d);
    }
    settings.push(r(),TAU*r(),r(),r());
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('settings',new T.Float32BufferAttribute(settings,4));
  const uniforms={...sunFrame(camera),wash:{value:0},drift:{value:0},clock:{value:0},wind:{value:.6},size:{value:0}};
  const m=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 settings;
      ${apertures}
      uniform float clock,wind,size,wash,drift;
      uniform vec3 uWorldSun;
      varying vec4 tint;
      void main(){
        vec3 p=position;
        vec4 a=settings;
        float t=clock*(.37+.49*a.z);
        p.x+=sin(a.y+t*.83)*.22+sin(t*2.31+a.x)*(.094+.042*wind);
        float range=-p.z*2.2;
        p.x=mod(p.x+(t+drift*(.29+.34*a.x))*(.061+.13*a.w)+range*.5,range)-range*.5;
        p.y+=sin(a.y+.98*t+p.x)*.074+cos(t*3.45+a.w*23.+a.x)*.037;
        p.z+=.074*cos(.64*t+a.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        float depth=max(.35,gl_Position.w);
        gl_PointSize=clamp(size*(.0021+.0029*a.x)/depth,1.,6.);
        float k=max(.0,cos(t*3.6+a.y));
        float sun=inShaft(p);
        ${cinema?`
        // Dust scatters most strongly looking back towards the sun.
        float phase=pow(max(0.,dot(normalize(p-cameraPosition),uWorldSun)),5.);
        gl_PointSize*=1.+sun*(.31+1.41*phase);
        k=min(1.,k+phase*sun*.47);
        `:''}
        float vigor=(.034+.14*k*k+sun*(.036+.246*k*k*k))*(1.-wash);
        tint=vec4(mix(vec3(.28,.213,.092),vec3(1.31,1.14,.692),a.w*.51+.37*k*sun),
          vigor*(.29+.58*a.x));
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.07,.49,d)));
        #include <colorspace_fragment>
      }`
  });
  const specks=new T.Points(g,m);specks.frustumCulled=false;specks.renderOrder=25;scene.add(specks);
  return (t,dt,w,h,climate)=>{
    // Rain scours dry pollen out of the air. Don't move the specks by
    // multiplying elapsed time by a changing wind speed.
    const wash=clamp((climate?.rain??0)*2.27+(climate?.wet??0)*.73);
    specks.visible=wash<.998;
    uniforms.wash.value=wash;
    uniforms.clock.value=t;uniforms.wind.value=w;uniforms.size.value=h;
    uniforms.drift.value+=dt*(.35*w+3.34*(climate?.gust??0));
  };
}

// Notches between barbs are sculpted into both edges. A raised quill turns
// in the sun as the vane rolls about its lengthwise axis.
function featherGeometry(){
  const p=[],uv=[],idx=[],r=random(856);
  const n=26;
  for(let i=0;i<=n;i++){
    const y=i/n;
    const breadth=(.008+.159*Math.sin(Math.PI*y)**.619)*(.518+.795*y)*ramp(.0,.16,y);
    const curl=.12*y*y, profile=-.077*Math.sin(y*3.67);
    for(let j=-1;j<=1;j++){
      const serr=i===8&&j>0||i===15&&j<0||i===19&&j>0||i===21&&j<0;
      const k=serr?.66:1-r()*.096;
      p.push(curl+j*breadth*(1+.19*j)*k,y-.5-.034*Math.abs(j)*k,profile+Math.abs(j)*.028);
      uv.push(.5+j*.5,y);
    }
    if(i>0)for(let j=0;j<2;j++){
      const b=(i-1)*3+j;
      idx.push(b,b+1,b+4,b,b+4,b+3);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export function createAir(scene,camera){
  const r=random(302);
  const count=112;
  const shape=featherGeometry();
  const load=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
  shape.setAttribute('bend',load);
  const light={value:new T.Vector3()};
  const f=new T.InstancedMesh(shape,new T.ShaderMaterial({
    uniforms:{light,uWorldSun:sunFrame(camera).uWorldSun},
    side:T.DoubleSide,
    vertexShader:`
      varying vec3 rgb;
      varying vec2 st;
      varying vec3 n;
      varying float down;
      attribute vec4 bend;
      void main(){
        st=uv;
        vec3 p=position;
        down=bend.w;
        p.x*=.817+.76*down;
        float t=uv.y;
        float b=bend.x*t*t+.036*sin(bend.z-4.2*t)*t;
        p.z+=b+p.x*bend.y*t;
        p.y-=.76*b*b;
        vec3 adjusted=normal-vec3(bend.y*t,2.*b,0.);
        n=normalize(mat3(instanceMatrix)*adjusted);
        rgb=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 n,rgb;
      varying vec2 st;
      varying float down;
      uniform vec3 light,uWorldSun;
      void main(){
        float edge=abs(st.x*2.-1.);
        float sun=dot(normalize(n),uWorldSun);
        float quill=1.-smoothstep(.0,.078,edge);
        float az=(st.y-.079*edge-.044*edge*edge)*208.;
        float vane=.938+.132*cos(az)*(1.-smoothstep(1.,4.8,fwidth(az)));
        float fray=smoothstep(.19,.955,edge);
        vec3 lightWhite=mix(vec3(1.,.913,.726),vec3(1.,.661,.307),light.y);
        vec3 c=rgb*(.493+light.x*(.786*max(sun,0.)+.37*abs(sun)))*vane;
        c+=vec3(.203,.151,.087)*quill*(1.-st.y);
        c+=lightWhite*(.019+.095*down)*pow(abs(sun),4.)*(.48+.76*fray)*light.x;
        c*=1.-.218*light.z;
        c+=vec3(.54,.72,.81)*light.z*pow(max(0.,dot(normalize(n),normalize(uWorldSun+vec3(0.,0.,1.)))),24.);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }),count);
  f.name='Windfall';
  f.frustumCulled=false;
  f.instanceMatrix.setUsage(T.DynamicDrawUsage);
  f.count=0;
  scene.add(f);
  const colors=[0x563224,0x77432b,0xb47047,0xf3e2be,0xe9d1a9,0x392822,0xd7c099,0xece3cc].map(c=>new T.Color(c));
  f.setColorAt(0,colors[0]);
  const pollenTick=pollen(scene,camera);
  const dummy=new T.Object3D(),active=[];
  const white=new T.Color(0xe6dac0),blue=new T.Color(0x43507a),umber=new T.Color(0x5e4029);
  function burst(origin,dir,hen=false){
    for(let i=0;i<27;i++){
      const angle=r()*TAU,speed=.53+2.52*r();
      active.push({p:origin.clone(),v:new T.Vector3(Math.cos(angle)*speed+.42*dir,Math.sin(angle)*speed+.47,r()*1.98-1.43),
        j:r()*TAU,spin:(r()-.54)*21,tilt:r()*2-1,settle:0,
        type:i<5?.012:.544+.456*r(),yaw:r()*2-1,
        age:0,size:(i<5?.077:.016)+r()**2*(i<5?.052:.031),density:i<5?.915+r()*.28:.49+.39*r(),drag:2.37+1.85*r(),
        tint:i===0?(hen?umber:blue):i===1?white:colors[Math.floor(r()*colors.length)],end:1.635+r()*2.32});
    }
    if(active.length>count)active.splice(0,active.length-count);
  }
  const normal=new T.Vector3(),force=new T.Vector3();
  function update(t,dt,wind,height,weather){
    light.value.set(weather?.sun??1,weather?.gold??0,weather?.wet??0);
    pollenTick(t,dt,wind,height,weather);
    let used=0;
    for(let i=active.length-1;i>=0;i--){
      const a=active[i];
      a.age+=dt;
      if(a.age>=a.end||a.p.y<.36){active.splice(i,1);continue}
      const k=a.age;
      // A broadside vane falls much more slowly than its quill does
      // edge-on. Integrate the gust relative to the turning surface.
      const settling=ramp(.065,.579,k),flutter=a.j+k*(6.37+4.64*a.type);
      const fl=Math.sin(flutter);
      const pitch=-1.49+(.513+.283*a.type)*fl+.643*Math.cos(k*5.17+a.j*1.5);
      const tumble=a.j+a.spin*(1-Math.exp(-k*2.88))*.44;
      const yaw=a.j+.34*a.spin*k+.281*Math.cos(1.86*flutter);
      dummy.rotation.set(mix(tumble,pitch,settling),yaw,
        mix(.62*k*a.spin,a.tilt+.52*Math.cos(flutter*1.3),settling),'YXZ');
      normal.set(0,0,1).applyQuaternion(dummy.quaternion);
      const ripple=wind*(.69+.189*Math.sin(a.p.y*4.-t*2.21));
      const wet=light.value.z;
      const sub=Math.max(1,Math.ceil(dt/.012)),ds=dt/sub;
      for(let it=0;it<sub;it++){
        force.set(ripple+.258*fl,.138*Math.sin(k*11.+a.j),.252+.19*Math.cos(flutter*.73)).sub(a.v);
        const broad=force.dot(normal);
        const mass=(1.+wet*.43)*a.density;
        const drag=a.drag*.796*force.length()/mass;
        a.v.addScaledVector(force,1.-Math.exp(-drag*ds));
        a.v.addScaledVector(normal,broad*(1.-Math.exp(-7.813*Math.abs(broad)*ds/mass)));
        a.v.y-=9.81*ds;
        a.p.addScaledVector(a.v,ds);
      }
      dummy.position.copy(a.p);
      const size=a.size*(1-ramp(a.end-.567,a.end,k));
      const flex=clamp(force.dot(normal)*.082,-.228,.228);
      load.setXYZW(used,flex,.131*fl+.221*a.yaw,flutter,a.type);
      dummy.scale.set(1.3*size,size,size);
      dummy.updateMatrix();f.setMatrixAt(used,dummy.matrix);f.setColorAt(used,a.tint);used++;
    }
    f.count=used;f.visible=used>0;
    if(used){load.needsUpdate=true;f.instanceMatrix.needsUpdate=true;f.instanceColor.needsUpdate=true}
  }
  return {update,burst};
}
