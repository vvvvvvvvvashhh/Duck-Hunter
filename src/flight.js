import * as T from 'three';
import {createDuck} from './duck.js';
import {wingSurface} from './featherTest.js';
import {shotPattern} from './pattern.js';
import {location} from './fall.js';
import {clamp,mix,pointAtUV} from './math.js';

const body=[
  [-.263,-.027,0,.048],[-.171,-.007,0,.067],[-.052,-.002,0,.082],
  [.066,.005,0,.084],[.145,.023,0,.058],[.207,.04,0,.039],
  [.263,.045,0,.045],[.343,-.008,0,.024]
].map(([x,y,z,r])=>[new T.Vector3(x,y,z),r]);
const wingWidth=[.073,.076,.063,.049,.018];

function actor(i,geometry=null){
  const duck=createDuck(1207+i*170,geometry);
  return {...duck,wingHit:wingSurface(duck.group),temp:new T.Vector3(),state:{},
    // x,y and radii are all in units of screen height.
    capsules:Array.from({length:3},(_,i)=>Array.from({length:i?5:body.length},()=>({x:0,y:0,r:0})))};
}
function projectDuck(a,camera,aspect){
  a.group.updateWorldMatrix(true,false);
  function project(out,v,r){
    const s=a.temp.copy(v).applyMatrix4(a.group.matrixWorld);
    const depth=-s.applyMatrix4(camera.matrixWorldInverse).z;
    s.applyMatrix4(camera.projectionMatrix);
    out.depth=depth;
    out.x=(.5+.5*s.x)*aspect;
    out.y=.5-.5*s.y;
    out.r=r*a.group.scale.x*camera.projectionMatrix.elements[5]*.5/depth;
  }
  for(let j=0;j<body.length;j++)project(a.capsules[0][j],body[j][0],body[j][1]);
  if(a.wings){
    for(let k=0;k<2;k++)for(let j=0;j<a.wings[k].length;j++)project(a.capsules[k+1][j],a.wings[k][j],wingWidth[j]);
  }
}
function distanceToShape(arc,x,y){
  let edge=Infinity;
  for(let i=1;i<arc.length;i++){
    const a=arc[i-1],b=arc[i];
    const dx=b.x-a.x,dy=b.y-a.y;
    const u=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy+1e-9));
    const d=Math.hypot(a.x+u*dx-x,a.y+u*dy-y)-mix(a.r,b.r,u);
    edge=Math.min(edge,d);
  }
  return edge;
}
export function createFlight(scene,camera,hunt,renderer=null){
  const pattern=renderer?shotPattern(renderer,camera):null;
  const birds=[actor(0),actor(1)];
  // Same rest mesh, separate pose, plumage, hit test and shutter history.
  birds.push(actor(2,birds[0].group.children[0].geometry));
  for(const a of birds){a.group.visible=false;scene.add(a.group)}
  function drop(b){
    return birds[b.slot].group.position;
  }
  function update(dt){
    for(const b of hunt.birds){
      const a=birds[b.slot],g=a.group;
      g.visible=b.state==='fly'||b.state==='fall';
      if(!g.visible)continue;
      g.scale.setScalar(b.hen?1:b.size);
      if(b.state==='fly')pointAtUV(b.x,b.y,b.z,hunt.aspect,g.position);
      else location(b.path,hunt.time-b.hitAt,g.position);
      g.rotation.set(b.roll,b.yaw,b.pitch,'YZX');
      Object.assign(a.state,{phase:b.phase,fall:b.fall,glide:b.glide,wind:hunt.wind,launch:b.launch,
        call:b.open,alarm:b.alarm,dive:b.dive,bank:b.roll,turnLead:b.turnLead??0,rudder:b.rudder??0,press:b.press??0,crossing:b.crossing,weather:hunt.weather,hen:b.hen,kind:b.kind});
      a.update(hunt.t,dt,a.state);
      projectDuck(a,camera,hunt.aspect);
    }
  }
  function test(nx,ny,pixelsHigh,touch=false,exact=false){
    const x=nx*hunt.aspect;
    const radius=Math.min(.034,(touch?12:3)/pixelsHigh)+(touch?.009:.0058);
    let nearest=Infinity,slot=-1;
    for(const b of hunt.birds){
      if(b.state!=='fly'||b.y>.636)continue;
      const a=birds[b.slot];
      const depth=a.capsules[0][2].depth;
      if(depth>=nearest)continue;
      const reach=pattern ? .093*a.group.scale.x*camera.projectionMatrix.elements[5]*.5/depth:0;
      if(!a.capsules.some(points=>distanceToShape(points,x,ny)<radius+reach))continue;
      // Bypass the GPU roundtrip for a shot wholly inside the solid
      // barrel of the breast. Keep the exact silhouette around moving tips.
      const c=a.capsules[0][2],center=a.capsules[0][3];
      const core=(c.x-x)**2+(c.y-ny)**2<(c.r*.74)**2||
        (center.x-x)**2+(center.y-ny)**2<(center.r*.68)**2;
      if(pattern&&(exact||(!core&&!a.wingHit(camera,nx,ny,hunt.aspect,radius)))&&
          !pattern(a,nx,ny,hunt.aspect,radius))continue;
      nearest=depth;slot=b.slot;
    }
    return slot;
  }
  function marks(){
    return hunt.birds.map(b=>{
      const a=birds[b.slot],c=a.capsules[0][2];
      return {x:c.x/hunt.aspect,y:c.y,r:c.r,slot:b.slot,state:b.state,index:b.index,kind:b.kind,size:b.size,pattern:b.pattern,
        wings:[1,2].map(i=>a.capsules[i].map(p=>[p.x/hunt.aspect,p.y,p.r]))};
    });
  }
  return {update,drop,test,marks,birds};
}
