import {canvas2D,clamp,lerp,ramp,seedRandom} from "./hudCasting.js";

// These single-line dies are cut specifically for the counter. Their width is
// kept independent of system fonts to avoid any differences between browsers.
const type = {
  S:[23,"M19.75 8.9C19.6 4.9 16.5 2.7 11 2.7C6 2.7 3.6 5 3.6 8.3C3.6 12.4 7.2 13.2 11.9 14.6C17.5 16 20.3 17.5 20.3 21.4C20.3 25.3 16.7 27.45 11.4 27.45C5.5 27.45 2.6 24.5 2.6 20.3"],
  H:[24,"M2.8 0V30M21.2 0V30M3 14.6H21"],
  O:[26,"M12.9 2.65C6.1 2.65 2.77 7.3 2.77 15C2.77 23.1 6.5 27.34 12.9 27.34C19.5 27.34 23.13 23 23.13 15C23.13 7.3 19.8 2.65 12.9 2.65Z"],
  T:[23,"M0 2.8H23M11.5 3V30"],
  I:[6,"M3 0V30"],
  C:[24.5,"M21.8 10.1C21 5.55 17.8 2.66 12.65 2.66C6.37 2.66 2.8 7.35 2.8 15C2.8 23 6.37 27.34 12.65 27.34C18.1 27.34 21.1 24.33 22 19.32"],
  R:[23.4,"M2.8 30V2.8H13.2C17.3 2.8 20.15 5.05 20.15 9.8C20.15 14.1 17.1 16.6 13.2 16.6H3M12.9 16.4C20.5 16.49 19.4 21.8 20.7 29.87"],
  E:[21.8,"M21.8 2.8H2.8V27.2H21.8M3.1 14.8H19.55"],
  B:[23.5,"M2.8 2.8H12.93C17.4 2.8 19.84 5.15 19.84 8.58C19.84 12.05 17.5 14.33 13.11 14.33H2.8H13.11C18.21 14.33 20.68 16.51 20.68 20.98C20.68 25.31 18.02 27.2 13.2 27.2H2.8Z"],
  U:[24,"M2.8 0V18.81C2.8 24.75 5.75 27.24 12 27.24C18.19 27.24 21.2 24.75 21.2 18.81V0"],
  N:[24,"M2.8 30V1.8L21.2 28.25V0"],
  D:[24.6,"M2.8 2.8H11.36C18.12 2.8 21.84 6.34 21.84 14.92C21.84 23.55 17.87 27.2 11.38 27.2H2.8Z"]
};

const
  gold=[223,187,143],
  bronze=[204,157,101],
  pearl=[230,207,171],
  white=[255,232,165],
  vermilion=[207,45,18],
  dull=[37,45,30];

const density=3;
const margin=7;

function distanceMap(p,w,h) {
  const d=new Float32Array(w*h);
  for (let i=0;i<d.length;i++) {
    const a = p[i*4+3];
    d[i]=a===255 ? 1e3 : a/255;
  }
  // A short chamfer transform measures the burnished edge of the relief.
  for (let i=w+1;i<d.length-w-1;i++) {
    if (d[i]) d[i]=Math.min(d[i],d[i-1]+1,d[i-w]+1,d[i-w-1]+1.414,d[i-w+1]+1.414);
  }
  for (let i=d.length-w-2;i>=w+1;i--) {
    if (d[i]) d[i]=Math.min(d[i],d[i+1]+1,d[i+w]+1,d[i+w+1]+1.414,d[i+w-1]+1.414);
  }
  return d;
}

