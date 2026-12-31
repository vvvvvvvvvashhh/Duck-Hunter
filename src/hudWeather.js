import {H,canvas2D,clamp,box,ramp,seedRandom} from "./hudCasting.js";
import {glazing,wetCasting,rainMotion} from "./hudWater.js";

// Light maps are made at instrument scale once per size. Weather changes only
// blend cached plates. Movement of a bead never rebuilds a metal or optical map.
function sheet(view,k) {
  const g=canvas2D(Math.round(view.w*k),Math.round(H*k));
  g.scale(g.canvas.width/view.w,g.canvas.height/H);
  return g;
}

function pool(g,x,y,rx,ry,colour) {
  g.save();
  g.translate(x,y);
  g.scale(rx,ry);
  const l=g.createRadialGradient(0,0,0,0,0,1);
  l.addColorStop(0,colour);
  l.addColorStop(1,"#0000");
  g.fillStyle=l;
  g.fillRect(-1,-1,2,2);
  g.restore();
}

function rail(g,w,stops) {
  g.fillStyle=ramp(g,0,0,0,24,stops);
  g.fillRect(0,0,w,24);
}

function reflection(g,p,warm) {
  const left=p.x-p.w*.5;
  const right=p.x+p.w*.5;
  const y=94-p.h*.5;
  g.save();
  g.beginPath();
  g.roundRect(left,y,p.w,p.h,1.8);
  g.clip();
  const colour=warm?"#ffbf66":"#accede";
  g.fillStyle=ramp(g,left,75,right,112,[
    [0,colour+"51"],[.13,colour+"06"],[.42,colour+"13"],
    [.45,colour+"32"],[.57,colour+"24"],[.58,colour+"08"],[1,colour+"00"]
  ]);
  g.fillRect(left,y,p.w,p.h);
  g.strokeStyle=colour+"58";
  g.lineWidth=1.8;
  g.beginPath();
  g.moveTo(left,y+p.h-1);
  g.lineTo(right,y+p.h-1);
  g.stroke();
  pool(g,left+p.w*.3,y+1,p.w*.25,4,warm?"#ffe0a2ab":"#c4f0ffbb");
  g.restore();
}

function lightMaps(view,density) {
  const cold=sheet(view,density);
  const gold=sheet(view,density);
  const glint=sheet(view,density);
  const {w}=view;
  const rng=seedRandom(0xb45a1c7);

  // The little cases are varnished. They lose their warm grazing light first,
  // while the upper roll retains a narrow reflected strip of skylight.
  cold.fillStyle=ramp(cold,0,0,0,H,[
    [0,"#07152982"],[.28,"#0b1d2a5a"],[1,"#03142769"]
  ]);
  cold.fillRect(0,0,w,H);
  rail(cold,w,[[0,"#cdefff21"],[.12,"#cdefff55"],[.3,"#1f4e6906"],
    [.61,"#7ab6c819"],[.7,"#bceaff49"],[1,"#112f4800"]]);
  gold.fillStyle=ramp(gold,0,0,w,H,[
    [0,"#a2451423"],[.29,"#b3541b1d"],[.62,"#46253721"],[1,"#101f3038"]
  ]);
  gold.fillRect(0,0,w,H);
  rail(gold,w,[[0,"#fb97556c"],[.12,"#ffca6fb2"],[.22,"#fc873576"],[.38,"#6d2b0f0f"],
    [.65,"#ff97443d"],[.72,"#ffc0546b"],[1,"#9e431700"]]);
  rail(glint,w,[[0,"#dcefffa7"],[.17,"#c2ebff65"],[.33,"#aed0f003"],
    [.57,"#afd8fa0c"],[.69,"#e2f3ff68"],[1,"#acd8fc00"]]);
  pool(gold,w*.233,4,228,10,"#ffda86b0");
  pool(gold,w*.237,9,95,4,"#fff3baba");
  pool(gold,w*.86,15,177,4,"#ffad5259");
  pool(gold,w*.213,32,152,79,"#ffaf4060");
  pool(gold,w*.478,13,197,33,"#fcab4c30");

  for(const panel of view.panels) {
    const l=panel.cx-panel.w*.5;
    const r=panel.cx+panel.w*.5;
    const amount=.45+rng()*.55;
    cold.save();
    cold.globalCompositeOperation="destination-out";
    box(cold,l+9,44,panel.w-18,146,4,"#0000007c");
    pool(cold,panel.cx,117,panel.w*.52,120,"#0003");
    cold.restore();
    for(const g of [cold,gold,glint]) {
      const wash=g===gold?"#ff923d":"#b5e6fd";
      g.save();
      g.globalAlpha=amount*(g===glint?1:.83);
      pool(g,l-8,58,31,77,wash+"21");
      pool(g,r-1,142,4.5,74,wash+"56");
      pool(g,r-4,193,23,8,wash+"6a");
      pool(g,r-panel.w*.25,196,panel.w*.54,2.3,wash+"63");
      g.restore();
    }
    pool(gold,l+22,57,panel.w*.63,42,"#ffb55636");
    pool(gold,l-12,32,58,69,"#fb932c33");
    pool(gold,r,182,16,43,"#ffaf386c");
    pool(glint,r,193,11,7,"#e5faffb4");
  }
  // Only the reflective glass changes with the sky, not the light emitted by
  // the score itself. Cut a window in the environmental tint first.
  for(const p of glazing(view)) {
    for(const g of [cold,gold]) {
      g.clearRect(p.x-p.w*.5,94-p.h*.5,p.w,p.h);
      reflection(g,p,g===gold);
    }
    reflection(glint,p,false);
  }
  for(const x of [-1,0,1]) {
    const cx=view.shot.cx+x*view.shot.w*.149;
    pool(gold,cx-6,82,6,32,"#ffb65d47");
    pool(glint,cx-5,80,2.4,26,"#d7f4ff82");
  }
  return {cold:cold.canvas,gold:gold.canvas,glint:glint.canvas};
}

