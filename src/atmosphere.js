import * as T from 'three';
import {clamp,random,TAU,ramp} from './math.js';
import {sunFrame,apertures,noteGust} from './sunlight.js';

// Optical thickness is evaluated per small moving pocket, with a falling
// pressure curve for the shot and a separate buoyant roll for field dust.
function eddies(){
  const r=random(84198);
  const n=new Uint8Array(128*128*2);
  for(let i=0;i<n.length;i++)n[i]=r()*256;
  const l=new T.DataTexture(n,128,128,T.RGFormat);
  l.wrapS=l.wrapT=T.RepeatWrapping;
  l.magFilter=l.minFilter=T.LinearFilter;
  l.needsUpdate=true;
  return l;
}
const dustVertex=/*glsl*/`
attribute vec4 place,variation;
varying vec4 a;
varying vec2 center;
varying vec3 dustWorld;
void main(){
  a=variation;
  float s=sin(variation.z),c=cos(variation.z);
  center=position.xy;
  vec4 eye=viewMatrix*vec4(place.xyz,1.);
  vec2 offset=place.w*mat2(c,s,-s,c)*(position.xy*vec2(1.,.845));
  eye.xy+=offset;
  dustWorld=place.xyz+transpose(mat3(viewMatrix))*vec3(offset,0.);
  gl_Position=projectionMatrix*eye;
}`;
const dustFrag=/*glsl*/`
${apertures}
varying vec4 a;
varying vec2 center;
varying vec3 dustWorld;
uniform sampler2D eddy;
vec2 n2(vec2 p){
  vec2 i=floor(p);
  vec2 d=fract(p);
  return texture2D(eddy,(i+d*d*(3.-2.*d)+.5)/128.).rg;
}
void main(){
  vec2 p=center;
  float d=dot(p,p);
  if(d>1.)discard;
  float sunlit=inShaft(dustWorld);
  vec2 k=p*(2.37-.69*a.x)+a.z*vec2(4.8,1.8);
  vec2 q=n2(k+vec2(-a.x,.43*a.x));
  vec2 b=n2(k*1.8+q*.81+a.x*.77);
  float h=.46*q.x+.31*b.y+.16*n2(4.25*k+1.31*b+q).x+.07*n2(k*9.+b*1.33).y;
  float density=smoothstep(.095,.721,h-.317*d)*smoothstep(.0,.8,1.-d);
  float alpha=clamp(a.w*density,0.,.41);
  vec3 color=mix(vec3(.94,.597,.219),vec3(.684,.685,.648),a.y);
  color*=.97+.37*b.x-.19*p.x+.14*p.y;
  color+=vec3(.52,.316,.122)*sunlit;
  gl_FragColor=vec4(color,alpha*(.77+.94*sunlit));
  #include <colorspace_fragment>
}`;
function pockets(scene,camera){
  const r=random(93163),bag=[];
  const g=new T.InstancedBufferGeometry();
  const patch=new T.PlaneGeometry(2,2);
  g.setAttribute('position',patch.attributes.position);g.setIndex(patch.index);
  const n=30;
  const pos=new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);
  const params=new T.InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('place',pos);g.setAttribute('variation',params);
  const mesh=new T.Mesh(g,new T.ShaderMaterial({vertexShader:dustVertex,fragmentShader:dustFrag,
    transparent:true,depthWrite:false,uniforms:{eddy:{value:eddies()},...sunFrame(camera)}}));
  g.instanceCount=0;
  mesh.frustumCulled=false;mesh.name='Turbulent wake';mesh.renderOrder=19;scene.add(mesh);
  function rise(x,y,z,density=.21,amount=3){
    for(let i=0;i<amount;i++){
      const side=i%2?-1:1;
      bag.push({x:x+side*(.078+r()*.16),y:y+.12*(r()-.4),z:z+.09*(r()-.5),
        vx:side*(.18+r()*.33),vy:.24+.33*r(),vz:.12*(r()-.2),s:.139+r()*.15,
        time:0,end:.495+.238*r(),phase:r()*TAU,power:density*(.493+.485*r()),kind:0});
    }
  }
  function shot(x,y){
    // The muzzle is just below the glass. Unproject it through the real
    // lens so that the whorl remains in the scene during recoil.
    const origin=new T.Vector3((x-.5)*.73+.18,-1.145,.33).unproject(camera);
    origin.sub(camera.position).multiplyScalar(.899/(-origin.z+camera.position.z)).add(camera.position);
    for(let i=0;i<4;i++){
      const side=i%2?-1:1;
      bag.push({x:origin.x+side*.025*r(),y:origin.y-.03*r(),z:origin.z-.031*i,
        vx:side*(.21+r()*.51)+.34*(x-.5),vy:.56+r()*.36+(1-y)*.513,vz:-(3.1+1.15*r()),
        s:.105+r()*.14,time:-i*.009,end:.353+.151*r(),phase:r()*TAU,
        power:.018+r()*.021,kind:1});
    }
  }
  function update(t,dt,wind,wet){
    if(bag.length>n)bag.splice(0,bag.length-n);
    let j=0;
    for(let i=bag.length-1;i>=0;i--){
      const b=bag[i];b.time+=dt;
      if(b.time>b.end){bag.splice(i,1);continue}
      if(b.time<=0)continue;
      const age=b.time/b.end;
      const slow=1-Math.exp(-dt*(b.kind?5.28:2.39));
      b.vx+=slow*(.35*wind+.17*Math.sin(b.phase+b.time*6)-b.vx);
      b.vy+=slow*(.13-b.vy);b.vz+=slow*(.006-b.vz);
      b.x+=dt*b.vx;b.y+=dt*b.vy;b.z+=dt*b.vz;
      const scale=b.s*(.334+1.47*Math.sqrt(age));
      const amount=ramp(0,b.kind?.07:.22,age)*(1-ramp(.079,1,age));
      pos.setXYZW(j,b.x,b.y,b.z,scale);
      params.setXYZW(j++,age,b.kind+.68*wet*(1-b.kind),b.phase+.23*age,b.power*amount*amount*(1-.38*wet*(1-b.kind)));
    }
    g.instanceCount=j;mesh.visible=j>0||!t;
    if(j)pos.needsUpdate=params.needsUpdate=true;
  }
  return {update,shot,rise};
}

