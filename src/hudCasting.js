// Wild Reed field counter. Coordinates are in 1/200ths of the instrument height.
// Only the casting is a per-pixel pass, and it runs once on a change of size.
export const H = 200;
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const lerp = (a,b,t) => a+(b-a)*t;

export function canvas2D(w, h, scale = 1, readback = false) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const g = c.getContext("2d", {willReadFrequently: readback});
  g.scale(scale, scale);
  return g;
}

export function ramp(g, x1, y1, x2, y2, stops) {
  const paint = g.createLinearGradient(x1, y1, x2, y2);
  for (const [t,c] of stops) paint.addColorStop(t,c);
  return paint;
}

export function box(g, x, y, w, h, r, paint) {
  g.fillStyle = paint;
  g.beginPath();
  g.roundRect(x,y,w,h,r);
  g.fill();
}

export function seedRandom(seed) {
  let a = seed;
  return () => {
    a ^= a << 13;
    a ^= a >>> 17;
    a ^= a << 5;
    return (a >>> 0) / 4294967296;
  };
}

// Keep a little breathing room around the three main instruments. On a wide
// display the outer ends of the casting can take two mechanical totalisers.
export function layout(width) {
  const w = clamp(width,1280,8000);
  const wide = w >= 2500;
  const exp = clamp((w-2000)/2000);
  const mid = {cx:w*.5, w:676+142*exp};
  const edge = (w-mid.w)*.5;
  const shot = {w:266+62*exp};
  const score = {w:288+64*exp-22*clamp((1460-w)/180)};
  const round = wide ? {w:218+46*exp, aux:true} : null;
  const best = wide ? {w:274+46*exp, aux:true} : null;
  const left = (edge-shot.w-(round?.w || 0))/(wide ? 3 : 2);
  const right = (edge-score.w-(best?.w || 0))/(wide ? 3 : 2);
  shot.cx = edge-left*(wide?1:1.064)-shot.w*.5;
  score.cx = w-edge+right*(wide?1:.948)+score.w*.5;
  if (wide) {
    round.cx = left+round.w*.5;
    best.cx = w-right-best.w*.5;
  }
  const panels = [round,shot,mid,score,best].filter(Boolean);
  return {w,shot,score,mid,round,best,panels,left,right};
}

const hash = new Float32Array(256*256);
{
  const random = seedRandom(0x1d2211);
  for (let i=0; i<hash.length; i++) hash[i] = random()-.5;
}

function noise(x,y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x-i, v = y-j;
  const a = (i & 255) + ((j & 255)<<8);
  const b = ((i+1) & 255) + ((j & 255)<<8);
  const n = hash[a], m = hash[b];
  return (n+(m-n)*u)*(1-v) + (hash[(a+256)&65535]*(1-u)+hash[(b+256)&65535]*u)*v;
}

function lobe(t, width) {
  const v = t/width;
  return 1/(1+v*v);
}