function relief(w,h,cut,color,etch) {
  const s=density;
  const sizeX=Math.ceil(w)+margin*2, sizeY=h+margin*2;
  const die=canvas2D(sizeX,sizeY,s,true);
  const dst=canvas2D(sizeX,sizeY,s);
  const {width,height}=die.canvas;
  const pressed=color===dull;
  const painted=color===vermilion;
  const current=color===white;
  const random=seedRandom(0x379ad08);
  die.translate(margin,margin);
  cut(die);
  const stamp = die.getImageData(0,0,width,height);
  const pix=stamp.data;
  const d=distanceMap(pix,width,height);
  const depth=pressed ? -1 : 1;
  for(let row=0;row<height;row++) {
    const y=row/s-margin;
    const ribbon = .4+.6*Math.cos(y*.24);
    for(let col=0;col<width;col++) {
      const i=row*width+col;
      if (!d[i]) continue;
      const x=col/s-margin;
      const u = d[i]/s;
      const bevel = Math.max(0,1-u/(etch ? 1.95 : 1.31));
      const nx=(d[i+2]-d[i-2])*.25;
      const ny=(d[i+width*2]-d[i-width*2])*.25;
      const normal=depth*(nx*.58+ny*.815);
      const polish=etch ? (nx*.44+ny)*clamp(1-u/7)*(pressed?7.5:23) : 0;
      const v=(.5-y/h)*.63 + ribbon*.15+.13*Math.sin(x*.101+y*.21);
      const brushed=2.6*Math.cos(y*6.4+x*.32);
      const grain=(random()-.5)*(painted?5:12)+brushed;
      const reflection=bevel*(normal>0 ? normal*143 : normal*143-21);
      const ll=(pressed ? 8 : 27)*v+(reflection+polish)*(pressed ? .41 : 1) + grain;
      const silver=painted?clamp(bevel*1.86-.18):0;
      const j=i*4;
      pix[j]=lerp(color[0],239,silver)+ll;
      pix[j+1]=lerp(color[1],165,silver)+ll;
      pix[j+2]=lerp(color[2],89,silver)+ll*1.04;
    }
  }
  die.globalCompositeOperation="source-in";
  die.fillStyle=pressed?"#ac9970":"#150f08";
  die.fillRect(-margin,-margin,sizeX,sizeY);
  if (!pressed) {
    dst.save();
    dst.shadowBlur=(etch?2.8:1.54)*s;
    dst.shadowColor=current ? "#ffa734" : "#000e";
    dst.drawImage(die.canvas,etch?1.62:2.1,etch?2.52:2.8,sizeX,sizeY);
    dst.restore();
    dst.drawImage(die.canvas,1.13,1.65,sizeX,sizeY);
    die.fillStyle="#593415";
    die.fillRect(-margin,-margin,sizeX,sizeY);
    dst.drawImage(die.canvas,.38,.65,sizeX,sizeY);
  } else {
    dst.globalAlpha=.65;
    dst.drawImage(die.canvas,.6,.96,sizeX,sizeY);
    dst.globalAlpha=1;
  }
  die.putImageData(stamp,0,0);
  if (etch) {
    die.globalCompositeOperation="source-atop";
    etch(die,pressed,painted);
  }
  dst.drawImage(die.canvas,0,0,sizeX,sizeY);
  return {canvas:dst.canvas,w:sizeX,h:sizeY};
}

function drawWord(text,aux) {
  let w=-3.55;
  const dies=[];
  for (const char of text) {
    const [width,shape]=type[char];
    dies.push([w+3.55,new Path2D(shape)]);
    w+=width+3.55;
  }
  return relief(w,30,g=>{
    g.lineWidth=5.6;
    g.lineJoin="miter";
    for(const [left,path] of dies) {
      g.save();
      g.translate(left,0);
      g.stroke(path);
      g.restore();
    }
  },aux?bronze:gold);
}

// A little left-facing hen in low relief, struck from one die. The throat, the
// long folded secondaries and the web are cut separately into the raised face.
const mallard="M.56 10.29Q1.9 8.85 5.3 8.33L7.4 7.35C9.61 2.5 12.17 1.3 15.26 1.4C20.66 1.54 22.48 6.14 22.69 10.47Q23.01 14.93 21.2 16.44C27.92 13.29 34.05 14.91 40.28 16.01C45.87 17.29 49.26 16.76 55.85 14.69L53.22 17.34L60.39 16.14Q59.59 18.41 55.48 20.38Q50.75 28.99 40.42 30.67L41.48 34.13L44.63 36.33Q44.54 38.7 40.81 39.25L35.93 41.21L33.26 40.59L34.19 39.01L32.11 38.71Q33.99 36.37 39.69 36.17L37.11 31.27C30.48 31.61 24.09 29.35 17.89 27.49C11.39 25.48 8.94 20.58 11.71 16.11L14.6 12.71Q13.26 12.58 9.17 10.35L5.05 10.85Q.94 12.04 .56 10.29Z";

