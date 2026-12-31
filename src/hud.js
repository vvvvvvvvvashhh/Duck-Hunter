import {H,canvas2D,clamp,layout,drawCasting} from "./hudCasting.js";
import {dies,centre} from "./hudRelief.js";
import {parts,glassFrame,glassReflection} from "./hudParts.js";
import {counterFinish} from "./hudWeather.js";

const dialY=94;
const glassW=204;
const glassH=56;
const lampPitch=39;
const capacity=3;
const slots=12;

function cartridgeCentre(panel,i) {
  return panel.cx+(i-1)*panel.w*.149;
}

function makeBackplate(view,pw,ph,capture) {
  const {w,shot,score,mid,round,best} = view;
  const {words}=dies();
  const {empty}=parts();
  const g=canvas2D(pw,ph);
  g.scale(pw/w,ph/H);
  g.imageSmoothingQuality="high";
  drawCasting(g,view,ph/H,capture);
  centre(g,words.SHOT,shot.cx,159);
  centre(g,words.HIT,mid.cx+mid.w*.355,117);
  centre(g,words.SCORE,score.cx,157);
  glassFrame(g,score.cx,dialY,glassW,glassH);
  if(round) {
    centre(g,words.ROUND,round.cx,157,.89);
    centre(g,words.BEST,best.cx,157,.89);
    glassFrame(g,round.cx,dialY,3*34,54);
    glassFrame(g,best.cx,dialY,5*34,54);
  }
  for(let i=0;i<capacity;i++) {
    g.drawImage(empty,cartridgeCentre(shot,i)-19,52,38,94);
  }
  return g.canvas;
}

function drawReels(g,panel,n,count,from=n,age=1) {
  const text=String(Math.max(0,Math.min(Math.trunc(n),10**count-1))).padStart(count,"0");
  const left=panel.cx-count*17;
  const {reels}=parts();
  // Each drum has its own mechanical take-up. Even when a single shot
  // changes four digits, the count settles from right to left.
  const prior=age<.33?String(Math.min(10**count-1,from)).padStart(count,"0"):text;
  for(let i=0;i<count;i++) {
    const x=left+i*34,y=dialY-27;
    if(prior[i]===text[i]){
      g.drawImage(reels[+text[i]],x,y,34,54);
      continue;
    }
    const u=clamp((age-(count-1-i)*.016)/.223);
    const travel=54*(u*u*(3-2*u)+.067*Math.sin(3*Math.PI*u)*u);
    g.save();
    g.beginPath();g.rect(x,y,34,54);g.clip();
    g.drawImage(reels[+prior[i]],x,y-travel,34,54);
    g.drawImage(reels[+text[i]],x,y+54-travel,34,54);
    g.restore();
  }
  glassReflection(g,panel.cx,dialY,34*count,54);
}

function drawDisplay(g,view,score,glow,dim) {
  const {seven,flash}=parts();
  const cx=view.score.cx;
  const text=String(clamp(Math.trunc(score),0,99999)).padStart(5," ");
  g.save();
  for(let i=0;i<5;i++) {
    const leading=text[i]===" ";
    const digit=leading ? 0 : +text[i];
    const x=cx+(i-2)*lampPitch-23;
    g.globalAlpha=(dim ? .68 : 1)*(leading ? .57 : 1);
    g.drawImage(seven[digit],x,dialY-32,46,64);
    if(glow>0 && !leading && !dim) {
      g.globalAlpha=glow;
      g.drawImage(flash[digit],x,dialY-32,46,64);
    }
  }
  g.restore();
  glassReflection(g,cx,dialY,glassW,glassH);
}

function drawCartridge(g,panel,i,loaded,age) {
  const x=cartridgeCentre(panel,i);
  let inset=0;
  if(loaded && age<.18) {
    if(age<0) return;
    const amount=age/.18;
    inset=78*(1-amount)**3-2.25*Math.sin(amount*Math.PI);
  } else if(!loaded) {
    if(age>=.16) return;
    const progress=age/.16;
    inset=78*progress*progress-7*Math.sin(Math.PI*progress);
  }
  g.save();
  if(inset!==0) {
    g.beginPath();
    g.moveTo(x-17,50);
    g.lineTo(x+17,50);
    g.lineTo(x+17,130);
    g.bezierCurveTo(x+11,138,x-11,138,x-17,130);
    g.closePath();
    g.clip();
  }
  g.drawImage(parts().bullets[i],x-19,52+inset,38,94);
  g.restore();
}

