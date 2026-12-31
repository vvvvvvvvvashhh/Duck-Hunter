import * as T from 'three';
import {shell} from './wildlifeMesh.js';
import {clamp,damp,fovSpan,mix,ramp,random,TAU} from './math.js';

const {sin,cos,atan2,hypot}=Math;
const count=58,near=10;
const V=()=>new T.Vector3();

// The closest lampyrids are complete beetles, dimensions in millimetres.
// Tags distinguish the lantern, the thin hindwings, and the hard covers.
function beetles(keyDirection){
  const m=shell(),black=0x1c1715,brown=0x493328,red=0xb85520;
  m.body([
    [-7.8,-.22,.16,.23,brown],[-6.1,-.03,.94,1.32,brown],
    [-3.87,.05,1.14,1.69,black],[-1.25,.07,1.23,1.78,brown],
    [1.31,.13,1.42,1.92,black],[2.28,.26,1.47,1.89,red],
    [3.31,.41,1.26,1.66,0xeb842d],[4.17,.48,.87,1.26,black],
    [5.06,.56,.63,.98,black],[5.47,.54,.08,.21,brown]
  ],0,7);
  m.body([
    [-7.84,-.47,.11,.37,0x84632d],[-7.04,-.62,.64,1.19,0xe8ce66],
    [-5.66,-.71,.74,1.43,0xe8d278],[-4.23,-.57,.66,1.52,0xc0af60],
    [-3.89,-.31,.24,.94,0x866835]
  ],0,8,1);
  for(const side of [-1,1]){
    m.body([
      [3.88,.48,.21,.09,black],[4.39,.57,.68,.48,0x281c16],
      [4.91,.62,.51,.39,0x191719],[5.21,.51,.07,.11,black]
    ],side*.96,6,4);
    m.body([
      [-7.12,1.06,.06,.11,brown],[-6.06,1.18,.34,.78,0x554332],
      [-2.32,1.21,.51,1.04,black],[.76,1.28,.46,.91,brown],
      [1.96,1.11,.21,.67,0x803e20]
    ],side*.99,5,3);
    let prev;
    for(const [z,front,rear,y] of [
      [.95,1.01,.06,.48],[3.81,1.79,-1.94,.93],[7.21,2.24,-3.66,1.23],
      [10.28,1.97,-3.34,1.16],[12.26,1.06,-2.31,1.17],[13.31,.14,-.25,1.27]
    ]){
      const u=z/13.31;
      const first=m.dot(front,y,side*z,0xe4d6bd,1,2,u,0);
      m.dot(mix(front,rear,.41),y+.41,side*z,0xb5ac95,1,2,u,.41);
      m.dot(rear,y-.41,side*z,0x8e826e,1,2,u,1);
      if(prev!==undefined){
        m.quad(prev,prev+1,first+1,first);
        m.quad(prev+1,prev+2,first+2,first+1);
      }
      prev=first;
    }
    m.stalk([[4.27,.85,side*.58,.11],[6.48,1.59,side*1.27,.098],
      [8.89,2.02,side*2.36,.074],[9.68,1.91,side*2.84,.046]],black,3,5);
    for(let j=0;j<3;j++){
      const x=1.63-1.22*j;
      m.stalk([[x,-.63,side*.91,.17],[x+.761-j*1.24,-1.48,side*2.27,.128],
        [x+1.02-j*1.67,-2.86,side*2.57,.081],[x+1.59-j*2.15,-2.93,side*2.83,.049]],brown,3,6);
    }
  }
  const g=m.geometry();
  const signal=new T.InstancedBufferAttribute(new Float32Array(near*4),4).setUsage(T.DynamicDrawUsage);
  g.setAttribute('signal',signal);
  const mat=new T.ShaderMaterial({
    uniforms:{keyDirection},transparent:true,side:T.DoubleSide,vertexColors:true,forceSinglePass:true,
    vertexShader:/* glsl */`
      attribute vec3 part;
      attribute vec4 signal;
      varying vec4 skin;
      varying vec3 viewPos,body;
      varying float kind;
      void main(){
        vec3 p=position;
        float phase=signal.x,lit=signal.y,flying=signal.z;
        float side=sign(p.z);
        skin=vec4(color,1.);
        kind=part.x;
        body=p;
        if(part.x==1.){
          skin.rgb=color*.18+vec3(1.74,1.96,.49)*lit;
        }else if(part.x==2.){
          float span=abs(p.z)-.95;
          float a=.21+1.067*sin(phase-.036*span-.17*part.z);
          p.x-=.561*span*(1.-flying);
          span*=.097+.903*flying;
          p.zy=vec2(side*(.95+cos(a)*span),p.y+sin(a)*span);
          p.x-=.16*span*cos(phase-.23*part.z);
          body=part;
          skin.a=flying*(.19+.38*pow(max(0.,cos(a-.56)),6.));
        }else if(part.x==3.){
          float u=max(0.,1.96-p.x)*flying;
          p+=vec3(.28*u,.43*u,side*.47*u);
        }else if(part.x==5.){
          p.y+=max(0.,p.x-4.3)*.059*sin(.136*phase+side);
        }else if(part.x==6.){
          p.x+=min(0.,p.y+.63)*flying*.45;
        }
        skin.a*=signal.w;
        viewPos=(modelViewMatrix*instanceMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*vec4(viewPos,1.);
      }`,
    fragmentShader:/* glsl */`
      varying vec4 skin;
      varying vec3 viewPos,body;
      varying float kind;
      uniform vec3 keyDirection;
      void main(){
        vec3 n=normalize(cross(dFdx(viewPos),dFdy(viewPos)));
        vec3 sun=mat3(viewMatrix)*keyDirection;
        float h=max(0.,dot(n,normalize(sun+vec3(0.,0.,1.))));
        vec4 c=skin;
        if(c.a<.007)discard;
        if(kind==1.){
          c.rgb*=.94+.06*cos(5.1*body.x);
        }else if(kind==2.){
          float vein=abs(fract(3.1*body.z-.23*body.y)-.5);
          c.rgb*=.83+.34*h;
          c.rgb*=.68+.32*smoothstep(0.,.077,vein);
        }else{
          c.rgb*=.53+.81*max(0.,dot(n,sun));
          if(kind==0.){
            vec2 spot=(body.xz-vec2(2.77,0.))*vec2(1.23,1.37);
            c.rgb*=.13+.87*smoothstep(.69,1.13,length(spot));
          }
          c.rgb+=vec3(.48,.29,.155)*pow(h,kind==4.?11.:27.);
        }
        gl_FragColor=c;
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(g,mat,near);
  mesh.name='Fireflies • wing cases and lanterns';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;mesh.renderOrder=13;mesh.count=0;
  return {mesh,signal};
}

// A small optical glow anchored at each abdomen, depth tested against the
// real leaves. The soft aperture keeps a distant flash from aliasing away.
function firelight(){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const lamp=new T.InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(T.DynamicDrawUsage);
  const color=new T.InstancedBufferAttribute(new Float32Array(2*count),2).setUsage(T.DynamicDrawUsage);
  g.setAttribute('lamp',lamp);g.setAttribute('spark',color);g.instanceCount=0;
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:/* glsl */`
      attribute vec4 lamp;
      attribute vec2 spark;
      varying vec2 uvGlow;
      varying vec3 flash;
      void main(){
        vec4 eye=modelViewMatrix*vec4(lamp.xyz,1.);
        float radius=min(lamp.w,.014-.119*eye.z/projectionMatrix[1][1]);
        eye.xy+=position.xy*radius;
        uvGlow=position.xy;
        flash=vec3(spark,radius/lamp.w);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:/* glsl */`
      varying vec2 uvGlow;
      varying vec3 flash;
      void main(){
        float q=dot(uvGlow,uvGlow);
        float aa=.72*fwidth(uvGlow.x);
        float core=1.-smoothstep(.057-aa,.101+aa,sqrt(q));
        float glow=.94*core+.61*exp(-129.*q)+.267*exp(-29.*q)+.104*exp(-9.*q)+.017*exp(-4.*q);
        vec3 hue=mix(vec3(.426,1.,.093),vec3(.897,.976,.148),flash.y);
        vec3 c=mix(hue,vec3(.96,1.,.571),.53*core);
        gl_FragColor=vec4(c,flash.x*glow*(.21+.79*flash.z)*(1.-smoothstep(.7,1.,q)));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  mesh.name='Firefly courtship • paired flashes';
  mesh.frustumCulled=false;mesh.renderOrder=12;
  return {mesh,lamp,color};
}

function colony(){
  const r=random(360731),bugs=[];
  for(let pair=0;pair<count/2;pair++){
    const lane=(pair%2?1:-1)*(.079+.351*r()),depth=3.69+2.68*r();
    const gap=pair?.69+.57*r():1.113;
    const period=pair?2.07+1.21*r():2.68,offset=pair?r()*period:0;
    for(let k=0;k<2;k++){
      const i=2*pair+k;
      bugs.push({
        x:lane+.091*(r()-.5),y:i<near?.763+.189*r():.697+.392*r(),
        d:i<near?1.98+1.17*r():depth+.59*(r()-.5),
        radius:.103+.191*r(),height:.061+.139*r(),speed:.715+.96*r(),seed:r()*TAU,
        size:i===0?1.28:.867+.353*r(),tone:.09+.788*r(),
        period,offset:offset-(k?gap:0),echo:k?.13+.19*r():.53+.381*r(),
        lift:0,yaw:0,old:V(),previous:-1
      });
    }
  }
  return bugs;
}

export function createFireflies(scene,flower,keyDirection){
  const bodies=beetles(keyDirection),glow=firelight(),bugs=colony();
  scene.add(bodies.mesh,glow.mesh);
  const pose=new T.Object3D(),p=pose.position,tail=V();
  let shotAt=-100,alarm=0,landing=0;
  function shot(t){shotAt=t}
  function update(t,dt,wind,aspect,dogX,dogZ,rise,run,gold,rain){
    const dusk=ramp(.314,.857,gold)*ramp(.326,.024,rain);
    bodies.mesh.visible=glow.mesh.visible=dusk>.001;
    flower.reply.value=flower.visitor.value=0;
    if(dusk<=.001){alarm=landing=0;return}
    alarm=damp(alarm,t-shotAt<.321?1:0,t-shotAt<.321?18:2.84,dt);
    // After a second reply the nearest male folds his wings and alights
    // on the neighbouring disc for one call, unless it is already taken.
    const visit=t%(3*bugs[0].period);
    const stop=ramp(3.19,4.673,visit)*ramp(7.28,6.053,visit);
    const free=flower.available*(1-alarm)*(1-run)*ramp(.395,.867,dusk);
    landing=damp(landing,stop*free,free<.75?2.943:13,dt);
    const density=29+29*ramp(.48,1.98,aspect);
    const scale=clamp(aspect/.75,.6,1.31);
    const headY=.677-.57*(1-rise);
    let drawn=0,lit=0;
    for(let i=0;i<density;i++){
      const a=bugs[i],phase=a.speed*t+a.seed;
      const perched=i===1;
      const drift=sin(phase)+.37*cos(.719*phase+2.1*a.seed)+.16*sin(3.19*phase);
      const emerge=ramp(.029+.214*a.tone,.739+.226*a.tone,dusk);
      if(perched){
        // The answering beetle sits on the same unopened bud throughout
        // its stalk's sway, even when the dog brushes the stem aside.
        p.copy(flower.budTip);p.y+=.00261*a.size;
      }else{
        let d=a.d+.279*cos(.92*phase)+.124*sin(1.7*phase);
        let x=a.x*d*aspect*fovSpan+a.radius*scale*drift;
        let y=a.y+a.height*(.71*sin(1.41*phase+a.seed)+.436*cos(.63*phase));
        if(i===0||i===2){
          // These two patrol the near bank. One occasionally turns
          // back towards the flower that answered its last signal.
          const side=i===0?1:-1;
          d=2.52+.783*cos(.91*t+2.3*i)+.153*sin(.63*phase);
          x=side*(.113+.109*cos(.646*t+i)+.11*scale*d)+.107*scale*drift;
          y=.852+.091*sin(1.31*t+i)+.076*cos(phase);
          if(!i){
            const visit=.85*ramp(.21,.981,sin(.913*t+1.71));
            x=mix(x,flower.budTip.x-.095,visit);
            y=mix(y,flower.budTip.y+.166+.059*sin(2.36*t),visit);
            d=mix(d,-flower.budTip.z-.271,visit);
          }
        }
        x+=(wind-.412)*(.031+.036*a.tone)+.194*alarm*cos(a.seed);
        y+=.021*sin(3.29*phase)-alarm*(.137+.115*a.tone);
        y=Math.max(y,1.12-.182*d);
        // They climb around the moving muzzle and dive on a gunshot.
        const dx=x*dogZ/(-d)-dogX,dy=1.12+(y-1.12)*(-dogZ/d)-headY;
        const guard=ramp(.31,.113,hypot(dx,dy))*ramp(.29,.78,rise);
        a.lift=damp(a.lift,guard,guard>a.lift?14:3.7,dt);
        y+=.078*d*a.lift;
        x+=.072*run*sin(a.seed);
        p.set(x,y-.219*(1-emerge),-d-.67*(1-emerge));
        if(i===0){
          p.x=mix(p.x,flower.tip.x+.0061,landing);
          p.y=mix(p.y,flower.tip.y+.0036,landing);
          p.z=mix(p.z,flower.tip.z+.006,landing);
        }
      }
      // Each male has his own cadence and a second, weaker flash.
      // Its partner answers after a short, consistent delay.
      const q=(t+2*a.period+a.offset+.076*sin(.564*t+a.period))%a.period;
      const signal=ramp(.013,.107,q)*ramp(.614,.256,q)+a.echo*ramp(.535,.623,q)*ramp(.975,.693,q);
      const line=dogZ/p.z;
      const gap=hypot(p.x*line-dogX,1.12+(p.y-1.12)*line-headY);
      const visible=emerge*clamp(density-i)*(1-ramp(.21,.086,gap)*ramp(.29,.73,rise));
      const power=visible*signal*(1-.79*alarm)*(.991+.224*cos(phase*.584));
      const body=i<near;
      if(body){
        const elapsed=t-a.previous;
        const reset=elapsed>.136||elapsed<0;
        const vx=p.x-a.old.x,vz=p.z-a.old.z;
        const flying=perched?0:i===0?1-ramp(.964,.999,landing):1;
        let facing=perched?-2.297:atan2(-vz,vx);
        if(i===0)facing+=atan2(sin(.889-facing),cos(.889-facing))*ramp(.73,.991,landing);
        if(reset)a.yaw=perched?-2.297:-.347;
        else if(flying<.99||vx*vx+vz*vz>1e-9)
          a.yaw+=atan2(sin(facing-a.yaw),cos(facing-a.yaw))*(1-Math.exp(-dt*11.8));
        const lift=mix(.026,.297+.187*sin(phase+1.31),flying);
        pose.rotation.set(.291*sin(phase)*flying,a.yaw,lift,'YZX');
        pose.scale.setScalar(.001*a.size);
        pose.updateMatrix();
        bodies.mesh.setMatrixAt(drawn,pose.matrix);
        bodies.signal.setXYZW(drawn++,t*(91.2+24.9*a.tone)+a.seed,power,flying,visible);
        tail.set(-5.93,-.747,0).applyMatrix4(pose.matrix);
        a.old.copy(p);a.previous=t;
        if(perched)flower.reply.value=power;
        if(i===0)flower.visitor.value=power*(1-flying);
      }else tail.copy(p);
      if(power<.002)continue;
      const radius=(.0498+.0054*(-tail.z))*a.size;
      glow.lamp.setXYZW(lit,tail.x,tail.y,tail.z,radius);
      glow.color.setXY(lit++,power,a.tone);
    }
    bodies.mesh.count=drawn;
    glow.mesh.geometry.instanceCount=lit;
    bodies.mesh.instanceMatrix.needsUpdate=bodies.signal.needsUpdate=true;
    if(lit)glow.lamp.needsUpdate=glow.color.needsUpdate=true;
  }
  return {shot,update};
}