function pulses(g,view,shot,score,whistle) {
  if(shot>0) {
    g.globalAlpha=shot;
    const x=view.shot.cx;
    pool(g,x+8,73,111,81,"#ffb94947");
    pool(g,x-27,17,127,3.2,"#ffe3a0aa");
    pool(g,x+42,193,105,4.7,"#ff9b434a");
  }
  if(score>0) {
    g.globalAlpha=score;
    const x=view.score.cx;
    pool(g,x,122,125,23,"#ffaa3440");
    pool(g,x+17,121,89,3,"#ffe09d92");
    pool(g,x+view.score.w*.5-2,115,4.7,63,"#ffb36767");
  }
  if(whistle>=0&&whistle<.4) {
    const u=whistle/.4;
    const x=view.mid.cx+view.mid.w*.355;
    g.globalAlpha=(1-u)**2;
    pool(g,x,100,52,18,"#ffdb7b70");
    pool(g,x-28+u*113,101,17,3.4,"#fff5a5c0");
    pool(g,x,192,125,4.5,"#ffbf5c53");
  }
  g.globalAlpha=1;
}

const pulse=(age,span)=>age>=0&&age<span?(1-age/span)**2:0;

export function counterFinish(view,pw,ph,source) {
  const density=clamp(ph/H,.68,1.23);
  let maps,beads,overlay,animate;
  let lightKey=0,lastFlash=0,nextLight=0,nextWater=0;
  let before=-Infinity,flow=0,moving=false,previousWhistle=-Infinity;

  // Prepare optics alongside the first plate. Building the refraction lookup
  // on the first wet frame would stall the beginning of a shower.
  function prepare() {
    maps=lightMaps(view,density);
    beads=wetCasting(view,source);
    source=null;
    animate=rainMotion(view);
    overlay=canvas2D(pw,ph);
  }

  function mix(cold,damp,amber,shine,flash,side) {
    const g=overlay;
    g.clearRect(0,0,pw,ph);
    function coat(image,a) {
      if(a<=0) return;
      g.globalAlpha=clamp(a);
      g.drawImage(image,0,0,pw,ph);
    }
    coat(maps.cold,cold);
    coat(beads.fine,Math.sqrt(damp));
    coat(beads.coarse,clamp((damp-.08)*1.25));
    coat(maps.gold,amber);
    coat(maps.glint,shine);
    g.globalAlpha=1;
    if(flash) {
      const x=side<0?.15:.85;
      pool(g,x*pw,ph*.03,pw*.23,ph*.29,"rgba(176,226,248,"+flash*.027+")");
      pool(g,x*pw,ph*.08,pw*.11,ph*.039,"rgba(230,245,255,"+flash*.038+")");
    }
  }

  // Ignore sub-visible changes of light. An electrical flash bypasses this
  // limit. The score and the discharge still respond in their original frame.
  return function finish(out,plate,t,state,dirty,shotAt,scoreAt) {
    const w=state.weather;
    if(w&&!maps) prepare();
    const dt=t-before;
    const rain=w?.rain||0;
    const damp=clamp(Math.max(w?.wet||0,rain*.65));
    const cold=clamp((w?.overcast||0)*.59+(1-(w?.sun??1))*.5+rain*.14);
    const amber=clamp((w?.gold||0)+(w?.sunbreak||0)*.23+(w?.rainbow||0)*.045);
    const flash=Math.round((w?.flash||0)*10);
    const shine=clamp(flash*.056+(w?.sunbreak||0)*damp*.41+damp*.13);
    const key=Math.round(cold*26)+(Math.round(damp*28)<<5)+(Math.round(amber*28)<<10)+
      (Math.round(shine*25)<<15);
    const lightChanged=(key!==lightKey &&
      (t>=nextLight || dt<=0 || !key || !lightKey || flash!==lastFlash));
    if(lightChanged) {
      if(key) mix(cold,damp,amber,shine,flash,w?.flashSide??-1);
      lightKey=key;
      lastFlash=flash;
      nextLight=t+.113;
    }
    flow=dt<0||damp<.018?rain:Math.max(rain,flow-dt*.36);
    const shot=pulse(t-shotAt,.155);
    const score=pulse(t-scoreAt,.29);
    const whistle=t-(state.whistleAt??-Infinity);
    const runoff=clamp((damp-.58)*1.21);
    const wetMove=flow>.041||runoff>.03;
    const whistleMove=whistle>=0&&whistle<.4;
    const active=wetMove||whistleMove||shot>0||score>0;
    const due=active&&(t>=nextWater||dt<0||(whistleMove&&previousWhistle!==state.whistleAt));
    before=t;
    previousWhistle=state.whistleAt;
    if(!dirty&&!lightChanged&&!due&&active===moving) return;
    moving=active;
    nextWater=t+(whistleMove?1/30:rain>.055?1/16:1/10);
    out.clearRect(0,0,pw,ph);
    out.drawImage(plate,0,0);
    if(lightKey) out.drawImage(overlay.canvas,0,0);
    if(!active)return true;
    out.save();
    out.scale(pw/view.w,ph/H);
    if(wetMove) {
      const vibration=(shot>0?shot*Math.sin(109*(t-shotAt)):0)+
        (whistleMove?.47*Math.sin(68*whistle)*pulse(whistle,.4):0);
      animate(out,t,rain,clamp(Math.max(runoff,flow*1.76)),w?.squall||0,vibration,
        w?.sunbreak||0,beads.catches);
    }
    if(!state.disabled) pulses(out,view,shot,score,whistle);
    out.restore();
    return true;
  };
}