function drawBird(g,panel,i,state,age,disabled) {
  const x=panel.cx+((i%6)*.0964-.3235)*panel.w;
  const y=i<6?94:144;
  let icon=dies().ducks[state+1];
  let size=1+clamp((panel.w-676)*.00057,0,.083);
  const lit=state===1&&!disabled;
  const pulse=state===2&&!disabled?clamp(1-age/.38):0;
  if(lit||pulse) {
    const light=g.createRadialGradient(x,y+1,4,x,y+1,35);
    light.addColorStop(0,lit?"#ffc2459b":"#ff7426a0");
    light.addColorStop(.62,lit?"#ff9c2840":"#ff742652");
    light.addColorStop(1,"#ff932000");
    g.save();
    if(!lit) g.globalAlpha=pulse;
    g.fillStyle=light;
    g.fillRect(x-35,y-34,70,70);
    g.restore();
    size+=pulse*.08;
  }
  if(pulse>0&&age<.232){
    // A pivoted enamel marker turns on its horizontal axle.
    const u=clamp(age/.232),a=u*u*(3-2*u);
    const tilt=Math.cos(a*Math.PI);
    if(tilt>0)icon=dies().ducks[2];
    g.save();
    g.translate(x,y-pulse*1.4);
    g.scale(1,Math.max(.092,Math.abs(tilt)));
    centre(g,icon,0,0,size);
    g.restore();
  }else centre(g,icon,x,y-pulse*2,size);
}

/**
 * Hardware overlay. resize() takes CSS pixels. update() accepts the live hunt.
 * Keep counters on the instance so that a game may mutate its results in place.
 */
