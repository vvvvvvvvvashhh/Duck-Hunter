import {H,canvas2D,clamp,seedRandom} from "./hudCasting.js";

export function glazing(view) {
  const panes=[{x:view.score.cx,w:204,h:56,pitch:39,count:5}];
  if(view.round) {
    panes.push({x:view.round.cx,w:102,h:54,pitch:34,count:3});
    panes.push({x:view.best.cx,w:170,h:54,pitch:34,count:5});
  }
  return panes;
}

function bell(x) {
  return 1/(1+x*x);
}

// One pinned convex bead. The compressed sample of the original metal bends
// the lip in the water. A bright sky cap, reflected horizon, contact shadow
// and lower caustic are all evaluated from the same distorted footprint.
function bead(image,metal,cx,cy,rx,ry,lean,glass) {
  const {width:w,height:h,data:p}=image;
  const x0=Math.max(0,Math.floor(cx-rx*1.58-1));
  const x1=Math.min(w,Math.ceil(cx+rx*1.69+1));
  const y0=Math.max(0,Math.floor(cy-ry*1.17-1));
  const y1=Math.min(h,Math.ceil(cy+ry*1.65+1));
  const edgeWidth=Math.min(rx,ry);
  const invBlur=1/((metal?.115:.193)+.47/Math.max(1,edgeWidth));
  const fine=clamp(1.24-rx*.31);
  for(let y=y0;y<y1;y++){
    const v=(y+.5-cy)/ry;
    const span=rx*Math.max(.62,1+v*.12+lean*(v*v-.37));
    for(let x=x0;x<x1;x++){
      const u=(x+.5-cx)/span-v*lean;
      const r2=u*u+v*v;
      const fill=clamp((1-r2)*edgeWidth*.51+.53);
      const i=(y*w+x)*4;
      if(fill<.002){
        const shade=clamp((1.45-(u-.22)**2-(v-.31)**2)*1.38);
        if(shade>0&&p[i+3]<88*shade) {
          p[i]=2;p[i+1]=4;p[i+2]=3;p[i+3]=88*shade;
        }
        continue;
      }
      const z=Math.sqrt(Math.max(0,1-r2));
      const normal=-u*.48-v*.88;
      const sky=clamp(.08-v*1.8-u*.47)*clamp(z*1.7);
      const curve=(u+.39)**2+(v+.56)**2;
      const spec=bell(curve*invBlur*invBlur);
      const lower=bell((r2-.58)*invBlur)*clamp(-normal*1.47-.24);
      const fresnel=clamp(1-z*2.2)*clamp(normal+.24);
      const sheen=(sky*34+spec*241+fresnel*103)*(1-fine*.49);
      const rim=lower*(126-fine*60);
      let red=16,green=22,blue=20;
      if(metal&&!glass){
        const zoom=.36+.17*z;
        const xx=clamp(Math.floor(cx+u*rx*zoom+.09*rx),0,w-1);
        const yy=clamp(Math.floor(cy+v*ry*zoom-.13*ry),0,h-1);
        const k=(yy*w+xx)*4;
        red=metal[k];green=metal[k+1];blue=metal[k+2];
      }
      const trans=.34+z*.65;
      p[i]=red*trans + .91*sheen + rim;
      p[i+1]=green*trans + sheen + rim*.99;
      p[i+2]=blue*trans + 1.08*sheen + rim*.8 + sky*9;
      p[i+3]=fill*(metal ? 230-fine*34:185);
    }
  }
}