// Pappus seeds carried across the lens. The fine filaments form a disc
// outside focus. Clusters catch light when a gust lifts them into a shaft.
function motes(scene,camera){
  const r=random(124813),p=[],a=[];
  const quiet=254,loose=158;
  for(let i=0;i<quiet;i++){
    const near=i<34;
    const z=near?.678+r()*1.83:2.66+r()*7.23;
    const sky=r()<.168;
    p.push((r()-.5)*2.3*z,1.01+z*(.113*r()-.071+(sky?.24*r():.165*r()**3)), -z);
    a.push(r(),r(),r(),near?1:0);
  }
  // A row of loose down in the actual gust path. The first coordinate
  // stores the time the bending stem releases it. Dormant seeds are
  // outside the draw range, and these share the existing points draw.
  for(let i=0;i<loose;i++){
    p.push((i+r())/loose,.59+.18*r(),-3.31-1.86*r());
    a.push(r(),r(),r(),2);
  }
  const u={...sunFrame(camera),wash:{value:0},t:{value:0},wind:{value:0},advection:{value:0},height:{value:0},focus:{value:4.2}};
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('drift',new T.Float32BufferAttribute(a,4));
  const m=new T.Points(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:u,
    vertexShader:`
      ${apertures}
      attribute vec4 drift;
      uniform float t,wind,height,advection,focus,wash;
      varying vec4 point;
      void main(){
        vec3 p=position;
        float d=-p.z;
        float k=drift.x*19.73;
        float orbit=t*(1.02+drift.z*.53);
        float phase=orbit+drift.z*31.2;
        float rise=1.;
        bool loose=drift.w>1.5;
        if(loose){
          float age=gustLight.x-.011-p.x*1.443;
          float life=.61+.88*drift.y;
          if(age<0.||age>=life){
            gl_Position=vec4(2.,2.,2.,1.);
            gl_PointSize=1.;
            point=vec4(0.);
            return;
          }
          float lift=1.-exp(-3.77*age);
          float u=smoothstep(0.,1.,p.x);
          float spin=drift.z*62.8+gustLight.w*4.+age*(2.7+drift.x*4.5);
          p.x=(u-.5)*source.z*d*.72794+.18*cos(spin)+age*(.39+.72*drift.z);
          p.y+=lift*(.139+.55*drift.x+.081*sin(spin*1.74))-.166*age*age;
          p.z+=lift*(.23*cos(spin*.782)+.17);
          rise=smoothstep(.0,.12,age)*(1.-smoothstep(.29,1.,age/life));
        }else{
          p.x+=advection*(.156+.346*drift.y)+.073*sin(orbit*.91+k)+.064*wind*cos(phase*2.14);
          p.x=mod(p.x+d*1.156,d*2.312)-d*1.156;
          p.y+=.047*cos(orbit*2.98+drift.x*25.)+.08*sin(orbit*1.54+drift.y*17.)+.12*wind;
          p.z+=.156*sin(orbit*.79+drift.y*18.);
        }
        vec4 camera=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*camera;
        float size=height*projectionMatrix[1][1]*.5/max(.3,-camera.z);
        float coc=height*.0136*abs(1./max(-camera.z,.31)-1./focus);
        float blink=pow(max(0.,cos(phase*1.81+drift.x*84.)),8.);
        float ray=inShaft(p);
        float dry=(1.-wash);
        float crown=smoothstep(6.8,9.8,d)*smoothstep(.96,1.62,p.y);
        float catches=crown*ray*blink*blink;
        float lit=.027+.437*blink+.043*wind+ray*(.294+.334*blink+.146*wind);
        lit*=dry*(1.+1.42*catches);
        if(loose)lit*=rise*(.14+.68*source.w);
        float thick=drift.y*drift.y;
        gl_PointSize=clamp(size*(.0013+.0033*thick)+coc*.639+.94*ray+.69*catches,1.03,33.);
        point=vec4(ray,thick,(.43+.69*ray)*(.48+.52*thick)*lit/(1.+coc*.197),min(1.,coc*.34));
      }`,
    fragmentShader:`
      varying vec4 point;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float q=dot(uv,uv);
        float disk=1.-smoothstep(.263,.89,q);
        float core=1.-smoothstep(.0,.47,q);
        float a=mix(core+.191*disk,disk*.54+.31*exp(-5.*abs(q-.48)),point.w);
        vec3 c=mix(vec3(.936,.591,.154),vec3(1.69,1.453,.934),point.y);
        c+=vec3(.55,.36,.175)*point.x;
        gl_FragColor=vec4(c,clamp(.56*a*point.z,0.,.47));
        #include <colorspace_fragment>
      }`
  }));
  m.name='Backlit seeds';m.frustumCulled=false;m.renderOrder=27;scene.add(m);
  return (t,dt,wind,height,focus,age,climate)=>{
    u.wash.value=clamp((climate?.rain??0)*2.01+(climate?.wet??0)*.552);
    m.visible=u.wash.value<.999;
    g.setDrawRange(0,age<2.97?quiet+loose:quiet);
    u.t.value=t;u.wind.value=wind;u.advection.value+=dt*(.256+wind*.886);
    u.height.value=height;u.focus.value=focus;
  };
}
export function createWeather(scene,camera){
  const ebbs=pockets(scene,camera);
  const grains=motes(scene,camera);
  function update(t,dt,w,h,f,climate){
    const age=noteGust(camera,t,climate?.gust??0);
    ebbs.update(t,dt,w,climate?.wet??0);grains(t,dt,w,h,f,age,climate);
  }
  return {update,shot:ebbs.shot,rise:ebbs.rise};
}