function renderMetal(view, density, capture) {
  // The relief is formed by a rolled edge and five possible recessed pressings.
  // Evaluate the closest pressing separately on each column of pixels.
  const {w,panels} = view;
  const cx = canvas2D(Math.round(w*density), Math.round(H*density));
  const {width,height} = cx.canvas;
  const image = cx.createImageData(width,height);
  const out = image.data;
  const random = seedRandom(0x153c201a);
  const columns = new Float32Array(width*9);
  const firstRib = view.shot.cx+view.shot.w*.5+Math.min(42,view.left*.38);
  const middleRib = view.mid.cx+view.mid.w*.5+Math.min(82,view.right*.46);
  const lastRib = view.score.cx+view.score.w*.5+Math.min(106,view.right*.58);
  let i = 0;
  for (let ix=0;ix<width;ix++) {
    const x = (ix+.5)*w/width;
    const k = ix*9;
    const p = panels[i], q = panels[i+1];
    if (q && x > (p.cx+p.w*.5+q.cx-q.w*.5)*.5) i++;
    const panel = panels[i];
    columns[k] = Math.abs(x-panel.cx)-panel.w*.5+13;
    columns[k+1] = x<panel.cx ? -.56 : .56;
    columns[k+2] = panel.aux ? .87 : 1;
    columns[k+3] = noise(x*.007,118.2)*.57 + noise(x*.035,84)*.23;
    columns[k+4] = noise(x*.004,10.5)*1.15 + noise(x*.026,28)*.43 + .8*lobe(x-w*.235,98);
    columns[k+5] = noise(x*.036,3)*.43 + noise(x*.006,78)*.83;
    columns[k+6] = .23*lobe(x-w*.55,130) + .6*lobe(x-w*.064,34) + .6*lobe(x-w*.24,38);
    columns[k+7] = clamp((17.58-(x-panel.cx+panel.w*.5))/3.3);
    columns[k+8] = (lobe(x-firstRib,26)+.71*lobe(x-middleRib,31)+.78*lobe(x-lastRib,30))
      *clamp(view.left/100);
  }

  for (let iy=0; iy<height; iy++) {
    const y = (iy+.5)*H/height;
    const ry = Math.abs(y-117)-69;
    const sy = y < 117 ? -.83 : .83;
    const ledgeLight = lobe(y-21,38);
    const overhang = clamp((52.4-y)/3.3);
    const lowLight = .24+.91*ledgeLight;
    for (let ix=0; ix<width; ix++) {
      const x = (ix+.5)*w/width;
      const k = ix*9;
      const j = (iy*width+ix)*4;
      const coarse = noise(x*.012+2.7, y*.011+37);
      const cloudy = noise(x*.033+82+coarse, y*.028+96+coarse);
      const smudge = noise(x*.119+cloudy+53, y*.122+97);
      const pit = noise(x*.421, y*.436+8);
      const grain = random()-.5;
      const fine = random()-.5;
      const flakes = clamp((pit*.43 + grain*.86 + .5*fine - .34)*3.6);
      const scuff = coarse+cloudy*.5 + smudge*.33 + pit*.19 + grain*.13;
      const ridges = smudge*.33 + pit*.42 + grain*.24;
      const variation = columns[k+3];
      let r,g,b;

      if (y < 29.4) {
        // A pair of tight highlights on the rounded top rail. Irregular warm
        // reflections along its length break up the two bands of polished metal.
        const t = y + columns[k+5] + ridges*.72;
        const light = columns[k+4]+.1*cloudy+.22*smudge+.39*ridges;
        const gold = clamp(light*1.12+.1);
        const sky = lobe(t-2.48,1.56);
        const line = lobe(t-16.3,1.29);
        const lip = sky*(121+56*light+grain*34);
        const edge = line*(139+smudge*84+grain*37+light*44);
        const darkness = clamp((23-t)*.2);
        const v = 22 + darkness*(6.2+4*ledgeLight+10*light) + scuff*11 + grain*11;
        const dust = flakes*(14+sunny(scuff)*32);
        r = v*(.76-.17*darkness) + lip*(1.02+gold*.28) + edge*(1.17+.17*gold) + 6*gold*darkness + dust;
        g = v + lip + edge*.90 + dust;
        b = v*(.79-.17*darkness) + lip*(.93-gold*.16) + edge*.47 + dust*.74;
        if (t<.35) {
          r*=.56;
          g*=.56;
          b*=.56;
        }
        out[j+3]=255*clamp(t+1.02);
      } else {
        const rx = columns[k];
        let d, facing;
        if (rx>0 && ry>0) {
          const len = Math.sqrt(rx*rx+ry*ry);
          d = len-13;
          facing = (rx*columns[k+1]+ry*sy)/len;
        } else {
          d = Math.max(rx,ry)-13;
          facing = rx>ry ? columns[k+1] : sy;
        }
        d += ridges*.71 + .32*cloudy + .24*smudge;
        const light = Math.max(0,facing);
        const grainLight = pit*10 + grain*11 + 6*fine;
        const grit = flakes*(12+Math.max(0,scuff+.34)*31);
        if (d < -7.7) {
          // Satin olive enamel in the wells, with shadow from the thick gasket.
          const depth = -d-7.7;
          const shadowing = (1-.09*clamp(1-depth/13.4))*(1-.39*overhang)*(1-.37*columns[k+7]);
          const edge = (.08+light*1.33)*lobe(depth-1,1.3);
          const haze = clamp(scuff*1.89-.42);
          const bloom = (11+haze*10)*haze + 8*lobe(depth,17);
          const v = (66+variation*10 + grainLight*.77 + scuff*10 + smudge*4
                    + bloom + grit*.77) * shadowing * columns[k+2];
          const shine = edge*(46+grain*37+pit*19);
          r = .82*v+shine*1.08;
          g = v+shine;
          b = .68*v+shine*.82;
        } else if (d < 6) {
          // Heavy steel lip, narrow black gasket, rubbed high points.
          const cut = clamp((d+5.38)/1.97);
          const edge = lobe(d+1.44,1.75);
          const rim = lobe(d-3.8,3);
          const leak = (.104+1.09*light)*(1.08+scuff*.53+grain*.37);
          const glint = (edge*122 + rim*44)*leak + 12*lobe(d+2.37,.58);
          const base = (17.5+scuff*8+variation*4+grainLight*.84 + grit*1.03);
          const corner = Math.max(0,(facing-.85)*6.6) * lobe(d-.84,3.1)*(1.02+variation*1.72+smudge*.47);
          const v = lerp(1+32*light+grainLight*.39,base+glint+corner*107,cut);
          // Rolled brass between the steel and the seal. Scuffs run through
          // the wire so it catches the same light as the shoulder around it.
          const rub = 2 + 6*clamp(.31+scuff);
          const wire = lobe(d+4.53,1.07)*(110+light*56+variation*74+grain*30+scuff*41);
          r = .91*v + rub*cut + wire*1.22;
          g = v + wire*.86;
          b = .76*v+corner*40 + wire*.4;
        } else {
          // Matte black-green crackle paint with clustered pores, rubbed patches,
          // and grazing sunlight reflecting in the highest flakes.
          const age = columns[k+6] + variation + ledgeLight*.33;
          const wear = sunny(scuff*.73+age*.51+grain*.19-.13)*lowLight;
          const abrasion = clamp(1-(d-6)/12);
          const brightness = light*abrasion;
          const tarnish = clamp(scuff+age-.05);
          const v = 21.6 + variation*7 + scuff*10 + grainLight*.93 + ledgeLight*5
            + (age*3.1+wear*14)*(1.3-y*.0053) + 32*brightness;
          const dust = (19+23*tarnish*lowLight+49*wear+28*abrasion)*flakes + wear*pit*12;
          const reflection = wear*8+brightness*9;
          const bare = clamp((columns[k+8] + coarse*.24 + cloudy*.26 + ridges*.34 - .39)*2.96);
          const rub = bare*clamp((132-y)/67+cloudy*.6+smudge*.21) *
            (23+smudge*20+grain*21+flakes*29);
          const soft = clamp((y-29.5)*.18);
          r = lerp(18,.73*v + dust*1.05 + tarnish*4 + reflection + rub*1.12,soft);
          g = lerp(24,v + dust + reflection*.7 + rub,soft);
          b = lerp(19,.81*v + dust*.76 - tarnish*3 + rub*.55,soft);
        }
        out[j+3]=255;
      }
      out[j]=r;
      out[j+1]=g;
      out[j+2]=b;
    }
  }
  cx.putImageData(image,0,0);
  // Reuse the CPU-side casting for droplet optics. Never read back the GPU.
  capture?.(image);
  return cx.canvas;
}