// Damp paths prior to a pinned drop. They hold a thin film, so the edge of
// the casting bends across them much less than it does through the beads.
function rivulet(image,metal,x,y,r,phase) {
  const {width:w,data:p}=image;
  const len=Math.min(y-3,r*(2.9+phase*7.5));
  for(let row=Math.ceil(y-len);row<y;row++) {
    const f=(y-row)/len;
    const u=x+Math.sin(f*6+phase*17)*r*.14-f*r*.95;
    const extent=r*(.19+.21*(1-f)+Math.sin(f*13+phase*6)*.047);
    const left=Math.max(0,Math.floor(u-extent));
    const right=Math.min(w,Math.ceil(u+extent));
    for(let col=left;col<right;col++) {
      const h=(col+.5-u)/extent;
      if(Math.abs(h)>1.1) continue;
      const i=(row*w+col)*4;
      if(p[i+3]) continue;
      const k=(row*w+clamp(Math.round(u+h*.27*extent),0,w-1))*4;
      const l=clamp(1-f)*(.54+.44*bell((h+.58)*7));
      const reflected=67*bell((h+.71)*5);
      p[i]=metal[k]*.52+reflected;
      p[i+1]=metal[k+1]*.53+reflected*1.15;
      p[i+2]=metal[k+2]*.62+reflected*1.26;
      p[i+3]=163*l;
    }
  }
}

function clearOfType(view,x,y,r) {
  if(y+r<40) return true;
  for(const p of view.panels) {
    const dx=Math.abs(x-p.cx);
    if(dx>=p.w*.5-9+r) continue;
    if(p===view.shot) {
      return dx>p.w*.149+18+r || y+r<55 || y-r>177;
    }
    if(p===view.mid) {
      const rowDistance=Math.min(Math.abs(y-94),Math.abs(y-144));
      const bird=Math.abs(x-p.cx+p.w*.0825)<p.w*.242+31+r&&rowDistance<20+r;
      const type=Math.abs(x-p.cx-p.w*.355)<34+r&&Math.abs(y-117)<21+r;
      return !bird&&!type;
    }
    const half=p===view.score?103:p===view.round?52:86;
    if(dx<half+r && Math.abs(y-94)<31+r) return false;
    return dx>77+r || Math.abs(y-157)>21+r;
  }
  return true;
}

// Two cached stages of wetting. These are transparent except at actual beads.
export function wetCasting(view,source) {
  const {width:w,height:h}=source;
  const sx=w/view.w,sy=h/H;
  const random=seedRandom(0xf317ad);
  const fine=canvas2D(w,h);
  const coarse=canvas2D(w,h);
  const a=fine.createImageData(w,h);
  const b=coarse.createImageData(w,h);
  const occupied=new Uint8Array(w*h);
  const catches=[];
  function place(x,y,r,elongation,glass=false){
    if(x<0 || y<0 || x>=view.w || y>=H) return;
    if(!glass && !clearOfType(view,x,y,r*Math.max(1,elongation))) return;
    const u=x*sx,v=y*sy;
    if(occupied[Math.floor(v)*w+Math.floor(u)]) return;
    const rx=Math.max(.72,r*sx),ry=Math.max(.71,r*elongation*sy);
    const x0=Math.max(0,Math.floor(u-rx*1.27)),x1=Math.min(w,Math.ceil(u+rx*1.27));
    const y0=Math.max(0,Math.floor(v-ry*1.29)),y1=Math.min(h,Math.ceil(v+ry*1.29));
    for(let row=y0;row<y1;row++) occupied.fill(1,row*w+x0,row*w+x1);
    const lean=(random()-.32)*.33;
    if(r>3.27&&!glass&&y>42&&clearOfType(view,x-r*.68,y-r*3,r*3.55)) {
      rivulet(b,source.data,u,v,rx,random());
    }
    if(r>3.02&&catches.length<60) {
      catches.push({x:x-.4*r,y:y-.56*elongation*r,r,phase:x*.43+y*2.14});
    }
    bead(r<1.94?a:b,source.data,u,v,rx,ry,lean,glass);
    return true;
  }
  for(const pane of glazing(view)) {
    // Glass beads gather against the gasket and between the number drums.
    for(let i=0;i<pane.w*.19;i++) {
      const side=random()<.5?-1:1;
      if(i%4===0) {
        const col=Math.floor(random()*(pane.count-1));
        const x=pane.x+(col+1-pane.count*.5)*pane.pitch;
        place(x,70+random()*48,.77+random()*(pane.pitch===39?1.61:.76),1.23,true);
      } else {
        const x=pane.x+(random()-.5)*(pane.w-5);
        place(x,94+side*(pane.h*.5-random()*2),.64+random()**2*2.09,.9,true);
      }
    }
    place(pane.x-pane.w*.5+1.4,75.2,3.4,1.42,true);
    place(pane.x+pane.w*.5-1.8,111.6,2.61,1.14,true);
  }
  for(let i=0;i<view.w*.022;i++) {
    const p=view.panels[Math.floor(random()*view.panels.length)];
    const side=random()<.5?-1:1;
    const x=p.cx+side*(p.w*.5+random()*7-5);
    place(x,35+random()*153,1.63+random()**2*3.43,1.02+random()*.5);
  }
  for(let layer=0;layer<3;layer++) {
    const count=view.w*[.021,.113,.67][layer];
    for(let i=0;i<count;i++) {
      const x=3+random()*(view.w-6);
      const rail=random()<(layer===0?.51:.26);
      const y=rail ? 6+random()*21 : 22+random()*174;
      const r=layer===0 ? 4.23+random()**2*3.1 :
        layer===1 ? 1.8+random()**2*2.23 : .61+random()**2*1.22;
      const set=place(x,y,r,rail?.74+random()*.53:.93+random()*.61);
      if(layer<2 && set) {
        const side=random()<.5?-1:1;
        place(x+side*r*1.87,y+(random()-.5)*r*2,.61+random()*.94,1.1);
        if(r>4) place(x+side*r*1.68,y+(random()-.5)*r*2.9,.89+random()*1.26,1.03);
      }
    }
  }
  fine.putImageData(a,0,0);
  coarse.putImageData(b,0,0);
  return {fine:fine.canvas,coarse:coarse.canvas,catches};
}