function etchDuck(g,pressed,painted) {
  const amber=painted?"#67110b":"#77411a";
  const light=painted?"#ffd28d":"#fff9df";
  const fill=(shape,colour)=>{
    g.fillStyle=colour;
    g.fill(new Path2D(shape));
  };
  const stroke=(shape,width,colour)=>{
    g.lineWidth=width;
    g.lineCap="round";
    g.strokeStyle=colour;
    g.stroke(new Path2D(shape));
  };
  const carve=(shape,amount=.88,alpha=.22)=>{
    const p = new Path2D(shape);
    g.lineWidth=amount;
    g.lineCap="round";
    g.save();
    g.translate(0,.86);
    g.globalAlpha=alpha*(painted?.91:1.25);
    g.strokeStyle=light;
    g.stroke(p);
    g.restore();
    g.save();
    g.globalAlpha=alpha;
    g.strokeStyle=amber;
    g.stroke(p);
    g.restore();
  };
  if(pressed) {
    carve("M21 20Q22 26 36 26Q47 25 54 19",1,.15);
    return;
  }

  // Roll the light over the crown and breast, leaving a narrow cast shadow
  // where the raised wing overlaps the body.
  const crown=g.createRadialGradient(13.65,4.24,0,13.65,4.24,10.7);
  crown.addColorStop(0,painted?"#ffb161ae":"#fffdf4ca");
  crown.addColorStop(.54,painted?"#ff50180a":"#ffe6bf00");
  crown.addColorStop(1,painted?"#5b0b0750":"#86552248");
  fill("M8.3 8Q9 -1 14 0Q25 -1 22.05 12.2Q19.2 16.7 12 17L13.95 12.9Z",crown);
  stroke("M11.3 4.92Q13.6 1.78 17.21 3.45",.91,painted?"#fff1c7d9":"#fffdf6c9");
  carve("M12.2 17.14Q17.82 17.13 21.59 12.65",.96,.37);
  fill("M11.52 18.46Q21.51 16.88 22.78 15.86L22.02 22L26.18 27.68Q11.06 24.32 11.52 18.46",ramp(g,11.2,18,21,23,[
    [0,painted?"#ffb44b72":"#fff9e6be"],[.5,"#fffbdc00"],[1,amber+"3c"]
  ]));
  fill("M20.35 20Q33.03 26.54 54.62 18.05Q50.92 26.18 36.63 28.48C30.3 29.15 20.08 26.35 20.35 20",amber+"59");

  // A broad shoulder and two tapered cuts leave the secondaries legible
  // even when each bird spans only thirty screen pixels.
  const wing="M20.73 20.41C21.18 16.13 26.6 15.39 32.32 15.99Q47.5 19.33 54.57 17.92Q47.68 25.26 36.63 26.33C28.21 26.92 20.91 24.71 20.73 20.41Z";
  fill(wing,ramp(g,31,15.52,32,26.94,painted?[
    [0,"#ffb45a"],[.28,"#ff7433"],[.55,"#e83811"],[.86,"#c81f09"],[1,"#7f1507"]
  ]:[
    [0,"#fff7dadd"],[.27,"#fffce4ee"],[.56,"#ffe5bb7f"],[.84,"#bb834b60"],[1,"#77390d8a"]
  ]));
  carve("M20.86 20.62C21.29 24.41 29.55 26.99 36.63 26.33Q48.71 25.4 54.28 18.14",1.11,.53);
  stroke("M22.45 18.89Q25.62 15.53 36.49 17.84",1.22,painted?"#ffdaa1c7":"#fffef5e3");
  stroke("M23.45 18.12Q25.68 16.97 29.46 17.28",.77,"#fffdf0e3");
  carve("M28.36 20.94Q33.81 25.66 47.37 21.57M35.4 19.82Q41.25 22.16 50.61 19.44",.96,.4);
  stroke("M41 23.02Q47.04 22.25 50.26 20.42",.59,light+"b0");

  fill("M.45 9.27L7.18 7.56L9.32 10.52L.29 12.68Z","#e8963869");
  carve("M6.9 8.19L9.23 10.13M1.99 10.36L7.03 9.29",.77,.5);
  carve("M40.4 36.78L35.42 39.06M39.02 31.11L39.8 33.46",.82,.44);
  g.fillStyle=light;
  g.beginPath();
  g.arc(12.9,7.06,1.65,0,Math.PI*2);
  g.fill();
  g.fillStyle=painted?"#421207":"#482808";
  g.beginPath();
  g.arc(12.84,6.66,1.36,0,Math.PI*2);
  g.fill();
  g.fillStyle="#fff5d3";
  g.beginPath();
  g.arc(12.43,6.21,.43,0,Math.PI*2);
  g.fill();
}

let library;
export function dies() {
  if(library) return library;
  const bird=new Path2D(mallard);
  const ducks=[dull,pearl,white,vermilion].map(color=>relief(61,42,g=>g.fill(bird),color,etchDuck));
  const words={};
  for (const text of ["SHOT","HIT","SCORE","ROUND","BEST"]) {
    words[text]=drawWord(text,text==="ROUND"||text==="BEST");
  }
  return library={ducks,words};
}

export function centre(g,sprite,cx,cy,scale=1) {
  const width=sprite.w*scale;
  const height=sprite.h*scale;
  g.drawImage(sprite.canvas,cx-width*.5,cy-height*.5,width,height);
}
