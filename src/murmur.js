import * as T from 'three';
import {clamp,random,ramp,TAU} from './math.js';

// Metres, in the same space as the hedgerow. The fourth coordinate is
// roll of the flock's cross-section. The low pass goes behind the far oaks.
const route=[
  [  5,19,-153, .54],[-16,14,-169,-.11],[-17, 8,-198,-.86],
  [  3, 6,-210,-.12],[ 22,14,-196, .19],[ 29,26,-175,1.19],
  [ 16,34,-155, .30],[ -6,29,-149,-.77],[-13,16,-165, .14],
  [  1,16,-188, .87],[ 24,23,-192, .32],[ 41,31,-177,-.27],
  [ 35,29,-150,-1.4],[ 14,19,-140,-.45],[ -9,17,-151, .11],
  [-26,23,-172, .97],[-14,34,-187, .26],[  8,39,-182,-.26],
  [ 24,30,-163,-1.1]
];
const dayCount=158,duskCount=1017;
const course=[route.at(-1),...route,route[0],route[1]];

// Estimate the centre of the projected mass without reading the GPU or
// steering the camera after individual wingbeats. Five weighted slices of
// the initial ball account for the long tail when the leading edge turns.
const slices=[-.8302,-.4688,0,.4688,.8302];
const weights=[.0645,.2526,.3658,.2526,.0645];
function trackRoost(out,t,light,air,alarm){
  const clock=.576*t+.137*Math.sin(.248*t);
  const span=1.26+.26*Math.sin(.728*t);
  let x=0,y=0,z=0;
  for(let j=0;j<slices.length;j++){
    const s=slices[j],k=clock+span*s+.102*Math.sin(4.6*s-.96*t);
    const step=Math.floor(k),i=(step%route.length+route.length)%route.length;
    const q=k-step,r=1-q,w=weights[j]/6;
    const a=w*r*r*r,b=w*(4+q*q*(3*q-6)),c=w*(4+r*r*(3*r-6)),d=w*q*q*q;
    const A=course[i],B=course[i+1],C=course[i+2],D=course[i+3];
    x+=a*A[0]+b*B[0]+c*C[0]+d*D[0];
    y+=a*A[1]+b*B[1]+c*C[1]+d*D[1];
    z+=a*A[2]+b*B[2]+c*C[2]+d*D[2];
  }
  const retreat=1-ramp(.12,.95,light.x);
  z-=54*retreat;
  const age=alarm.x+.00291*z-.267;
  const scare=ramp(0,1/.793,age)-ramp(1.27,1.27+1/.43,age);
  const pass=(t+49)%114;
  const west=ramp(0,17.5,pass)-ramp(23,43,pass);
  x-=239*west;
  z+=28*west;
  x=x*light.w+3.6*Math.sin(.304*t)+6*Math.max(0,1-light.w)+1.34*air.x;
  y-=retreat*(.63*y+4.9)+14.1*light.y;
  out.set(x-7.86*alarm.y*scare,y+7.3*scare,z-7.81*scare);
}