function sunny(x) {
  return clamp((x-.19)*2.97);
}

function stud(g,x,y,angle) {
  g.save();
  g.translate(x,y);
  const ring=(r,paint)=>{
    g.beginPath();
    g.arc(0,0,r,0,Math.PI*2);
    g.fillStyle=paint;
    g.fill();
  };
  ring(16.9,ramp(g,-7,-12,5,15,[[0,"#0006"],[.52,"#0000"],[1,"#ac985433"]]));
  ring(15,ramp(g,-9,-13,9,13,[[0,"#050906"],[.42,"#111514"],[.78,"#594a2b"],[1,"#ecd09a"]]));
  ring(13,"#060805");
  ring(11,ramp(g,-6,-9,6,9,[[0,"#ffedb3"],[.12,"#ddb76e"],[.52,"#826039"],[1,"#38260e"]]));
  ring(9.6,ramp(g,-8,-9,7,8,[[0,"#f8d18a"],[.38,"#997442"],[.78,"#634925"],[1,"#af894f"]]));
  g.rotate(angle);
  box(g,-9,-.65,18,3.6,1,"#958861");
  box(g,-9,-1.5,18,3.4,1,"#080908");
  box(g,-9,-1.5,18,.8,.3,"#010101");
  const rng=seedRandom(angle<0 ? 0x713b3f : 0x93f75);
  for(let i=0;i<183;i++) {
    const a=rng()*Math.PI*2;
    const distance=i<76?rng()*10:12.3+3.2*rng();
    const rx=Math.cos(a)*distance;
    const ry=Math.sin(a)*distance;
    if(distance<9 && Math.abs(ry)<1.4) continue;
    g.fillStyle=rng()<.33?"#ffe6ad64":"#090e08a3";
    g.fillRect(rx,ry,rng()*1.42,.31+rng()*.72);
  }
  g.fillStyle="#e5c985ae";
  g.fillRect(-5.26,1.88,4.87,.8);
  g.fillRect(6.22,-2.17,1.66,1.13);
  g.restore();
}

