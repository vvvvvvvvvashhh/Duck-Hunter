import {Vector3,Matrix4,Quaternion} from 'three';
import {upland} from './fieldSlope.js';
import {clamp,ramp} from './math.js';

// Small position-based rig in world metres. The first five masses form a
// soft keel. Nodes 5..6 are the tail, 7..12 the neck, skull and bill,
// 13..14 the two primary fans. Short links are stiff, diagonals compliant.
export const step=1/120;
const points=[
  [-.072,-.007,0,.062,6,2],[.057,-.005,0,.063,6,2],
  [0,0,.049,.032,2,2],[0,0,-.049,.032,2,2],[0,.044,0,.024,2,2],
  [-.138,-.009,0,.029,.91,1],[-.193,-.011,0,.017,.51,0],
  [.092,.004,0,.039,1.7,3],[.128,.011,0,.031,1.1,4],
  [.157,.018,0,.026,1,5],[.188,.021,0,.027,.94,6],
  [.222,.023,0,.035,1.7,7],[.288,.006,0,.012,.64,7],
  [-.136,-.009,.054,.021,1.05,1],[-.136,-.009,-.054,.021,1.05,1]
];
const axis=new Vector3(),across=new Vector3(),up=new Vector3(),d=new Vector3(),n=new Vector3();
const frame=new Matrix4(),rotation=new Quaternion(),inv=new Quaternion(),local=new Vector3();
const xAxis=new Vector3(1,0,0);
// The mat of folded reeds catches the lower birds. Past its narrow lip
// the same surface turns downhill into a steeper runout. A sloped wing
// can bridge that lip; contact is evaluated separately at each joint.
export function makeBed(origin){
  const cx=origin-.054,span=ramp(.37,.614,origin),top=.35+.026*span;
  function height(x,z){
    const u=x-cx,v=-z-3.545+.076*u;
    const slope=top+.015*v-.006*u+.54*v*v+.26*u*u;
    const edge=Math.max(0,Math.abs(u)-(.178+.038*span));
    const lip=Math.max(0,-v-(.13+.012*span));
    const inside=slope-edge*.53-lip*(.78-.74*v);
    const blend=ramp(.07,.28,Math.max(lip,edge));
    if(blend===0)return inside;
    const outside=upland(x,-z)+.012+.136*ramp(2.73,3.92,-z);
    return inside+(Math.min(outside,.272+.46*v)-inside)*blend;
  }
  // Within the unbroken cushion the profile is quadratic. Its central
  // differences are exact, with no extra terrain lookups per joint.
  height.cushion=(p,x,z,q)=>{
    const u=x-cx,v=-z-3.545+.076*u;
    if(Math.abs(u)+q>.178+.038*span||v-q<-(.13+.012*span))return false;
    const along=.015+1.08*v;
    p.height=top+.015*v-.006*u+.54*v*v+.26*u*u+p.r;
    p.normal.set(.006-.52*u-.076*along,1,along).normalize();
    return true;
  };
  height.pad=top-.032;
  height.runout=true;
  return height;
}
export const bankHeight=makeBed(.617);
function plane(p,surface){
  const x=p.p.x,z=p.p.z,q=.014;
  p.fx=x;p.fz=z;
  if(surface.cushion?.(p,x,z,q))return;
  p.height=surface(x,z)+p.r;
  p.normal.set(surface(x-q,z)-surface(x+q,z),2*q,surface(x,z-q)-surface(x,z+q)).normalize();
}
export function release(site,mouth,surface=bankHeight){
  const {scale,sign,center,q,bones,v,spin}=mouth;
  const nodes=points.map(([x,y,z,r,m,i],id)=>{
    const rest=new Vector3(x,y,z);
    const pos=rest.clone();
    if(i!==2&&id<13)pos.multiplyScalar(1000).applyMatrix4(bones[i]).multiplyScalar(.001);
    if(id===13||id===14)pos.y-=.019;
    pos.x*=sign;
    pos.multiplyScalar(scale).applyQuaternion(q);
    const velocity=new Vector3().crossVectors(spin,pos).add(v).clampLength(0,1.14);
    pos.add(center);
    return {p:pos,prev:pos.clone(),stepStart:pos.clone(),split:false,anchor:pos.clone(),speed:velocity,r:r*scale,inv:1/(m*scale),rest,normal:new Vector3()};
  });
  const links=[];
  function link(a,b,k=1,slack=0){
    const A=nodes[a],B=nodes[b];
    const rest=A.rest.distanceTo(B.rest)*scale;
    const tolerance=slack*scale;
    links.push({a:A,b:B,k,rest,slack:tolerance,low:Math.max(0,rest-tolerance)**2,high:(rest+tolerance)**2});
  }
  for(let i=0;i<5;i++)for(let j=0;j<i;j++)link(i,j,.92);
  for(const i of [5,13,14]){
    link(i,0,.88);link(i,1,.27,.006);link(i,4,.069,.014);
    link(i,i===13?2:3,.62,.006);
    link(i,i===14?2:3,.28,.011);
  }
  link(13,14,.28,.008);link(6,5);link(6,0,.27,.006);link(6,4,.038,.013);
  link(7,1);link(7,0,.65,.003);link(7,4,.162,.002);
  link(7,2,.37,.006);link(7,3,.37,.006);
  for(let i=8;i<=12;i++){
    link(i,i-1);
    // A two-link chord limits folding, a longer diagonal retains a soft
    // preferred curvature under gravity. No independent clock drives it.
    link(i,i===8?1:i-2,.44,.0038);
    link(i,1,.075,.019);
    link(i,4,.017,.026);
    link(i,2,.03,.029);link(i,3,.03,.029);
  }
  const item={site,scale,sign,nodes,links,surface,age:0,quiet:0,sleep:false,out:false,collisions:0,lock:null,
    orientation:q.clone(),center:center.clone(),start:bones.map(b=>b.clone())};
  return item;
}
function solveLinks(body){
  const links=body.links;
  for(let i=0;i<links.length;i++){
    const link=links[i],a=link.a,b=link.b;
    const x=b.p.x-a.p.x,y=b.p.y-a.p.y,z=b.p.z-a.p.z;
    const sq=x*x+y*y+z*z;
    if(sq>=link.low&&sq<=link.high)continue;
    const len=Math.max(.000001,Math.sqrt(sq));
    const error=len-link.rest;
    const f=link.k*(error-Math.sign(error)*link.slack)/(len*(a.inv+b.inv));
    const l=f*a.inv,r=f*b.inv;
    a.p.x+=x*l;a.p.y+=y*l;a.p.z+=z*l;
    b.p.x-=x*r;b.p.y-=y*r;b.p.z-=z*r;
  }
}
// Rebuild support islands each step. All of the resting bodies touched by
// one impact wake together, and all must settle before locking again.
function root(b){
  while(b.island!==b)b=b.island;
  return b;
}
function wake(body){
  const group=body.lock;
  for(const b of group){
    b.sleep=false;b.quiet=0;b.lock=null;
    for(const p of b.nodes){p.prev.copy(p.p);p.split=false;p.touch=false;plane(p,b.surface)}
  }
}
function contact(a,b){
  if(a.sleep&&b.sleep)return false;
  if(a.nodes[1].p.distanceToSquared(b.nodes[1].p)>.594)return false;
  let hit=false;
  const first=a.nodes,second=b.nodes;
  for(let i=0;i<first.length;i++)for(let j=0;j<second.length;j++){
    const u=first[i],w=second[j];
    const r=u.r+w.r;
    const sq=u.p.distanceToSquared(w.p);
    if(sq>(r+.0024)*(r+.0024))continue;
    const len=Math.max(1e-6,Math.sqrt(sq));
    const depth=r-len;
    if(a.sleep||b.sleep){
      if(depth<0)continue;
      const closing=d.subVectors(u.speed,w.speed).dot(n.subVectors(w.p,u.p))/len;
      if(closing<.048)continue;
      if(a.sleep)wake(a);
      if(b.sleep)wake(b);
    }
    const A=root(a),B=root(b);
    if(A!==B)B.island=A;
    if(depth<.0006)continue;
    d.subVectors(w.p,u.p).multiplyScalar(.688*Math.min(.007,depth)/(len*(u.inv+w.inv)));
    u.p.addScaledVector(d,-u.inv);w.p.addScaledVector(d,w.inv);
    // A deep overlap can come from the shape unfolding out of the
    // jaw. Separate it without turning the positional error into a
    // catapult. Keep the shallow part for momentum transfer.
    if(depth>.002){
      const split=.932*ramp(.002,.009,depth);
      // prev is a momentum reference, not the physical start once split.
      // Keep the unmodified origin through all six solver iterations.
      if(!u.split){u.stepStart.copy(u.prev);u.split=true}
      if(!w.split){w.stepStart.copy(w.prev);w.split=true}
      u.prev.addScaledVector(d,-u.inv*split);
      w.prev.addScaledVector(d,w.inv*split);
    }
    hit=true;
  }
  return hit;
}
function floorContact(p){
  const height=p.height-((p.p.x-p.fx)*p.normal.x+(p.p.z-p.fz)*p.normal.z)/p.normal.y;
  const depth=(height-p.p.y)*p.normal.y;
  if(depth>0){
    p.p.addScaledVector(p.normal,depth);
    p.touch=true;
  }
}
function settle(body){
  let peak=0,planted=0,projected=false;
  for(const p of body.nodes){
    p.speed.subVectors(p.p,p.prev).multiplyScalar(1/step);
    if(p.touch){
      planted++;
      const v=p.speed,normal=p.normal;
      const inward=v.dot(normal);
      v.addScaledVector(normal,-inward);
      const t=v.length(),friction=step*9.81*normal.y;
      // Stems grip a bird resting in the hollow. A bird carried over
      // the lip rides the smoother laid fibres on the downslope.
      const rooted=body.surface.runout&&normal.y>.986&&p.p.y>.33;
      if(t<friction*(rooted?.51:.192))v.setScalar(0);
      else v.multiplyScalar(Math.max(0,1-friction*(rooted?.36:.124)/t));
      if(inward>.022)v.addScaledVector(normal,Math.min(.3,inward*.14));
    }
    p.speed.clampLength(0,1.97);
    let motion=p.speed.lengthSq();
    if(p.split){
      // Interlocking wings can balance a projection on every iteration.
      // Only actual joint travel counts toward rest in that contact.
      if(motion>=.0025)projected=true;
      motion=p.p.distanceToSquared(p.stepStart)/(step*step);
    }
    peak=Math.max(peak,motion);
  }
  // Dissipate relative motion without robbing the whole load of its slide.
  n.copy(body.nodes[0].speed).lerp(body.nodes[1].speed,.5);
  for(const p of body.nodes)p.speed.lerp(n,.089);
  if(body.surface.runout&&body.nodes.every(p=>p.p.z-p.r> -3.02&&p.p.y+p.r<.182)
    &&(!body.clearOfView||body.clearOfView(body)))body.out=true;
  const group=root(body);
  group.grounded+=planted;
  if(projected)group.projected=true;
  group.peak=Math.max(group.peak,peak);
  if(!body.quiet)for(const p of body.nodes)p.anchor.copy(p.p);
  for(const p of body.nodes)group.drift=Math.max(group.drift,p.anchor.distanceToSquared(p.p));
  group.steady=Math.min(group.steady,body.quiet);
}
function sleepGroups(loads){
  for(const b of loads){
    if(b.sleep||b.out)continue;
    const g=root(b);
    // With a sustained split impulse require the entire support island to
    // stay within a millimetre. Slow, continuous rolling resets the window.
    const quiet=g.grounded>=3&&g.peak<.0025&&g.drift<(g.projected?.000001:.000046);
    b.quiet=quiet?g.steady+1:0;
    if(b.quiet<45)continue;
    if(!g.lock)g.lock=[];
    g.lock.push(b);
    b.lock=g.lock;b.sleep=true;
    for(const p of b.nodes){p.speed.setScalar(0);p.prev.copy(p.p)}
  }
}
export function stepBed(loads){
  if(!loads.some(b=>!b.out&&!b.sleep))return;
  for(const b of loads){
    b.island=b;b.projected=false;b.grounded=b.drift=b.peak=0;b.steady=Infinity;
    if(b.out||b.sleep)continue;
    b.age+=step;
    for(const p of b.nodes){
      p.prev.copy(p.p);
      p.split=false;p.touch=false;
      p.speed.multiplyScalar(.982);
      p.speed.y-=9.81*step;
      p.p.addScaledVector(p.speed,step);
      plane(p,b.surface);
    }
  }
  for(let k=0;k<6;k++){
    for(let i=0;i<loads.length;i++){
      const b=loads[i];
      if(b.out)continue;
      for(let j=i+1;j<loads.length;j++){
        const c=loads[j];
        if(!c.out&&contact(b,c)&&!k){b.collisions++;c.collisions++}
      }
      if(!b.sleep){
        solveLinks(b);
        for(const p of b.nodes)floorContact(p);
      }
    }
  }
  for(const b of loads)if(!b.out&&!b.sleep)settle(b);
  sleepGroups(loads);
}
const first=new Vector3(),second=new Vector3(),anchor=new Vector3(),target=new Matrix4();
const pairs=[[6,5],[5,0],null,[1,7],[7,8],[8,9],[9,10],[10,12]];
export function skinBody(b,mesh){
  const {nodes:p,scale,sign,center,orientation}=b;
  axis.subVectors(p[1].p,p[0].p).normalize().multiplyScalar(sign);
  across.subVectors(p[2].p,p[3].p).normalize();
  up.crossVectors(across,axis).normalize();
  across.crossVectors(axis,up).normalize();
  orientation.setFromRotationMatrix(frame.makeBasis(axis,up,across));
  center.copy(p[2].p).lerp(p[3].p,.5);
  mesh.position.copy(center);mesh.scale.set(scale*sign,scale,scale);mesh.quaternion.copy(orientation);
  inv.copy(orientation).invert();
  function at(i,out){
    out.subVectors(p[i].p,center).applyQuaternion(inv).multiplyScalar(1/scale);
    out.x*=sign;
    return out;
  }
  const u=mesh.material.uniforms;
  const w=ramp(0,.108,b.age);
  for(let i=0;i<8;i++){
    const bone=u.bones.value[i];
    const pair=pairs[i];
    target.identity();
    if(pair){
      const [a,c]=pair;
      at(a,first);at(c,second);
      axis.subVectors(second,first).normalize();
      rotation.setFromUnitVectors(xAxis,axis);
      anchor.copy(first).sub(local.copy(p[a].rest).applyQuaternion(rotation)).multiplyScalar(1000);
      target.makeRotationFromQuaternion(rotation).setPosition(anchor);
    }
    for(let j=0;j<16;j++){
      const x=b.start[i].elements[j];
      bone.elements[j]=x+w*(target.elements[j]-x);
    }
  }
  at(13,first);at(14,second);
  u.wingLag.value.set(clamp(-.017-3.7*(first.y+second.y),-.32,.46),clamp((first.y-second.y)*6,-.63,.63));
  u.fold.value.set(9-168*(first.y+second.y),clamp((first.z-second.z-.108)*370,-13,15),0,0);
}
