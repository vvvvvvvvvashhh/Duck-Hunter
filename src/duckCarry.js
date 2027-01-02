import {upland} from './fieldSlope.js';
import {cinema} from './edition.js';
import * as THREE from 'three';
import { setPlumage } from './duckPlumage.js';

// The drake at rest uses the same contour, keel, head and pigment as the
// flying bird. Primaries slide under each other along the flank when folded.
const {sin,cos,min,max,abs,exp,sqrt}=Math;
const sat=x=>max(0,min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
const bound=(x,r)=>max(-r,min(r,x));
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a)); return t*t*(3-2*t);};

// Along the folded wing: station, leading and trailing heights, half width.
const mantle=[
  [-269,-35,-79,39],[-233,-21,-77,48],[-197,-6,-72,55],[-170,12,-69,65],
  [-142,31,-65,73],[-112,49,-61,80],[-72,63,-55,85],[-30,70,-45,88],
  [8,71,-34,87],[43,65,-26,83],[74,54,-10,73],[96,40,6,60],[110,30,22,44]
];

export function foldedWing(b,random,s,section,QUILL,MANTLE) {
  function surface(x,w,h) {
    const [top,bottom,r]=section(mantle,x);
    const angle=.255+w*1.819;
    // Sweep the bases into the mantle. The roots by the jaws are tucked
    // beneath chest plumage, with only the trailing ends standing proud.
    h-=33*smooth(19,96,x);
    const y=mix(top,bottom,(.968-cos(angle))/1.449);
    const z=r*(.155+.845*sin(angle));
    return [x,y+h*cos(angle),s*(z+h*sin(angle))];
  }
  b.grid(24,11,(t,v)=>{
    const p=surface(mix(-177,78,t),.05+.686*v*(1-.6*smooth(.64,1,t)),1.1);
    p[2]*=.926-.107*smooth(.48,.99,t);
    return [p,MANTLE,[94,78,63],t,v,.91];
  });

  // Each vane lives on an arched surface, parametrised in longitudinal and
  // circumferential directions. Layers are separated at the edges of the webs.
  function blade(x0,w0,x1,w1,half,lift,part,color,curve=0) {
    const dx=x1-x0,dw=(w1-w0)*101,len=Math.hypot(dx,dw);
    const id=random(), long=part<=2, steps=long?12:6;
    const columns=long?8:4;
    const shoulder=smooth(-38,87,x0);
    const tip=part===0?.67+.16*id:part===2?.728+.137*id:.45+.24*id;
    const skew=.098+.217*id;
    const wear=(random()-.5)*(long?7.1:8.4);
    const drift=(random()-.5)*.068;
    const loose=(random()-.4)*(part===0?6.2:part===2?4.6:2.7);
    b.grid(steps,columns,(t,v,i,j)=>{
      const lin=v*2-1, u=long?Math.sign(lin)*abs(lin)**1.4:lin;
      const breadth=half*u*(1-skew*u)*(.28+.72*smooth(0,.36,t))*
        (1-tip*t**(part===0?4.4:5.7));
      const a=t-(part===0 ? .023:.049+.021*id)*(u*u+u*(id-.46)*.39)*t**4;
      const bow=sin(a*Math.PI);
      const x=mix(x0,x1+wear,a)+breadth*dw/len;
      const w=mix(w0,w1+drift,a)-breadth*dx/(len*101)+curve*bow;
      let h=lift*(.46+.56*smooth(0,.42,t))+
        1.34*bow+half*(.056-.068*u*u)+(.112+.061*id)*breadth;
      h+=loose*t**3-(1-smooth(.07,.43,t))*(3.7+4.6*shoulder);
      h-=shoulder*(1-smooth(.361,.846,t))*(5.36+4.77*id);
      h+=(1-smooth(0,.126,abs(u)))*(.46-.37*t);
      if(i && i<steps && (!j || j===columns)) h+=(random()-.5)*.87;
      const p=surface(x,w,h);
      // Preserve the transverse coordinate of the folded speculum so that
      // its light bars line up across neighbouring secondary feathers.
      return [p,QUILL,color,u,t,(.913+.156*id)*(1-.14*u*u),id,part===1?part+.2*w:part];
    });
  }
  for(let k=0;k<10;k++){
    const f=k/9;
    blade(-35-36*f,.31+.21*f,-252+85*f+3.6*sin(2.63*k),.24+.633*f,
      12.7+1.6*f,.96+3.3*f,0,[77,66,59],.04);
  }
  for(let k=0;k<12;k++){
    const f=k/11;
    blade(-69+125*f,.213+.113*f,-174+133*f,.851+.119*sin(f*2.73),
      15.2,5.8,1,[79,69,60],-.016);
  }
  for(let k=0;k<11;k++){
    const f=k/10;
    blade(-38+118*f,.119+.076*f,-136+137*f,.48+.21*f,13.2,
      8.8,3,[117,102,89],-.034);
  }
  for(let j=0;j<2;j++)for(let k=0;k<14;k++){
    const f=k/13;
    blade(-58+151*f,.061+.061*f,-131+176*f+.9*j,.34+.269*f-.16*j+(random()-.5)*.047,
      11.7-j,10.1+j*1.55,4+j,[137+13*j,115+14*j,97+16*j],-.036);
  }
  // Long, pale-edged tertials and narrow black scapular tips.
  for(let k=0;k<6;k++){
    const f=k/5;
    blade(-20+f*29,.046+f*.078,-194+45*f,.121+.324*f,
      9.3,13.6+f,2,[82+f*39,75+f*34,62+f*34],.034);
  }
  // The last rays sweep across the shoulder obliquely. Shorter feather
  // rows and slight gaps let the underlying flank show between their tips.
  for(let k=0;k<9;k++){
    const f=k/8;
    blade(83+14*f,.064+.448*f,-27+56*f+4.6*sin(k*2.19),.242+.427*f,
      10.6,11.8+1.44*random(),4,[106+19*f,87+12*f,72+10*f],.028);
  }
  for(let k=0;k<9;k++){
    const f=k/8;
    blade(99+5*f,.071+.455*f,7+28*f+4.67*cos(k*1.48),.185+.39*f,
      8.1,10.8+random(),5,[108+6*f,83+12*f,69+11*f],.012);
  }
}