function travellingBead() {
  const g=canvas2D(44,64);
  const image=g.createImageData(44,64);
  bead(image,null,22,32,14,19,.083,false);
  g.putImageData(image,0,0);
  return g.canvas;
}

function impactFrames() {
  return Array.from({length:6},(_,i)=>{
    const g=canvas2D(40,21,2);
    const u=(i+.43)/6;
    const arc=u*(1-u)*4;
    g.lineCap="round";
    g.strokeStyle="#c9e6f2cb";
    g.lineWidth=.89;
    g.beginPath();
    g.ellipse(19,16,3+9*u,.72+1.41*u,0,0,Math.PI*2);
    g.stroke();
    for(let j=0;j<5;j++) {
      const x=19+(j-2)*7.34*u;
      const y=15-(6.2+5.61*Math.sin(j*2.17)**2)*arc;
      g.strokeStyle=j%2?"#dfeef8c2":"#def7ffe1";
      g.lineWidth=1.14+(j%2)*.28;
      g.beginPath();
      g.moveTo(x,y);
      g.lineTo(x-(j-2)*.67,y+2.41*(1-u));
      g.stroke();
    }
    return g.canvas;
  });
}

function plans(view) {
  const random=seedRandom(0x2bd9451);
  const impacts=[];
  const tracks=[];
  for(let i=0;i<view.w/254;i++) {
    impacts.push({x:(i+random()*.69)*254,period:1.07+random()*1.97,phase:random()*9});
  }
  let left=0;
  const openings=view.panels.map(p=>[p.cx-p.w*.5,p.cx+p.w*.5]);
  openings.push([view.w,view.w]);
  for(const [right,next] of openings) {
    const width=right-left;
    if(width>23) {
      for(let i=0;i<(width>186?2:1);i++) {
        const radius=3.21+random()*2.18;
        tracks.push({
          x:left+width*(.15+i*.39+random()*.12), y:9+random()*16,
          drift:Math.min(width*.19,15+random()*15),length:96+random()*104,freedom:Math.min(15,width*.08),
          period:4.15+random()*3.1, phase:random()*12,radius
        });
      }
    }
    left=next;
  }
  for(const p of glazing(view)) {
    tracks.push({x:p.x+p.w*.5-3.7,y:68,drift:2.9,length:53,period:4.8+random()*2.3,
      phase:random()*14, radius:2.87,glass:true});
  }
  return {impacts,tracks,bead:travellingBead(),splash:impactFrames()};
}