function wearEdges(g,view) {
  const rng=seedRandom(0x96c18ae1);
  g.save();
  g.lineCap="round";
  // Scratches follow the machined shoulders. Flecks of the exposed substrate
  // catch the light irregularly along the return rather than across the face.
  for (const p of view.panels) {
    for(let k=0;k<2;k++) {
      const len=k?142:p.w-28;
      g.save();
      g.translate(p.cx+p.w*.5-(k?1.37:14),k?47:197.6);
      g.rotate(k?Math.PI*.5:Math.PI);
      for(let i=0;i<len*.19;i++) {
        const x=rng()*len,y=rng()*5-2.5;
        const length=.6+rng()**3*5;
        const f=rng();
        g.lineWidth=.28+rng()*.75;
        g.strokeStyle=f<.65?"#1a140c85":"#fff2c49e";
        g.beginPath();
        g.moveTo(x,y);
        g.lineTo(x+length*.43,y-.12);
        g.lineTo(x+length,y+rng()*.7-.35);
        g.stroke();
      }
      g.restore();
    }
    for(let i=0;i<p.w*.02;i++) {
      const x=p.cx+(p.w-70)*(rng()-.5), y=55+rng()*127;
      g.strokeStyle=rng()<.56?"#120f071a":"#f3deb828";
      g.lineWidth=.33+rng()*.57;
      g.beginPath();
      g.moveTo(x,y);
      g.quadraticCurveTo(x+5,y+1,x+7+rng()*16,y+rng()*3-1);
      g.stroke();
    }
  }
  g.restore();
}

export function drawCasting(g,view,density,capture) {
  const metal = renderMetal(view,clamp(density,.76,1.42),capture);
  g.drawImage(metal,0,0,view.w,H);
  wearEdges(g,view);
  if (view.left>96 && view.right>96) {
    const edge = Math.min(view.left,view.right);
    const offset = Math.min(91,edge*.44);
    stud(g,offset,117,-.48);
    stud(g,view.w-offset,117,.74);
  }
}
