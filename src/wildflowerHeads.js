import * as T from 'three';
import {random,TAU} from './math.js';
import {shell} from './wildlifeMesh.js';

const {cos,sin,sqrt,PI}=Math;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const up=V(0,1,0),forward=V(0,0,1);
const at=(p,a,t,b=up,k=0)=>p.clone().addScaledVector(a,t).addScaledVector(b,k);
const direction=(a,h=0)=>V(cos(a),h,sin(a));
const axisOf=n=>V().crossVectors(Math.abs(n.y)>.89?forward:up,n).normalize();
const angle=2.39996323;

// Every attachment on a stem has a station along its centreline. The whole
// flower shares its last station, so even the very fine anthers stay seated
// in the corolla when a stem folds. All the species share one indexed mesh.
export function growWildflowers(plants,sockets){
  const m=shell(),tags=[];
  let tag,id,r,stem;
  function station(height=-1,kind=0){
    tag=tags.push({id,height,kind})-1;
  }
  const point=(p,c,k=1,u=0,v=0)=>m.dot(p.x,p.y,p.z,c,k,tag,u,v);
  const stalk=(rows,n=5)=>m.stalk(rows.map(([p,w,c,k])=>[p.x,p.y,p.z,w,c,k]),0x849347,n,tag);
  // Fine hairs and the radii of an umbel are thinner than a pixel in the
  // wide shot. Give them a tapered cross-section in the camera plane.
  function thread(a,b,w,c,k=1,q=c,f=k,tip=.55){
    const side=V(b.y-a.y,a.x-b.x,0).normalize().multiplyScalar(w);
    const j=point(at(a,side,-1),c,k);
    point(at(a,side,1),c,k*.75);
    point(at(b,side,tip),q,f*.88);
    point(at(b,side,-tip),q,f);
    m.quad(j,j+1,j+2,j+3);
  }
  function sliver(a,b,w,c,k=1,q=c){
    const s=V(b.y-a.y,a.x-b.x,.00015).normalize().multiplyScalar(w);
    const j=point(at(a,s,1),c,k);
    point(at(a,s,-1),c,k*.7);point(b,q,k*1.23);
    m.tri(j,j+1,j+2);
  }
  function ellipse(p,n,h,w,c,k=1,N=8){
    const a=axisOf(n),b=V().crossVectors(n,a);
    const start=point(at(p,n,-h),c,k*.46);
    point(at(p,n,h),c,k*1.2);
    for(let i=0;i<N;i++){
      const t=i*TAU/N;
      const j=point(at(p,a,w*cos(t),b,w*sin(t)),c,k);
      const next=i===N-1?start+2:j+1;
      m.tri(start,next,j);m.tri(start+1,j,next);
    }
  }
  function leaves(base,az,l,fine){
    const a=direction(az),b=direction(az+PI/2);
    const small=fine?.0035:.008;
    const P=t=>at(base,a,l*t,up,l*(.38*sin(t*2.85)+.28*t));
    const color=fine?0x88a74a:0x789740;
    thread(P(0),P(.48),.0017,color,.69,0xbcd15c,1);
    thread(P(.48),P(1),.0011,color,1,0xcbd774,1.32);
    for(let i=0;i<(fine?5:4);i++){
      for(const sign of [-1,1]){
        const t=.08+i*(fine?.16:.203)+.033*r();
        const x=P(t),len=(1-t)*l*(.28+.1*r());
        const mid=at(P(t+.12),b,.63*sign*len,up,.004);
        const y=at(P(t+.26),b,sign*len,up,.012);
        const w=small*(1-t*.44);
        const j=point(x,0x566433,.82);
        point(at(mid,a,-w,up,-w*.7),color);
        point(mid,0xc0ca61,.89);
        point(at(mid,a,w,up,-w*.44),0x5d7b30);
        point(y,0xb5c368);
        m.tri(j,j+1,j+2);m.tri(j,j+2,j+3);m.tri(j+1,j+4,j+2);m.tri(j+2,j+4,j+3);
        if(fine){
          sliver(mid,at(mid,b,sign*len*.7,up,.005),.0019,color);
          sliver(mid,at(mid,a,.013,up,.016),.0016,0x91a955);
        }
      }
    }
  }
  // Two opposite pairs of crinkled petals. Offset their rims in depth,
  // vary the fold directions across each fan and cup the youngest flower.
  function poppy(p,s,n,youth){
    const a=axisOf(n),b=V().crossVectors(n,a);
    const P=(phi,d,h)=>at(at(p,n,h*s),a,cos(phi)*d*s,b,sin(phi)*d*s);
    const spin=r()*PI;
    for(let j=0;j<4;j++){
      // Keep the exact outer petals in the main mesh. Their positions and
      // folds are continuous from the flower to the first instant of flight.
      const loose=(id===0&&j===3)||(id===1&&j===0);
      station(p.y,loose?5+sockets.petals.length:1+.041*(4*id+j));
      const phase=r()*TAU,curl=.21*r()+.17*(j%2)+.44*youth;
      const phi=spin+PI*.5*j+.15*r(),tilt=.31*(r()-.5);
      const fac=(1.08-.13*(j%2))*(.91+.157*r());
      if(loose){
        const centre=P(phi+.107,fac*(.602-.14*youth),.253+.619*curl);
        sockets.petals.push({id,base:p,axis:n,size:s,arm:centre.sub(p)});
      }
      const cols=22,rows=8;
      let prev;
      for(let k=0;k<=rows;k++){
        const t=k/rows,lip=t*t;
        let row;
        for(let i=0;i<=cols;i++){
          const u=i*2/cols-1,fold=phase+u*16+1.27*t;
          const theta=phi+u*(.8+.52*sqrt(t)-.48*lip)+.18*t+.023*sin(fold);
          const scallop=.05*sin(5*u+phase)+.03*cos(10*u+phase)+.024*sin(24*u+phase);
          const d=fac*(.044+t*(.96-.29*u**4-.27*youth)+lip*scallop);
          const crinkle=.05*sin(fold)+.032*sin(u*24+phase)+.125*sin(4*u+phase);
          const h=t*(.39+curl+.13*u*u+tilt*u)+.39*t*(1-t)+lip*(crinkle-.15);
          const k1=.72+.135*sin(fold+.8)+.123*r()+.26*lip;
          const tint=youth>.6?0xf63819:youth>.2?0xff501b:j%2?0xfc271c:0xff3d19;
          const v=point(P(theta,d,h),tint,k1,u,t);
          if(!i)row=v;
          if(i&&k)m.quad(prev+i-1,row+i-1,row+i,prev+i);
        }
        prev=row;
      }
    }
    station(p.y);
    ellipse(P(0,0,.074),n,.12*s,.246*s,0x351827,.82,14);
    // A ring of indigo-black filaments around the grooved, green ovary.
    for(let i=0;i<46;i++){
      const phi=angle*i,top=P(phi,.175+.142*r(),.144+.098*r());
      thread(P(phi,.081,.05),top,.011*s,0x341527,1,0x201726,1);
      ellipse(top,n,.03*s,s*(.019+.013*r()),i%8?0x2f2133:0xc5a05a,1.07,4);
    }
    ellipse(P(0,0,.149),n,.105*s,.123*s,0x92a442,1.14,12);
    for(let i=0;i<10;i++){
      const phi=TAU*i/10;
      sliver(P(phi,.115,.223),P(phi,0,.264),.023*s,0x463738,.83,0xdfcc69);
    }
  }
  function bud(p,s){
    station(p.y);
    const side=stem.x<0?-1:1;
    const n=V(.21*side,-.93,.31).normalize();
    const end=at(p,V(side,-.61,.32),s*1.87);
    stalk([[p,.00188],[at(p,V(side,.44,0),s*.67),.00177],
      [at(p,V(side,.1,.22),s*1.39),.00171],[end,.00174]],6);
    stalk([[end,.0024,0x6d8339],[at(end,n,.58*s),.82*s,0x8c9d4c],
      [at(end,n,1.4*s),s,0x697e35],[at(end,n,2.1*s),.64*s,0x896137],
      [at(end,n,2.44*s),s*.04,0xa73522]],9);
    for(let i=0;i<42;i++){
      const u=r(),d=direction(i*angle);
      const a=at(end,n,s*(.36+1.83*u),d,s*(.7+.21*sin(u*PI)));
      sliver(a,at(a,d,.0037,n,-.0014),.0004,0xe2d8a7);
    }
  }
  // Daucus carota. The rays carry separate little umbels, each open to
  // a slightly different extent. The dark central floret is characteristic.
  function lace(p,s,n){
    const a=axisOf(n),b=V().crossVectors(n,a),rays=s>.052?24:15;
    station(p.y,2);
    for(let i=0;i<rays;i++){
      const frac=sqrt((i+.22)/rays),phi=i*angle+.31*r();
      const radial=at(V(),a,cos(phi),b,sin(phi));
      const top=at(p,radial,s*frac*.91,n,s*(.8-.246*frac*frac+.144*r()));
      const mid=at(p.clone().lerp(top,.55),radial,s*.048);
      thread(p,mid,.00128,0x718034,.87,0xafba58,.93,.9);
      thread(mid,top,.0011,0xafba58,.93,0xc6c884,1.1,.5);
      if(i%3===0){
        const q=at(p,radial,.52*s,n,-.25*s);
        sliver(p,q,.00197,0x889331);
        sliver(p,at(q,b,.12*s),.00152,0x698530);
      }
      const count=6+Math.floor(r()*4);
      for(let j=0;j<count;j++){
        const phase=angle*j+phi;
        const d=s*(.17+.035*frac)*sqrt(j/count);
        const centre=at(at(top,n,s*(.142-.076*j/count+.05*r())),a,d*cos(phase),b,d*sin(phase));
        const w=s*(.041+.044*r()+.019*frac);
        const color=i===0&&j<3?0x733537:r()<.27?0xffedc4:0xfff6e3;
        const k=.77+.59*r();
        sliver(top,centre,w*.36,0x9aab5f,1,0xe0e6af);
        const v=point(at(centre,n,-w*.24),0xd9b861,.82);
        for(let f=0;f<5;f++){
          const u=phase+f*TAU/5;
          const q=at(at(centre,n,w*(.23+.56*r())),a,w*cos(u),b,w*sin(u));
          const ix=point(q,color,k);
          if(f)m.tri(v,ix-1,ix);
        }
        m.tri(v,v+5,v+1);
      }
    }
  }
  function clock(p,s){
    station(p.y,3);
    const origin=at(p,up,s*.63);
    sockets.clock=new T.Vector4(origin.x,origin.y,origin.z,1/s);
    ellipse(origin,up,.36*s,.337*s,0x94744d,1.02,10);
    for(let j=0;j<13;j++){
      const radial=direction(j*angle);
      sliver(at(p,radial,s*.19,up,s*.46),at(p,radial,s*.52,up,-s*.19),.00183,0x839545,.85);
    }
    for(let i=0;i<116;i++){
      const y=1-1.87*i/116,d=sqrt(1-y*y);
      const radial=V(cos(angle*i)*d,y,sin(angle*i)*d);
      if((radial.x>.41&&y>.37&&radial.z>-.21)||r()<.06)continue;
      const height=s*(.89+r()*.14);
      // The most exposed seeds are separate, fully modelled parachutes.
      // Leave their sockets empty here so they never draw twice at takeoff.
      const mobile=radial.y>.16&&radial.z>.05&&sockets.seeds.length<16;
      if(mobile){
        sockets.seeds.push({id,base:at(origin,radial,.21*s),axis:radial,size:height-.21*s});
        continue;
      }
      sockets.tufts.push({axis:radial,h:height/s});
      const seed=at(origin,radial,.42*s);
      sliver(seed,at(origin,radial,.21*s),.00092,0x74522a);
    }
  }
  // Split glumes reveal a dark grain. The two awns run past its tip.
  function spike(p,n,l,w,dry){
    const a=axisOf(n),b=V().crossVectors(n,a);
    const tint=dry?0xdca45f:0xc0aa52;
    ellipse(at(p,n,.42*l),n,l*.44,w*.81,0x905632,.85,4);
    for(const sign of [-1,1]){
      const mid=at(p,n,.42*l,a,w*.74*sign);
      const tip=at(p,n,l,a,w*1.25*sign);
      const j=point(p,0x988542,.91);
      point(at(mid,b,w*.91),tint,1.26);
      point(at(mid,a,w*.68*sign),0xffde87,1.27);
      point(at(mid,b,-w*.87),0xb4843c,1.04);
      point(tip,0xffe7a1,1.67);
      m.tri(j,j+1,j+2);m.tri(j,j+2,j+3);m.tri(j+1,j+4,j+2);m.tri(j+2,j+4,j+3);
      const awn=at(tip,n,l*(.58+r()*.72),a,sign*w*1.22);
      sliver(tip,awn,w*.121,0xffe39b,1.2);
    }
  }
  function oats(P,h,s){
    const turns=r()*TAU;
    for(let i=0;i<8;i++){
      const t=i/7,root=P(1-(1-t)*s*.23/h);
      station(root.y,4);
      const radial=direction(turns+angle*i);
      const len=(.084-.059*t)*s;
      const reach=(.62+r()*.67)*len;
      const q=at(root,radial,.46*reach,up,len*.78);
      const end=at(root,radial,reach,up,len*(.98+.39*r()));
      thread(root,q,.0014,0xb5994b,1,0xe2c470,1.25,.81);
      thread(q,end,.0012,0xe2c470,1.25,0xf4c171,1.23,.81);
      const n=at(V(),radial,.29+.6*r(),up,-.57-.59*r()).normalize();
      spike(end,n,(.023+.012*r())*s,.0054*s,i%3===1);
      if(i%3===0)spike(end,V(n.x+.24,n.y*.7,n.z-.42).normalize(),.022*s,.0034*s,true);
    }
  }
  function barley(P,h,s){
    const lean=V(1.58*stem.x/h,1,1.51*stem.z/h).normalize();
    const a=axisOf(lean),b=V().crossVectors(lean,a);
    for(let i=0;i<21;i++){
      const f=i/21,root=P(1-(1-f)*s*.104/h),phi=i*angle;
      station(root.y,4);
      const radial=at(V(),a,cos(phi),b,sin(phi));
      const n=at(lean,radial,.38+.28*(1-f)).normalize();
      spike(root,n,.021*s,.0038*s,i%3);
      const start=at(root,n,s*.017);
      const tip=at(start,lean,s*(.065+.067*r()),radial,s*(.019+.018*r()));
      sliver(start,tip,.00099*s,0xfbd889,1.54,0xffffcf);
    }
    // The flag leaf curls away from the head, showing the paler underside.
    const root=P(2/3),side=stem.x<0?1:-1;
    station(root.y);
    let previous;
    for(let j=0;j<=10;j++){
      const t=j/10;
      const p=at(root,V(side,.28,.24),s*(.046*t+.143*t*t),up,s*(.11*sin(3.24*t)-.068*t*t));
      const roll=.42+t*1.84;
      const w=(.002+.009*sin(t*PI))*(1-.8*t*t)*s;
      const axis=V(-.17*side,sin(roll),cos(roll));
      const j0=point(at(p,axis,-w,up,-.26*w),j>7?0xaa8240:0x8b9742,.83);
      point(p,j>7?0xe9be77:0xb9bf60,1.04);
      point(at(p,axis,w,up,-.36*w),j>6?0xb08747:0x687742,.95);
      if(j){
        m.quad(previous,previous+1,j0+1,j0);
        m.quad(previous+1,previous+2,j0+2,j0+1);
      }
      previous=j0;
    }
  }
  for(id=0;id<plants.length;id++){
    stem=plants[id];
    r=random(9373+id*197);
    const {kind,h,x,z,size,axis}=stem;
    const grain=kind==='oat'||kind==='barley';
    const curve=(r()-.53)*(grain?.17:.097),wave=TAU*r();
    const P=t=>V(x*t*(.54+t*.46)+curve*sin(t*PI),h*t,
      z*t+.02*sin(t*PI)*cos(wave+t*PI));
    const p=P(1);
    station();
    const rows=[],sections=Array.from({length:13},(_,i)=>i/12);
    if(kind==='barley')for(let i=0;i<21;i++)sections.push(1-(1-i/21)*size*.104/h);
    if(kind==='oat')for(let i=0;i<7;i++)sections.push(1-(1-i/7)*size*.23/h);
    if(kind==='poppy'||kind==='lace')sections.push(.37,.52,.67);
    for(const f of sections.sort((a,b)=>a-b)){
      const w=(grain?.0030:.0042)*(1-f*(grain?.53:.44));
      rows.push([P(f),w,grain&&f>.64?0xbca057:0x80903e,.7+.52*f]);
    }
    stalk(rows,grain?4:6);
    if(kind==='poppy'||kind==='lace'){
      for(let j=0;j<3;j++){
        const foot=P(.37+j*.15);
        station(foot.y);
        leaves(foot,wave+j*angle,.136-.021*j,kind==='lace');
      }
    }
    if(kind==='poppy')poppy(p,size,V(...axis).normalize(),axis[3]);
    if(kind==='bud')bud(p,size);
    if(kind==='lace')lace(p,size,V(...axis).normalize());
    if(kind==='clock')clock(p,size);
    if(kind==='oat')oats(P,h,size);
    if(kind==='barley')barley(P,h,size);
  }
  const g=m.geometry(),{part,position}=g.attributes;
  const rig=new Float32Array(part.count*2);
  for(let i=0;i<part.count;i++){
    const q=tags[part.getX(i)];
    rig[i*2]=q.id;
    rig[i*2+1]=q.height<0?position.getY(i):q.height;
    part.setX(i,q.kind);
  }
  g.setAttribute('station',new T.BufferAttribute(rig,2));
  g.computeVertexNormals();
  return g;
}