export const carriedVertex=`
uniform mat4 bones[8];
uniform vec4 swing;
uniform vec4 fold;
uniform vec2 wingLag;
uniform sampler2D jawImprint;
uniform vec4 socket;
void retrievePose() {
  vec3 p=position*1000.;
  vec3 n=normal;
  float x=p.x, r=abs(x);
  float side=sign(p.z);
  vMM=p;
  smoothDown(p);
  if(info.x>7.5 && info.x<8.5){
    // The relaxed lids sit almost flush with the cheek feathers.
    p.z-=sign(p.z)*(1.37-.52*dot(uv,uv));
    p.y=40.5+(p.y-40.5)*.926;
  }
  vCoord=uv;
  vParams=info;
  vColor=vec4(pigment,info.y);
  vShade=0.;
  vContact=vec2(0.);
  vec3 up=vec3(0.,1.,0.);
  bool wing=info.x>1.5 && info.x<3.5;
  if(wing) {
    up=vec3(.05,.28,side);
    float freedom=smoothstep(57.,234.,-x);
    float exposed=uv.y*uv.y;
    float hang=freedom*(.87+.13*side);
    p.y-=hang*(fold.x+(side<0.?19.:0.));
    p.z+=side*freedom*(7.+fold.y*(.58+.42*side));
    p.y+=exposed*freedom*fold.z*(info.z-.5);
    p.z+=side*(info.z-.5)*.84*exposed;
    p.y-=(1.-smoothstep(-18.,18.,x))*3.;
    // Under its own weight one folded wing opens a little. A rotation
    // about the shoulder preserves primary length and the speculum.
    float hinge=smoothstep(14.,119.,-x);
    float curl=hinge*(wingLag.x*(.69+.31*side)+side*.088*wingLag.y);
    mat2 hingeFrame=mat2(cos(curl),sin(curl),-sin(curl),cos(curl));
    vec2 pivot=vec2(-31.,29.);
    p.xy=pivot+hingeFrame*(p.xy-pivot);
    n.xy=hingeFrame*n.xy;
    up.xy=hingeFrame*up.xy;
    float spread=hinge*(.369*curl+.099*wingLag.y)*side;
    mat2 fan=mat2(cos(spread),-sin(spread),sin(spread),cos(spread));
    p.xz=vec2(-43.,side*77.)+fan*(p.xz-vec2(-43.,side*77.));
    n.xz=fan*n.xz;
  } else if(info.x>4.5 && x< -105.) {
    // Hocks and webs rotate at different rates as the legs trail the rump.
    float toe=smoothstep(166.,213.,-x);
    float ankle=smoothstep(136.,182.,-x);
    float c=toe*(side*.938+fold.w*.44);
    mat2 roll=mat2(cos(c),sin(c),-sin(c),cos(c));
    vec2 sole=vec2(-61.+(side<0.?8.:0.),side*47.);
    p.yz=roll*(p.yz-sole)+sole;
    n.yz=roll*n.yz;
    float a=smoothstep(123.,164.,-x)*(swing.z+.137*side);
    vec2 base=vec2(-134.,-39.);
    mat2 foot=mat2(cos(a),sin(a),-sin(a),cos(a));
    p.xy=foot*(p.xy-base)+base;
    p.x+=side*10.2*toe-4.6*ankle;
    p.y-=ankle*(11.7+5.7*toe+1.6*side);
    n.xy=foot*n.xy;
    float spread=.67+side*.149;
    p.z=side*47.+(p.z-side*47.)*spread;
    float b=(.15+fold.w)*smoothstep(171.,227.,-x);
    mat2 web=mat2(cos(b),sin(b),-sin(b),cos(b));
    p.yz=web*(p.yz-vec2(-80.,side*47.))+vec2(-80.,side*47.);
    n.yz=web*n.yz;
    p.z+=swing.w*smoothstep(145.,225.,-x)+5.7*side*ankle;
    x=p.x;
    r=abs(x);
  } else if(info.x>3.5 && info.x<4.5) {
    float tip=smoothstep(144.,279.,-x);
    p.z*=1.-.32*tip;
    float over=info.w>2.5 ? .43:.81;
    p.y=mix(p.y,-24.+.28*p.y+.297*p.z,tip*over)+tip*swing.y*.69;
  }

  // Compress only the part held by the lips. Normals include the derivative
  // of the changing girth, so the shoulder still catches a continuous light.
  float s=clamp((r-31.)/54.,0.,1.);
  float loose=s*s*(3.-2.*s);
  float nearSide=smoothstep(-4.,78.,p.z);
  float depth=.716+.063*nearSide;
  float thickness=swing.x+.115*nearSide;
  vec3 scale=vec3(.856,mix(thickness,.856,loose),mix(depth,.856,loose));
  n/=scale;
  float slope=s*(1.-s)*6.*sign(x)/54.;
  n.x-=slope*((.856-thickness)*p.y*n.y+(.856-depth)*p.z*n.z)/scale.x;
  if(x>143.) {
    // The throat stretches under the weight of the head, while the crown
    // fluffs out around the nape.
    float throat=smoothstep(144.,171.,x)*(1.-smoothstep(181.,217.,x));
    float skull=smoothstep(191.,233.,x)*(1.-smoothstep(268.,298.,x));
    vec2 shape=vec2(1.)+vec2(.181,.121)*skull-vec2(.156,.147)*throat;
    p.yz=vec2(24.,0.)+(p.yz-vec2(24.,0.))*shape;
    n.yz/=shape;
  }
  p*=scale;
  // There are two pressure points at the upper pads. Fold the feathers
  // under each one and lift a short ridge immediately outside the lip.
  // The far wing and the breast remain free to assume their full girth.
  float pad=(r-32.)*.059, ridge=(r-61.)*.072;
  float load=exp(-pad*pad), fluff=exp(-ridge*ridge);
  float dorsal=smoothstep(3.,28.,p.y);
  float caul=smoothstep(4.,53.,p.z);
  float flesh=load*(1.-.88*caul);
  p.y+=dorsal*(2.17*fluff-4.35*flesh);
  n.x-=sign(x)*dorsal*(.61*pad*flesh-.367*ridge*fluff)*n.y;
  p.y+=smoothstep(18.,48.,-p.y)*(1.-loose)*3.87*(1.-caul);
  p.z+=(1.-loose)*(.94-3.87*caul*dorsal)-1.94*flesh;
  if(x>281.) p.x-=.083*(x-281.);
  // Blend neighbouring joints, preserving the volume of the head and trunk.
  mat4 pose=bones[2];
  if(x< -41.) {
    float a=smoothstep(41.,117.,-x), b=smoothstep(127.,203.,-x);
    pose=b*bones[0]+(a-b)*bones[1]+(1.-a)*bones[2];
  } else if(x>39.) {
    float a=smoothstep(39.,107.,x), b=smoothstep(84.,144.,x);
    float c=smoothstep(126.,184.,x), d=smoothstep(158.,217.,x);
    float e=smoothstep(187.,243.,x);
    pose=(1.-a)*bones[2]+(a-b)*bones[3]+(b-c)*bones[4]+
         (c-d)*bones[5]+(d-e)*bones[6]+e*bones[7];
  }
  p=(pose*vec4(p,1.)).xyz;
  p.x+=18.1*smoothstep(94.,228.,x);
  if(hen) {
    p.x*=.959;
    p.yz*=1.-.053*loose;
  }
  n=mat3(pose)*n;
  up=mat3(pose)*up;
  // Test the raised plumage against the two opposed lip surfaces.
  // The sign converts the mirrored bird into the dog's head space.
  if(r<119.&&abs(socket.w)>.01){
    float unit=abs(socket.w);
    vec3 local=socket.xyz+p*vec3(socket.w,unit,unit);
    vec2 coord=(local.xz+vec2(84.,-58.))/168.;
    vec4 jaws=texture2D(jawImprint,coord);
    float du=-local.y-255.*jaws.r,dl=255.*jaws.g+local.y;
    float margin=1.-smoothstep(69.,83.,abs(local.x));
    float contact=min(du,dl);
    float pressure=(1.-smoothstep(-.5,11.7,contact))*margin;
    float shade=(1.-smoothstep(3.,23.,contact))*margin;
    float upper=jaws.b*clamp(1.57-du,0.,7.9);
    float lower=jaws.a*clamp(1.57-dl,0.,6.1);
    ${cinema?`
    if(pressure>.005&&abs(n.y)>.05){
      // Transform the shading normal by the inverse transpose of the
      // height displacement. Sample the same jaws as the collision solve.
      vec2 ds=vec2(.0095,0.);
      vec4 dx=texture2D(jawImprint,coord+ds)-texture2D(jawImprint,coord-ds);
      vec4 dz=texture2D(jawImprint,coord+ds.yx)-texture2D(jawImprint,coord-ds.yx);
      vec2 slope=.5*255./(168.*ds.x)*vec2(dot(dx.rg,vec2(-upper,-lower)),dot(dz.rg,vec2(-upper,-lower)));
      slope=clamp(slope*.168,vec2(-.81),vec2(.81));
      n.xz-=slope*vec2(sign(socket.w),1.)*n.y*pressure;
      n=normalize(n);
    }`:''}
    p.y+=(lower-upper)*margin/unit;
    vShade=min(1.,.44*shade+.72*pressure+.19*margin*(1.-caul));
    vColor.w*=1.-.423*pressure-.155*shade;
  }
  if(!wing && x<113. && x> -181.) {
    float hem=vMM.y+34.-vMM.x*.17;
    float seam=(1.-smoothstep(4.,24.,abs(hem)))*smoothstep(19.,67.,abs(vMM.z));
    vShade=max(vShade,.64*seam);
  }
  vec4 world=modelMatrix*vec4(p*.001,1.);
  vN=mat3(modelMatrix)*n;
  vDorsal=mat3(modelMatrix)*up;
  vView=cameraPosition-world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`;