// Each starling carries its place in a moving volume. Project the actual
// wings, wrist and tail from 3D, then integrate their thin silhouettes in
// the fragment shader. No sprite sheet or per-bird CPU work.
const vertex=/* glsl */`
  uniform vec4 course[${route.length+3}];
  uniform vec4 light,air;
  uniform vec2 alarm;
  uniform float time,height;
  attribute vec4 seed;
  varying vec4 leftWing,rightWing,plume,shape;
  varying vec3 axis;

  vec2 project(vec3 offset,vec2 slope){
    vec3 v=mat3(viewMatrix)*offset;
    return (v.xy+slope*v.z)*shape.y;
  }
  vec4 wing(vec3 side,vec3 up,vec3 f,vec2 slope,vec2 arm,vec2 tip){
    vec3 wrist=.51*(arm.x*side+arm.y*up)+.066*f;
    vec3 end=wrist+.47*(tip.x*side+tip.y*up)-.339*f;
    return vec4(project(wrist,slope),project(end,slope));
  }
  vec3 samplePath(float offset,out vec3 attitude){
    float t=time+offset,s=position.x,u=position.y,v=position.z;
    float gold=light.x,rain=light.y,wind=air.x,bank,visibility;
    vec3 p;
    float wave=.79*t+3.65*s+.96*v;
    if(seed.w<0.){
      // A passing party much farther away, well below the swallows.
      float age=air.y+offset+1.1*s;
      float az=.67*age+1.08*u+.57*v+air.z;
      p=vec3(air.w*(age-7.9)*16.2+3.3*v,
        15.1+3.74*sin(az)+2.42*u+.86*sin(wave),
        -177.+8.7*v+11.3*cos(.32*age));
      visibility=light.z*smoothstep(1.,3.4,age)*(1.-smoothstep(12.5,15.,age));
      bank=.62*cos(az)+.18*sin(wave);
    }else{
      // Sample the same turn at different ages. Compression on the inside
      // of a bend and the long fan on the outside are geometric.
      float clock=.576*t+.137*sin(.248*t);
      float lag=s*(1.26+.26*sin(.728*t))+.102*sin(4.6*s-.96*t)+.183*u;
      // Separate packets retain their neighbours through a turn.
      float knot=seed.y<.29?-1.:(seed.y>.761?1.:0.);
      lag=.68*lag+knot*(1.14+.227*sin(.54*t+.74*knot));
      float k=clock+lag;
      int i=int(mod(floor(k),${route.length}.));
      float q=fract(k);
      vec4 a=course[i],b=course[i+1],c=course[i+2],d=course[i+3];
      // Periodic cubic B-spline. Its tangent orients the section, so
      // continuous curvature also keeps outer birds from jolting at knots.
      vec4 l=.5*(c-a),m=.5*(a+c)-b,n=(d-a+3.*(b-c))/6.;
      vec4 path=b+m/3.+q*(l+q*(m+q*n));
      vec3 tangent=l.xyz+q*(2.*m.xyz+3.*q*n.xyz);
      // Send the whole flock over the ridge. The crest leads by a
      // couple of seconds and the direction of flight rotates with it.
      float pass=mod(t+49.+lag*1.57,114.);
      float u0=clamp(pass/17.5,0.,1.);
      float u1=clamp((pass-23.)/20.,0.,1.);
      float west=smoothstep(0.,1.,u0)-smoothstep(0.,1.,u1);
      float turn=9.42*(u0*(1.-u0)/17.5-u1*(1.-u1)/20.);
      vec3 crossing=vec3(-239.,0.,28.);
      p=path.xyz+west*crossing;
      tangent+=turn*crossing;

      // A rotating, flattened section with a shallow camber. Rolling a
      // bank edge-on makes a dark seam which travels through the flock.
      vec3 f=normalize(tangent),side=normalize(vec3(-f.z,0.,f.x));
      vec3 up=cross(side,f);
      float twist=.48*sin(.59*t+1.53*s)+.26*cos(3.07*s-.51*t);
      vec2 discs=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*vec2(u,v);
      float roll=path.w+.42*sin(wave)+.22*sin(2.08*s-.86*t);
      vec3 rim=side*cos(roll)+up*sin(roll);
      vec3 normal=up*cos(roll)-side*sin(roll);
      float broad=10.8+3.7*sin(.56*t-3.14*s)+2.14*cos(wave+.85);
      float thin=3.25+1.57*cos(.92*t+2.11*s)+.84*cos(wave);
      p+=rim*discs.x*broad+normal*(discs.y*thin+3.34*(discs.x*discs.x-.23));
      p.y+=1.13*sin(4.23*s+.84*t+1.35*u)+knot*(3.41+2.73*sin(.434*t+.53*knot));

      // A smaller lobe sometimes peels off at a different depth. Its
      // own phase and bank carry it back through the other birds.
      float at=mod(clock+.54*s,${route.length}.);
      float fork=smoothstep(4.21,5.86,at)*(1.-smoothstep(6.15,7.8,at));
      float dive=smoothstep(12.1,13.65,at)*(1.-smoothstep(14.2,16.31,at));
      float flank=smoothstep(.13,.36,u-.19*s+.27*v)-.316;
      p+=flank*(fork*vec3(-14.,15.6,-13.)+dive*vec3(9.,-14.7,12.));
      bank=.77*roll+.27*cos(wave)+flank*(fork-dive);
      p.x=p.x*light.w+3.6*sin(.304*t)+6.*max(0.,1.-light.w);

      float retreat=1.-smoothstep(.12,.95,gold);
      p.z-=54.*retreat;
      p.y-=retreat*(.63*p.y+4.9);
      visibility=smoothstep(.085,.62,gold);
    }

    // Sound travels out to the flock first. Near neighbours wheel first,
    // then the turn propagates across the bank in just under a second.
    float age=alarm.x+offset+.00291*p.z-.24-.28*s*alarm.y-.152*u-.054*seed.y;
    float rise=clamp(age*.793,0.,1.),fall=clamp((age-1.27)*.43,0.,1.);
    float scare=rise*rise*(3.-2.*rise)-fall*fall*(3.-2.*fall);
    float force=4.76*rise*(1.-rise)-2.58*fall*(1.-fall);
    vec3 avoid=vec3(-alarm.y*7.86+3.1*s,7.3+3.11*u,-7.81+3.26*v);
    p+=scare*avoid;
    bank+=alarm.y*force*.86;
    p.y-=rain*(14.1+3.17*s);
    p.x+=wind*(1.34+.81*u);
    p+=vec3(.57*sin(seed.x+1.116*t),.49*cos(seed.x+1.41*t),.56*sin(seed.z+1.67*t));
    attitude=vec3(bank,scare,visibility);
    return p;
  }

  void main(){
    float t=time,gold=light.x,rain=light.y;
    float wave=.79*t+3.65*position.x+.96*position.z;
    // Include the motion across the bank in each bird's heading. The
    // short chord also smooths the tightest collective manoeuvres.
    vec3 start,end;
    vec3 prior=samplePath(-.066,start);
    vec3 next=samplePath(.066,end);
    vec3 p=.5*(prior+next);
    vec3 motion=.5*(start+end);
    float bank=motion.x,scare=motion.y,visibility=motion.z;
    vec4 view=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*view;
    vec2 slope=view.xy/-view.z;
    float radius=abs(seed.w)*height*.5*projectionMatrix[1][1]/gl_Position.w;
    gl_PointSize=clamp(2.32*radius+1.72,2.35,48.);
    shape.xy=vec2(gl_PointSize,radius);

    vec3 f=normalize(next-prior);
    vec3 side=normalize(vec3(-f.z,0.,f.x)),up=cross(side,f);
    bank+=.22*sin(seed.x+1.83*t);
    vec3 across=side*cos(bank)+up*sin(bank);
    vec3 lift=up*cos(bank)-side*sin(bank);
    float glide=smoothstep(.74,.97,sin(seed.x+2.48*t))*(1.-scare);
    float phase=seed.x+t*seed.z+.47*sin(wave)+1.7*scare;
    // Mean angle during a 1/60 s exposure, using the first two terms
    // of sinc. Only the moving feathers get the wider pixel footprint.
    float shutter=1.-seed.z*seed.z/86400.;
    float bend=.12+shutter*(.91-.83*glide)*sin(phase);
    float tips=bend-.24+shutter*(.58-.52*glide)*sin(phase-1.42);
    vec2 arm=vec2(cos(bend),sin(bend)),tip=vec2(cos(tips),sin(tips));
    leftWing=wing(across,lift,f,slope,arm,tip);
    rightWing=wing(-across,lift,f,slope,arm,tip);
    float sweep=radius*seed.z*(1.-glide)*cos(phase)/166.;
    axis=vec3(project(f,slope),inversesqrt(1.+sweep*sweep));
    float broadside=abs(lift.z);
    shape.zw=vec2(.177+.054*broadside,.153+.043*broadside)*radius;

    float mist=smoothstep(122.,249.,-p.z);
    float amber=gold*(.31+.69*(1.-smoothstep(-.23,.36,slope.x)));
    vec3 veil=mix(vec3(.147,.245,.315),vec3(.297,.17,.119),amber);
    vec3 ink=mix(vec3(.021,.022,.029),veil,.08+.43*mist);
    float glint=pow(max(0.,dot(lift,vec3(-.58,.67,.46))),9.);
    ink+=vec3(.113,.057,.021)*glint*amber;
    visibility*=smoothstep(1.07,4.76,p.y)*(1.-smoothstep(.005,.35,rain));
    plume=vec4(ink,visibility*min(1.,.772+.182*broadside+.08*seed.y-.11*mist)*(.69+.31*smoothstep(.96,2.73,radius)));
  }
`;
const fragment=/* glsl */`
  varying vec4 leftWing,rightWing,plume,shape;
  varying vec3 axis;
  float stroke(vec2 p,vec2 a,vec2 b,float base,float end,float aa){
    vec2 line=b-a;
    float t=clamp(dot(p-a,line)/max(.0001,dot(line,line)),0.,1.);
    float r=mix(base,end,t);
    float dist=length(p-a-line*t);
    return clamp(min(.53+(r-dist)*aa,2.*r*aa),0.,1.);
  }
  float feather(vec2 p,vec4 w){
    return max(stroke(p,vec2(0.),w.xy,shape.w,.87*shape.w,mix(1.,axis.z,.34)),
               stroke(p,w.xy,w.zw,.87*shape.w,.12*shape.w,axis.z));
  }
  void main(){
    vec2 p=(gl_PointCoord-.5)*vec2(1.,-1.)*shape.x;
    float body=stroke(p,-.5*axis.xy,.371*axis.xy,.62*shape.z,shape.z,1.);
    float coverage=max(body,max(feather(p,leftWing),feather(p,rightWing)));
    gl_FragColor=vec4(plume.rgb,plume.a*coverage);
    #include <colorspace_fragment>
  }
`;