function runnel(g,fromX,fromY,x,y,r,glass) {
  const m=(fromX+x)*.5;
  const h=(fromY+y)*.5;
  const glow=g.createLinearGradient(fromX,fromY,x,y);
  glow.addColorStop(0,"#08141700");
  glow.addColorStop(.41,glass?"#92abb31a":"#07111632");
  glow.addColorStop(.95,glass?"#b4dce933":"#040e0e78");
  g.fillStyle=glow;
  g.beginPath();
  g.moveTo(fromX,fromY);
  g.quadraticCurveTo(m-r*.49,h,x-r*.66,y);
  g.lineTo(x+r*.74,y);
  g.quadraticCurveTo(m+r*.08,h,fromX,fromY);
  g.fill();
  g.strokeStyle="#a7d9ed2c";
  g.lineWidth=.74;
  g.beginPath();
  g.moveTo(m-r*.36,h);
  g.quadraticCurveTo((m+x)*.5-r*.55,(h+y)*.5,x-r*.63,y);
  g.stroke();
}

// Closed-form paths make a time jump or pause deterministic without a particle
// update loop. Water hangs on a rolled edge, breaks free, then drains away.
export function rainMotion(view) {
  const plan=plans(view);
  return function move(g,time,rain,drain,wind,kick,sun,points) {
    g.save();
    g.lineCap="round";
    for(const p of plan.tracks) {
      const turn=(time+p.phase)/p.period;
      const q=turn%1;
      if(q>=.83) continue;
      const growth=clamp(q/.28);
      const slide=clamp((q-.23)/.52);
      const capillary=clamp(slide*2.85);
      const drop=.22*capillary*capillary*(3-2*capillary)+.78*clamp((slide-.37)/.63)**2;
      const start=p.x+(p.freedom||0)*Math.sin(Math.floor(turn)*3.79+p.phase);
      const x=start+drop*p.drift*(.49+.51*wind)+Math.sin(drop*9+p.phase)*1.12;
      const y=p.y+drop*p.length;
      const r=p.radius*(.48+.52*growth)*(1-.31*drop);
      const a=drain*clamp(q*14)*clamp((.83-q)*8);
      if(a<.012) continue;
      if(drop>.018) {
        const n=Math.min(drop,.32);
        const fromY=y-p.length*n;
        const fromX=start+(drop-n)*p.drift*(.49+.51*wind)+Math.sin((drop-n)*9+p.phase)*1.12;
        g.globalAlpha=a*clamp(drop*8);
        runnel(g,fromX,fromY,x,y,r,p.glass);
      }
      const len=r*(1+.37*slide+.074*kick);
      g.globalAlpha=a;
      g.drawImage(plan.bead,x-r*1.57+kick*.69,y-len*2.29,r*3.14,len*4.58);
    }
    // Only a small fraction of the droplets are ever aligned with the sun.
    if(sun>.08 && points) {
      g.fillStyle="#fff5cc";
      for(const p of points) {
        const q=Math.sin(p.phase+time*2.23);
        if(q<.93) continue;
        g.globalAlpha=(q-.93)*10.5*sun*drain;
        g.fillRect(p.x-p.r*.69,p.y-.45,p.r*1.38,.9);
        g.fillRect(p.x-.69,p.y-1,.94,2.3);
      }
    }
    for(const p of plan.impacts) {
      const age=(time+p.phase)%p.period;
      if(age>.23 || rain<.04) continue;
      const turn=Math.floor((time+p.phase)/p.period);
      const x=p.x+89*Math.cos(turn*3.88+p.phase);
      const u=age/.23;
      g.globalAlpha=rain*(1-u);
      const width=31+7*Math.sin(turn*2.18+p.phase);
      g.drawImage(plan.splash[Math.min(5,Math.floor(u*6))],x+wind*u*9-width*.5,0,width,21);
    }
    g.restore();
  };
}