export function createHUD(canvas,lang) {
  const bonus=document.getElementById('bonus'),roundLabel=document.getElementById('hudRound');
  const put=(el,value)=>{if(el.textContent!==value)el.textContent=value};
  const tip=document.getElementById('readplate');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let updates=0,composites=0,baked=0,previousBest=0,current,hover=-1;
  function caption(h){
    const {t}=lang;
    put(roundLabel,lang.round(h.round));
    canvas.setAttribute('aria-label',[t.reload,t.ammo+' '+h.ammo+' / 3',
      t.stats[1]+' '+h.hitCount+' / 12',t.stats[0]+' '+lang.number(h.score)].join(' · '));
    indicated=null;
    if(hover>=0)inspect(hover);
  }
  let indicated=null;
  function inspect(f){
    hover=f;
    if(!view||!current||f<0){tip.hidden=true;indicated=null;return}
    let panel=view.shot;
    const {t,number}=lang;
    const h=current;
    for(const p of view.panels)if(Math.abs(p.cx-view.w*f)<Math.abs(panel.cx-view.w*f))panel=p;
    if(indicated===panel)return;
    indicated=panel;
    const s=panel===view.shot?(h.reload?t.loading:t.ammo+'  '+h.ammo+' / 3')+'  ·  '+t.reload+'  R':
      panel===view.mid?t.stats[1]+'  '+h.hitCount+' / 12':
      panel===view.round?lang.round(h.round):
      panel===view.best?t.stats[2]+'  '+number(h.best):t.stats[0]+'  '+number(h.score);
    put(tip,s);
    const margin=Math.min(.48,(s.length*4.5+32)/innerWidth);
    tip.style.left=100*clamp(panel.cx/view.w,margin,1-margin)+'%';
    tip.hidden=false;
  }
  canvas.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')inspect(e.clientX/innerWidth)});
  canvas.addEventListener('pointerleave',()=>inspect(-1));
  canvas.addEventListener('blur',()=>inspect(-1));
  function hit(h,x,y){
    const dir=y<.145?1:-1;
    bonus.hidden=false;
    bonus.style.left=Math.max(48,Math.min(innerWidth-48,Math.round(innerWidth*x)))+'px';
    bonus.style.top=Math.round(innerHeight*y)+dir*39+'px';
    put(bonus,'+'+lang.number(h.lastPoints));
    bonus.classList.toggle('down',dir===1);
  }

  const out=canvas.getContext("2d");
  const result=new Int8Array(slots);
  const birdAt=new Float64Array(slots).fill(-Infinity);
  const shotAt=new Float64Array(capacity).fill(-Infinity);
  let view,back,g,finish;
  let scoreAt=-Infinity;
  let dischargeAt=-Infinity;
  let now=-Infinity;
  let prevAmmo=-1,prevScore=-1,prevRound=-1,prevBest=-1;
  let prevMode,prevDisabled;
  let moving=false;

  function resize(w,h,dpr=1) {
    if(!(w>0 && h>0 && dpr>0)) return;
    const pw=Math.max(1,Math.round(w*dpr));
    const ph=Math.max(1,Math.round(h*dpr));
    if(back && pw===canvas.width && ph===canvas.height) return;
    canvas.width=pw;
    canvas.height=ph;
    view=layout(pw*H/ph);
    baked++;
    g=canvas2D(pw,ph);
    back=makeBackplate(view,pw,ph,image=>{finish=counterFinish(view,pw,ph,image)});
    g.imageSmoothingQuality="high";
    prevAmmo=-1;
  }

  function update(state,change=false) {
    if(!back)return;
    const t=state.t;
    current=state;
    if(change||prevAmmo<0)caption(state);
    // Whole plate and instruments are cached independently. For static
    // numbers the finish alone can be affected by a passing rain shower.
    if(!change&&!moving&&prevAmmo>=0){
      if(finish(out,g.canvas,t,state,false,dischargeAt,scoreAt))composites++;
      return;
    }
    const {ammo,score,round,best,mode,disabled,results}=state;
    const advance=t>now;
    const openingShot=mode==="play" && prevMode==="demo" && prevAmmo===capacity && ammo<capacity;
    const clear=prevAmmo<0 || now>t || round!==prevRound || (mode!==prevMode && mode==="demo") ||
      (mode==="play" && (prevMode==="demo" || prevMode==="end"));
    now=t;
    if(clear) {
      scoreAt=-Infinity;
      dischargeAt=-Infinity;
      birdAt.fill(-Infinity);
      shotAt.fill(-Infinity);
    }
    // Starting on the opening bird can also fire at it in that very frame.
    if(!clear || openingShot) {
      if(score>prevScore){scoreAt=t;previousBest=prevBest}
      if(ammo<prevAmmo) {
        dischargeAt=t;
        for(let i=ammo;i<prevAmmo;i++) shotAt[i]=t;
      } else if(ammo>prevAmmo) {
        // Each round on the drum arrives on the same ammo event as its sound.
        for(let i=prevAmmo;i<ammo;i++) shotAt[i]=t+.07*(i-prevAmmo);
      }
    }
    let dirty=clear||(moving&&advance)||ammo!==prevAmmo||score!==prevScore||best!==prevBest||
      mode!==prevMode||disabled!==prevDisabled;
    for(let i=0;i<slots;i++) {
      if(result[i]!==results[i]) {
        result[i]=results[i];
        birdAt[i]=clear&&!openingShot?-Infinity:t;
        dirty=true;
      }
    }
    if(!dirty){
      if(finish(out,g.canvas,t,state,false,dischargeAt,scoreAt))composites++;
      return;
    }
    updates++;
    prevAmmo=ammo;
    prevScore=score;
    prevRound=round;
    prevBest=best;
    prevMode=mode;
    prevDisabled=disabled;
    if(reduce.matches){scoreAt=dischargeAt=-Infinity;birdAt.fill(-Infinity);shotAt.fill(-Infinity)}
    const glow=clamp(1-(t-scoreAt)/.34)**2;
    moving=glow>0;
    g.setTransform(1,0,0,1,0,0);
    g.clearRect(0,0,canvas.width,canvas.height);
    g.drawImage(back,0,0,canvas.width,canvas.height);
    g.setTransform(canvas.width/view.w,0,0,canvas.height/H,0,0);
    for(let i=0;i<capacity;i++) {
      const age=t-shotAt[i];
      if(age<.18) moving=true;
      drawCartridge(g,view.shot,i,ammo>i,age);
    }
    for(let i=0;i<slots;i++) {
      const age=t-birdAt[i];
      if(age<.38 && result[i]===2) moving=true;
      drawBird(g,view.mid,i,result[i],age,disabled);
    }
    drawDisplay(g,view,score,glow,disabled);
    if(view.round) {
      drawReels(g,view.round,round,3);
      drawReels(g,view.best,best,5,previousBest,t-scoreAt);
    }
    finish(out,g.canvas,t,state,true,dischargeAt,scoreAt);composites++;
  }

  return {resize,update,hit,inspect,get updates(){return updates},get composites(){return composites},get baked(){return baked}};
}