export function createMurmur(scene){
  const count=dayCount+duskCount,rng=random(90567);
  const lanes=new Float32Array(3*count),seeds=new Float32Array(4*count);
  for(let i=0;i<count;i++){
    let x,y,z;
    do{x=2*rng()-1;y=2*rng()-1;z=2*rng()-1}while(x*x+y*y+z*z>1);
    const a=.83+.245*rng()+.33*rng()**8;
    lanes[3*i]=x*a;lanes[3*i+1]=y*a;lanes[3*i+2]=z*a;
    const radius=(.196+.053*rng())*(i<dayCount?1:1.238);
    seeds[4*i]=TAU*rng();seeds[4*i+1]=rng();
    seeds[4*i+2]=TAU*(6.53+2.07*rng());seeds[4*i+3]=i<dayCount?-radius:radius;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(lanes,3));
  geometry.setAttribute('seed',new T.BufferAttribute(seeds,4));
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,20,-182),174);
  const u={
    course:{value:new Float32Array(course.flat())},
    light:{value:new T.Vector4()},air:{value:new T.Vector4()},alarm:{value:new T.Vector2(12,1)},
    time:{value:0},height:{value:720}
  };
  const material=new T.ShaderMaterial({
    uniforms:u,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false
  });
  const flock=new T.Points(geometry,material),viewport=new T.Vector4();
  flock.name='Starlings • the evening roost';
  flock.frustumCulled=false;
  flock.renderOrder=-12;
  // Use the film's render target dimensions, including supersampling.
  flock.onBeforeRender=renderer=>{u.height.value=renderer.getCurrentViewport(viewport).w};
  scene.add(flock);
  let last=-12,direction=1;
  const api={update,shot,center:new T.Vector3(0,16,-180),density:0};
  function shot(t,pan=0){
    if(t-last<5.18)return;
    last=t;
    direction=Math.abs(pan)<.14?-direction:Math.sign(pan);
  }
  function update(t,dt,{weather,aspect=.8,wind=.55}={}){
    const gold=weather?.gold??0,rain=weather?.rain??0;
    const day=(1-ramp(.06,.46,gold))*(1-ramp(.23,.92,weather?.overcast??0));
    const pass=Math.floor(t/28.76),age=t-pass*28.76;
    const dusk=gold>.085,sunny=day>.001&&age<16.7;
    flock.visible=rain<.35&&(dusk||sunny);
    api.density=0;
    geometry.setDrawRange(sunny?0:dayCount,(dusk?duskCount:0)+(sunny?dayCount:0));
    if(!flock.visible&&t!==0)return;
    u.time.value=t;
    u.light.value.set(gold,rain,day,.691+.49*ramp(.41,1.56,aspect));
    u.air.value.set(clamp(wind,0,1.9),age,pass*2.17,pass%2?1:-1);
    u.alarm.value.set(t-last,direction);
    if(dusk&&flock.visible){
      trackRoost(api.center,t,u.light.value,u.air.value,u.alarm.value);
      // The daytime flock stays incidental. Near the treeline there is
      // too little separation to motivate a long-lens shot.
      api.density=ramp(.085,.62,gold)*(1-ramp(.005,.35,rain))*ramp(2.4,9,api.center.y)*ramp(.52,.26,Math.abs(api.center.x)/(Math.max(.46,aspect)*-api.center.z));
    }
  }
  return api;
}