function damper(rate,damping) {
  let q=0, v=0;
  return (target,dt,reset)=>{
    if(reset) {q=target; v=0; return q;}
    const steps=max(1,Math.ceil(dt*110)), h=dt/steps;
    for(let k=0;k<steps;k++) {
      v+=h*(rate*rate*(target-q)-2*rate*damping*v);
      q+=v*h;
    }
    return q;
  };
}

export function restFeathers(uniforms,u,flat){
  const {bones,swing,fold,wingLag}=uniforms;
  for(let i=0;i<8;i++){
    const m=bones.value[i].elements;
    const target=flat.makeRotationZ(i>3?-.157:i===0?.112:0);
    if(i>3)target.setPosition(0,16,0);
    else if(!i)target.setPosition(0,17,0);
    for(let j=0;j<16;j++)m[j]+=u*(target.elements[j]-m[j]);
  }
  const s=swing.value;
  s.x+=(.823-s.x)*u;s.y*=1-u;s.z+=(.79-s.z)*u;s.w*=1-u;
  const f=fold.value;f.multiplyScalar(1-u);f.x+=u*6.5;
  wingLag.value.multiplyScalar(1-u);
}

export function carriedDrake(geometry,makeMaterial,partner=false) {
  const group=new THREE.Group(), swing=new THREE.Vector4(), fold=new THREE.Vector4();
  const socket=new THREE.Vector4(0,0,0,0);
  const bones=Array.from({length:8},()=>new THREE.Matrix4());
  const material=makeMaterial({
    bones:{value:bones},swing:{value:swing},fold:{value:fold},wingLag:{value:new THREE.Vector2()},socket:{value:socket},jawImprint:{value:null},
    face:{value:new THREE.Vector4(.788,0,-.114,0)},
    mouth:{value:new THREE.Vector4(1,0,0,0)},wingLift:{value:new THREE.Vector2()}
  },true);
  const mesh=new THREE.Mesh(geometry,material);
  const billTip=group.userData.billTip=new THREE.Vector3();
  group.name='Retrieve';
  mesh.name='Folded drake';
  group.add(mesh);
  const euler=new THREE.Euler(), pivot=new THREE.Vector3(), world=new THREE.Vector3();
  function joint(i,parent,at,y,pitch,yaw,roll) {
    const frame=bones[i];
    pivot.set(at*.856,y*.856,0);
    world.copy(pivot).applyMatrix4(bones[parent]);
    frame.makeRotationFromEuler(euler.set(roll,yaw,pitch,'ZYX'));
    pivot.applyMatrix4(frame);
    frame.setPosition(world.sub(pivot));
  }
  const neck=damper(partner?10.7:13.9,.442), crown=damper(partner?8.53:11.1,.411), sway=damper(partner?7.21:9.63,.521);
  const tail=damper(partner?10.9:15.1,.487), wing=damper(partner?12.1:17.4,.42), ankle=damper(partner?7.6:9.3,.408);
  const clench=damper(28.1,.63);
  // The skin in the bite is locked to the jaw. Mass on either side of
  // that contact resists a change of direction. Tail, primaries and
  // distal neck do not settle on the same beat.
  const barrel=damper(partner?10.61:12.17,.641);
  const primaries=damper(partner?7.62:9.41,.513);
  const skull=damper(partner?5.92:8.73,.546);
  const swingOut=damper(partner?9.77:11.61,.439);
  const wristDrop=damper(partner?7.42:9.87,.351);
  let lastDirection=0;
  const keel=damper(partner?8.96:12.7,.44), hangBack=damper(partner?6.77:9.04,.39);
  const bank=damper(partner?11.8:14.3,.48), droop=damper(partner?7.9:10.7,.426);
  const gravity=new THREE.Vector3(), inverse=new THREE.Quaternion(), stretch=new THREE.Vector3();
  const origin=new THREE.Vector3(), velocity=new THREE.Vector3(), delta=new THREE.Vector3();
  const accel=new THREE.Vector3(), prior=new THREE.Vector3();
  const shade=new THREE.Vector3();
  function contact(volumes,start){
    if(!group.visible||Math.abs(socket.w)<.001){
      volumes[start].w=volumes[start+1].w=0;
      return;
    }
    const size=stretch.y;
    for(let i=0;i<2;i++){
      shade.set(i?-87:34,i?-19:0,0).applyMatrix4(bones[2-i]);
      shade.x*=oldSide;
      shade.applyMatrix4(group.matrixWorld);
      volumes[start+i].set(shade.x,shade.y,shade.z,(i?48:52)*size);
    }
  }
  let last=-1,oldSide=0;
  const restFrame=new THREE.Quaternion(),jawFrame=new THREE.Quaternion();
  const localSite=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const at=new THREE.Vector3(),bendAxis=new THREE.Vector3(),hinge=new THREE.Vector3();
  const turn=new THREE.Quaternion(),recovered=new THREE.Quaternion();
  let heldSide=0;
  // Lift a hanging segment around its anatomical joint if the turf is
  // closer than its free swing. Adjacent joints inherit the new pivot.
  function avoidSoil(i,x,y,r,f,j){
    const bone=bones[i];
    at.set(x,y,0).applyMatrix4(bone);
    world.copy(at);
    world.x*=heldSide;
    world.applyMatrix4(group.matrixWorld);
    const extra=upland(world.x,-world.z)+r-world.y;
    if(extra<=0)return;
    hinge.set(.856*f,.856*j,0);
    pivot.copy(hinge).applyMatrix4(bone);
    at.sub(pivot);
    const k=at.length();
    if(k<.01)return;
    at.multiplyScalar(1/k);
    const rise=-at.dot(gravity);
    const correction=Math.asin(bound(rise+extra/(k*stretch.x),.993))-Math.asin(bound(rise,.993));
    bendAxis.crossVectors(gravity,at).normalize();
    recovered.setFromRotationMatrix(bone);
    turn.setFromAxisAngle(bendAxis,min(1.17,max(0,correction)));
    bone.makeRotationFromQuaternion(turn.multiply(recovered));
    hinge.applyMatrix4(bone);
    bone.setPosition(pivot.sub(hinge));
  }
  function update(t,dt,state={}) {
    const carry=sat(state.carry??1), run=sat(state.run??0), proud=sat(state.proud??0);
    const plan=state.holdPlan;
    const same=!!plan?.parallel,near=partner===!!plan?.secondAhead;
    const side=(plan?.first??(state.side<0?-1:1))*(partner&&!same?-1:1), stride=state.stride??0, vel=bound(state.vel??0,6);
    const pair=state.pair??0;
    const scale=(partner?state.secondSize:state.size)??1;
    const unit=scale*(1-.037*pair);
    const found=partner?state.find2:state.find;
    const amount=partner?pair:carry;
    group.visible=!!found||amount>.001;
    if(!group.visible) {last=-1; return;}
    setPlumage(material.uniforms,state);
    if(partner){
      material.uniforms.breed.value=state.secondKind;
      material.uniforms.hen.value=state.secondKind===1;
    }
    // The two sternums are separated in depth along the muzzle. A
    // parallel pickup sets the outer breast back along the bite so
    // only its neck hangs straight down. Never flip a bird in flight.
    group.scale.setScalar(unit);
    const offset=plan?.offset??0,spread=plan?.spacing||0;
    const together=same?(near?-23-18*spread:63+17*spread):(near?66+offset*.42:42+offset);
    const shift=side*mix(offset*(plan?.style===1||plan?.style===3?-1:1),together,pair);
    group.position.set(shift,(near?-11:10)*pair,(near?55:-46)*pair);
    const jaw=group.parent;
    group.quaternion.identity();
    if(found&&amount<.999&&jaw){
      // Until his bite closes the folded bird rests on the bank. Use
      // the socket only as a coordinate frame, undoing all of its motion.
      const {site}=found;
      localSite.set(site.x,site.y,site.z);
      jaw.worldToLocal(localSite);
      const k=1.-smooth(.001,.974,amount);
      group.position.lerp(localSite,k);
      jaw.getWorldQuaternion(jawFrame).invert();
      restFrame.setFromAxisAngle(up,found.pose??-.38*side);
      group.quaternion.identity().slerp(jawFrame.multiply(restFrame),k);
    }
    if(jaw?.userData.grip&&amount>.529){
      material.uniforms.jawImprint.value=jaw.userData.grip;
      socket.set(jaw.position.x+group.position.x*jaw.scale.x,jaw.position.y+group.position.y*jaw.scale.x,
        jaw.position.z+group.position.z*jaw.scale.x,side*jaw.scale.x*unit);
    }else socket.w=0;
    mesh.scale.set(1000*side,1000,1000);
    group.updateWorldMatrix(true,false);
    group.matrixWorld.decompose(origin,inverse,stretch);
    world.set(0,0,1).applyQuaternion(inverse);
    const direction=Math.atan2(world.x,world.z);
    inverse.invert();
    const reset=last<0 || last>t || t-last>.19 || side!==oldSide || origin.distanceToSquared(prior)>.17;
    const h=min(.07,max(0,dt||0));
    const spin=reset||h<.0001?0:bound(Math.atan2(Math.sin(direction-lastDirection),Math.cos(direction-lastDirection))/h,7.36);
    lastDirection=direction;
    gravity.set(0,-1,0).applyQuaternion(inverse);
    if(reset) {
      velocity.setScalar(0); accel.setScalar(0);
    } else if(h>.00025) {
      delta.subVectors(origin,prior).multiplyScalar(1/h);
      const k=1-exp(-22*h);
      delta.sub(velocity);
      velocity.addScaledVector(delta,k);
      delta.multiplyScalar(k/h).applyQuaternion(inverse).clampLength(0,21);
      accel.lerp(delta,1-exp(-13*h));
    }
    last=t; oldSide=side; prior.copy(origin);
    const clearance=origin.y-upland(origin.x,-origin.z);
    const room=smooth(.123,.371,clearance)*smooth(.03,.79,amount);
    const torque=-side*spin*(.151+.034*unit);
    // Only the leading bird is pressed against the cheek. The outer
    // neck follows a wider arc and absorbs the turn much later.
    const outer=pair*smooth(-1.9,1.9,side*spin);
    const stretchYaw=(1.-.347*pair+.429*outer)*room;
    const inertia=barrel(torque,h,reset);
    const core=.524*Math.tanh(inertia/.524)*stretchYaw;
    const quill=.741*Math.tanh(primaries(torque+.39*inertia,h,reset)/.741)*stretchYaw;
    const trail=.682*Math.tanh(skull(torque+.218*inertia,h,reset)/.682)*stretchYaw;
    const throwOut=room*.61*Math.tanh(swingOut(-.111*accel.z-.49*gravity.z,h,reset));
    const lateral=bound(side*(gravity.x-.078*accel.x),.95);
    const forward=bound(gravity.z-.071*accel.z,.917);
    const jolt=bound(.067*accel.y+.092*vel+run*.36*cos(stride-.6),.93);
    // A gentle head toss excites the hanging mass of the neck first. The
    // longer pendulum of the bill settles after the folded feathers.
    const toss=side*bound(state.shake??0,1);
    const bend=.58*Math.tanh(neck(.47*lateral-.21*jolt-.16*run*sin(stride)+.09*toss,h,reset)/.58);
    const drag=.73*Math.tanh(sway(-.85*forward+.18*run*cos(stride+.42)+.147*toss,h,reset)/.73);
    const tip=.66*Math.tanh(crown(.52*lateral+.58*bend-.24*jolt+.14*run*sin(stride-1.4),h,reset)/.66);
    const rudder=tail(.28*lateral+.25*jolt+.072*run*cos(stride-.2)-.115*toss,h,reset);
    const hang=wing(jolt+.36*run*sin(stride+.8)-.31*toss,h,reset);
    const leg=ankle(.68*lateral+.48*jolt+.36*run*sin(stride-1.2)-.19*toss,h,reset);
    const wet=state.weather?.wet??0;
    const grip=bound(clench(jolt*.39+.367*toss,h,reset),.47);
    swing.set(.655-.08*carry-.049*grip-.049*pair,hang*15,.914+.62*leg,28*drag+19*throwOut);
    fold.set(29+18*hang+4.7*wet+17*throwOut,16*drag+22*quill,8*hang,.31*leg);
    const hangFree=smooth(.248,.382,clearance)*room;
    const weight=wristDrop((.239+.029*wet+.071*unit+.179*drag+.153*hang-.096*spin*side)*hangFree,h,reset);
    material.uniforms.wingLag.value.set(bound(weight,.56)*hangFree*(1.-.459*pair),hangFree*quill);
    // Tails separate below the grip. The nearer bird hangs more steeply,
    // leaving both saddles and the tips of both wings visible.
    const slip=keel(.236*lateral-.19*jolt-.093*forward,h,reset);
    const lag=hangBack(.395*lateral-.242*jolt+.183*forward,h,reset);
    // A turn shortens the arc on the inside of the grip. The nearer
    // neck drops while the far neck fans out. Let the bill catch up
    // after the breast, including through the braking phase.
    const turn=bank(pair*room*Math.tanh(side*spin*.329),h,reset);
    const load=hangFree*pair;
    const lean=load*bound(turn,.93);
    const follow=load*bound(droop(turn,h,reset),1.08);
    const accent=plan?.swivel||0;
    const heft=near?(same?.601:.463):(same?.025:.106);
    const heavy=pair*(heft+.054*spread)-.234*lean+hangFree*(1-pair)*accent;
    const drop=pair*(near?.493:.158)+.069*scale;
    const fan=hangFree*mix(accent,near?-.439-.089*spread:.069+.099*spread,pair);
    heldSide=side;
    const nearFloor=clearance<.412;
    const exposed=smooth(.066,.244,clearance);
    const rollLimit=bound(-Math.atan2(-gravity.x*side,-gravity.y),.72);
    bones[2].makeRotationFromEuler(euler.set(.62*throwOut,.51*core+.37*fan,mix(rollLimit,-heavy+slip,exposed),'ZYX'));
    gravity.x*=side;
    joint(1,2,-79,-4,.312+.39*rudder+drop,-drag*.22+.056+drop*.36+.771*core+.134*quill,.091+drop*.37+.547*throwOut);
    if(nearFloor)avoidSoil(1,-140,-18,.062,-79,-4);
    joint(0,1,-164,-12,.672+.78*rudder+drop,-drag*.64+.109+drop*.44+.643*quill+.319*core,.07+.22*drag+drop*.53+.71*throwOut);
    if(nearFloor)avoidSoil(0,-217,-28,.051,-164,-12);
    // An outside grip moves the neck base clear of the brisket. Keep
    // the distal neck and bill free to drop around the loaded shoulder.
    const lift=.55+.22*proud-.13*run-.042*wet+pair*(near?.01:.238);
    const sag=.071+.062*scale-.323*bound(side*gravity.x,.38)+pair*(near?.178:-.043);
    joint(3,2,70,3,-.356+.12*lift+.31*bend-heavy+.62*slip,.39*drag-.119+.756*core+.62*fan,-.12+.45*throwOut);
    if(nearFloor)avoidSoil(3,99,0,.069,70,3);
    joint(4,3,115,9,-.87+.215*pair+.345*lift+.63*bend-.38*sag-.56*heavy+lag+.139*lean,.71*drag-.181+.742*core+.92*fan+.174*trail,-.099+.76*throwOut);
    if(nearFloor)avoidSoil(4,133,0,.058,115,9);
    joint(5,4,155,16,-1.249+.109*pair+.348*lift+.86*bend-.47*sag+.79*lag+.199*follow,.97*drag-.279+.423*core+fan+.581*trail,.08+.98*throwOut);
    if(nearFloor)avoidSoil(5,169,6,.053,155,16);
    joint(6,5,195,24,-1.42+.518*lift+.418*bend+.55*tip-.61*sag+.68*lag+.234*follow,1.06*drag-.297+.232*core+fan+.79*trail,.186+.24*drag+1.09*throwOut);
    if(nearFloor)avoidSoil(6,206,16,.045,195,24);
    joint(7,6,233,27,-1.393+.413*lift+.958*tip-.986*sag+.84*lag+.197*follow,1.21*drag-.382+.886*trail+.91*fan,.258+.29*drag+1.23*throwOut);
    if(nearFloor)avoidSoil(7,256,11,.045,233,27);
    // The last bill station is rigidly attached to the skull. Share its
    // world position with the reeds, using the same units and handedness
    // as retrievePose and the mesh's millimetre scale.
    const breed=material.uniforms.breed.value;
    const snout=breed===3?20:breed===4?-38:breed===5?-26:breed===2?-14:0;
    if(nearFloor)avoidSoil(7,(361.5+snout)*.856-.083*(361.5-281),-21.3*.856,.024,233,27);
    billTip.set((361.5+snout)*.856-.083*(361.5-281),-21.3*.856,0).applyMatrix4(bones[7]);
    billTip.x+=18.1;
    if(material.uniforms.hen.value){billTip.x*=.959;billTip.y*=.947;billTip.z*=.947}
    billTip.x*=side;
    billTip.applyMatrix4(group.matrixWorld);
  }
  update(0,0,{carry:1}); last=-1;
  return {group,update,contact};
}
