import {canvas2D,box,ramp,seedRandom} from "./hudCasting.js";

function paint(g,shape,fill) {
  g.fillStyle=fill;
  g.fill(new Path2D(shape));
}

function stroke(g,shape,width,color) {
  g.strokeStyle=color;
  g.lineWidth=width;
  g.stroke(new Path2D(shape));
}

const nose="M-9 28C-8.39 21.92 -6.18 6.78 -3.79 2.22Q-.46 -1.35 3.02 1.9C5.9 5.2 8.82 21.2 9 28";
const cartridgeShape=nose+"L9.97 29.5V66L8.2 68.3V69.65L10.29 70.6V72.22C8.92 76.6 -8.92 76.6 -10.29 72.22V70.6L-8.2 69.65V68.3L-9.97 66V29.5Z";
const jacket=nose+"C8 33 -8 33 -9 28Z";
const caseShape="M-9.97 29.5C-8.4 33.2 8.4 33.2 9.97 29.5V66C8.25 71.34 -8.25 71.34 -9.97 66Z";

// The same reflection turns with the rounded tip, then runs straight down the
// cylindrical case. The lower edge of a tool mark catches the sky.
function turnedLine(g,y,r,cut,shine,width) {
  g.save();
  g.translate(0,y);
  g.scale(r/10,1);
  const arc="M-10 0C-8.5 4.52 8.5 4.52 10 0";
  stroke(g,arc,width,cut);
  g.translate(0,width*.92);
  stroke(g,arc,width*.76,shine);
  g.restore();
}

function copper(g,variant) {
  g.save();
  g.clip(new Path2D(jacket));
  g.fillStyle=ramp(g,-9,24,9,26.6,[
    [0,"#79351c"],[.062,"#f78d53"],[.14,"#c65029"],[.24,"#ed7041"],
    [.32,"#ff9460"],[.38,"#fc7943"],[.48,"#de4d25"],[.63,"#a82f1b"],
    [.79,"#47100c"],[.88,"#38110c"],[.95,"#763222"],[1,"#bc7351"]
  ]);
  g.fillRect(-10,0,20,33);
  // The dark environment band and a much narrower bounced light on the right.
  paint(g,"M1.6 1Q5 6 6.65 28L4.26 31Q5.2 17 1.6 1","#3b08086b");
  paint(g,"M3.37 2Q7.32 14 9.28 29L7.93 29Q7.16 12 3.37 2","#ffd7ad70");
  const glint=g.createRadialGradient(-2.8,5.5,0,-2.8,5.5,11.6);
  glint.addColorStop(0,"#fff5dfff");
  glint.addColorStop(.25,"#ffc384b6");
  glint.addColorStop(.58,"#f3885733");
  glint.addColorStop(1,"#f0814b00");
  g.fillStyle=glint;
  g.fillRect(-10,0,20,18);
  g.save();
  g.translate((variant-1)*.32,(variant-1)*-.24);
  paint(g,"M-.1 1.32C-4.25 1.46 -5.79 13.81 -6.73 25L-4.35 25Q-4.21 7.69 -.1 1.32",ramp(g,0,2,0,25,[
    [0,"#fffddd"],[.25,"#fff0c3ed"],[.57,"#ffc08eac"],[1,"#ffae6c28"]
  ]));
  stroke(g,"M-1.4 2.6Q-3.27 3.9 -4.73 12.5",.98,"#fffce4ed");
  stroke(g,"M-5.23 16.35L-5.87 22.12",.56,"#ffdea6b3");
  g.restore();
  g.fillStyle=ramp(g,0,0,0,31,[
    [0,"#fffddbc9"],[.095,"#ffcb8f11"],[.61,"#4e0f0000"],
    [.74,"#6c220d14"],[.92,"#320e0661"],[1,"#170a0399"]
  ]);
  g.fillRect(-10,0,20,33);
  stroke(g,"M-5.1 6.3C-3.3 -1 .86 -1 3.7 3.86",1.1,"#ffe8bfd4");
  turnedLine(g,22.88,8.65,"#521509b3","#ffae66a8",.8);
  turnedLine(g,24.65,8.8,"#52150988","#ffa25c76",.55);
  g.restore();
}

function brass(g,rng,variant) {
  g.save();
  g.clip(new Path2D(caseShape));
  const n=(variant-1)*.014;
  g.fillStyle=ramp(g,-10,0,10,0,[
    [0,"#713817"],[.054,"#f4ba70"],[.108,"#ac622c"],[.173,"#713218"],
    [.225+n,"#c2793a"],[.28+n,"#f4af57"],[.327+n,"#ffe199"],[.37+n,"#f8bc68"],
    [.46,"#cf8136"],[.54,"#b0652d"],[.64,"#763915"],[.72,"#442110"],
    [.798,"#2f1508"],[.863,"#5a2a10"],[.936,"#be7430"],[.966,"#dda457"],[1,"#492814"]
  ]);
  g.fillRect(-10,29,20,42);
  g.fillStyle=ramp(g,0,29,0,69,[
    [0,"#2e0e04ca"],[.084,"#4d16057e"],[.16,"#ffd58842"],[.46,"#b7651405"],
    [.71,"#57200b24"],[.87,"#3615044f"],[1,"#ffba626c"]
  ]);
  g.fillRect(-10,29,20,42);
  // Hairline draw marks along the length of the sleeve and two turned rings.
  for(let i=0;i<60;i++) {
    const x=rng()*19-9.5, y=30+rng()*39;
    g.fillStyle=rng()>.5?"#ffe8b441":"#44130639";
    g.fillRect(x,y,.12+rng()*.26,.5+rng()*5.2);
  }
  turnedLine(g,32.39,10,"#51261383","#fff3c08c",.71);
  turnedLine(g,62.37,10,"#2f1206a2","#ffd07795",.86);
  turnedLine(g,64.07,10,"#3d16069b","#ffd07750",.4);
  g.restore();
}

function cartridge(empty,variant=0) {
  const g=canvas2D(38,94,3);
  g.translate(19,8);
  const across=(stops)=>ramp(g,-10,0,10,0,stops);
  if(empty) {
    g.save();
    g.translate(.67,.84);
    paint(g,cartridgeShape,"#c8b87c91");
    g.restore();
    paint(g,cartridgeShape,across([
      [0,"#0d100b"],[.16,"#161b12"],[.6,"#1c2419"],[.9,"#2b3222"],[1,"#313a25"]
    ]));
    g.save();
    g.clip(new Path2D(cartridgeShape));
    g.shadowColor="#000";
    g.shadowBlur=9;
    g.shadowOffsetX=4;
    g.shadowOffsetY=7;
    stroke(g,cartridgeShape,1.36,"#0a0b09");
    g.restore();
    return g.canvas;
  }
  const rng=seedRandom(0x31bdb11+variant*1577);
  g.save();
  g.shadowColor="#060400e6";
  g.shadowOffsetX=6;
  g.shadowOffsetY=10;
  g.shadowBlur=9;
  paint(g,cartridgeShape,"#321607");
  g.restore();

  copper(g,variant);
  paint(g,"M-8.98 65.1C-7 69.36 7 69.36 8.98 65.1V71C7.63 74.28 -7.63 74.28 -8.98 71Z",across([
    [0,"#4d1d09"],[.2,"#9c4c19"],[.29,"#f49f52"],[.56,"#5e1e09"],[.89,"#210d06"],[1,"#754021"]
  ]));
  brass(g,rng,variant);
  const flash=across([
    [0,"#6a2b0d"],[.07,"#ffce7b"],[.22,"#ffe796"],[.29,"#fffdd4"],
    [.5,"#fbaa48"],[.72,"#a9591e"],[.85,"#582508"],[.96,"#dda958"],[1,"#5b2408"]
  ]);
  stroke(g,"M-9.93 30C-7.99 34.64 7.99 34.64 9.93 30",1.4,"#371306d4");
  paint(g,"M-8.97 27.75C-7.39 32.29 7.39 32.29 8.97 27.75L10 29.35C8.67 33.82 -8.67 33.82 -10 29.35Z",flash);
  stroke(g,"M-8.97 27.75C-7.39 32.29 7.39 32.29 8.97 27.75",.84,"#ffecaebb");
  stroke(g,"M-9.5 65.9C-7.6 70.5 7.6 70.5 9.5 65.9",1.17,flash);
  paint(g,"M-8.35 69.11C-6.85 72.36 6.85 72.36 8.35 69.11L10.29 70.6V72.22C8.92 76.6 -8.92 76.6 -10.29 72.22V70.6Z",flash);
  stroke(g,"M-9.6 71.96C-6.39 74.88 4.81 75.45 8.2 73.11",.83,"#fff2b9c5");
  return g.canvas;
}

const segments=[
  "M2.08 0H27.92L23.54 4.22H6.46Z",
  "M29.7 .5V20.81L27.54 22.9L25.36 20.81V4.78Z",
  "M29.7 47.5V27.19L27.54 25.1L25.36 27.19V43.22Z",
  "M2.08 48H27.92L23.54 43.78H6.46Z",
  "M.3 47.5V27.19L2.46 25.1L4.64 27.19V43.22Z",
  "M.3 .5V20.81L2.46 22.9L4.64 20.81V4.78Z",
  "M5.2 21.97H24.8L26.73 24L24.8 26.03H5.2L3.27 24Z"
];

function sevenSegment(n,bright,faces) {
  const g=canvas2D(46,64,3);
  g.translate(8,8);
  const active=[63,6,91,79,102,109,125,7,127,111][n];
  const trace=new Path2D();
  for(let j=0;j<faces.length;j++) {
    if(active & (1<<j)) trace.addPath(faces[j]);
    else {
      g.fillStyle="#272b20";
      g.fill(faces[j]);
      g.strokeStyle="#070905ac";
      g.lineWidth=.61;
      g.stroke(faces[j]);
    }
  }
  // Bake a single halo around the lit segments, then give each bar a hot
  // centre with an amber falloff across its short dimension.
  g.shadowColor=bright?"#ff9916f2":"#ff811c99";
  g.shadowBlur=bright?16:10;
  g.fillStyle=bright?"#ffcf69":"#f99b37";
  g.fill(trace);
  g.shadowBlur=0;
  g.shadowColor="transparent";
  g.strokeStyle=bright?"#ffcd77":"#ff932ac7";
  g.lineWidth=bright?.7:.44;
  g.lineJoin="round";
  g.stroke(trace);
  const colours=bright?[
    [0,"#ffbf51"],[.22,"#fff9ba"],[.51,"#fffef2"],[.84,"#fffac8"],[1,"#ffbd5e"]
  ]:[
    [0,"#ffae4a"],[.22,"#ffdf83"],[.46,"#fff1b7"],[.72,"#ffd282"],[1,"#f08923"]
  ];
  const right=ramp(g,25.36,0,29.7,0,colours);
  const left=ramp(g,.3,0,4.64,0,colours);
  const bands=[ramp(g,0,0,0,4.22,colours),right,right,
    ramp(g,0,43.78,0,48,colours),left,left,ramp(g,0,21.97,0,26.03,colours)];
  for(let j=0;j<faces.length;j++) {
    if(!(active & (1<<j))) continue;
    g.fillStyle=bands[j];
    g.fill(faces[j]);
  }
  return g.canvas;
}

// On the landscape casting, the quieter round and record gauges use
// blackened, independently rotating number drums behind protective glass.
const numbers=[
  "M10 2C4 2 2.4 6 2.4 15S4 28 10 28S17.6 24 17.6 15S16 2 10 2Z",
  "M3.65 7Q8.38 5.8 10.66 1.62V28M4.3 28H17.25",
  "M2.43 9C2.43 4.84 5.14 2 10.08 2C15.06 2 17.35 4.77 17.35 8.11C17.35 14.73 3.11 18.28 2.54 28H17.77",
  "M2.58 7.83Q3.4 2 10 2C14.3 2 17.04 4.66 17.04 8.17S14.34 14.25 9.76 14.25H6.68H10Q17.54 14.25 17.54 20.75Q17.54 28 9.72 28Q3.33 28 2.12 21.88",
  "M14.69 30V2H13.54L2.15 19.61H19",
  "M17.3 2H4.04L3.33 14Q6.63 12 10.43 12C15.18 12 17.7 14.83 17.7 19.75Q17.7 28 9.92 28Q3.76 28 2.18 22.36",
  "M16.6 6.87Q15.04 2 10.83 2Q2.49 2 2.49 16C2.49 25 5.03 28 10.19 28C15.37 28 17.68 24 17.68 19.76C17.68 15.39 15.06 12.07 10.42 12.07C6.57 12.07 3.77 14 2.92 19.38",
  "M1.95 2H18L17.97 3.07C11.86 12.32 8.54 19.17 7.66 30",
  "M10 2Q3.05 2 3.05 8.2Q3.05 14.18 10 14.18Q17.33 14.18 17.33 8.2Q17.33 2 10 2ZM10 14.18Q2.32 14.18 2.32 21Q2.32 28 10 28Q17.68 28 17.68 21Q17.68 14.18 10 14.18Z",
  "M3.46 23.13Q4.96 28 9.17 28Q17.51 28 17.51 14C17.51 5 15.03 2 9.81 2C4.63 2 2.32 6 2.32 10.24C2.32 14.61 4.94 17.93 9.58 17.93C13.43 17.93 16.23 16 17.08 10.62"
];

function roller(n) {
  const g=canvas2D(34,54,3);
  box(g,1,0,32,54,.9,ramp(g,0,0,0,54,[
    [0,"#020302"],[.095,"#0c0e0a"],[.19,"#1f2118"],[.36,"#3b3e31"],
    [.48,"#303226"],[.68,"#191b15"],[.87,"#0c0e0a"],[1,"#010201"]
  ]));
  box(g,1,0,32,54,.9,ramp(g,1,0,33,0,[
    [0,"#000e"],[.024,"#fff2c357"],[.053,"#fff3b719"],[.094,"#0001"],
    [.13,"#0000"],[.86,"#0000"],[.936,"#0004"],[.965,"#f1d29629"],[1,"#000c"]
  ]));
  // Specular strip on the metal flange. It follows the same radius as the drum.
  box(g,1.5,4,1,44,.45,ramp(g,0,4,0,48,[
    [0,"#f0e4c200"],[.33,"#fff6c874"],[.55,"#fae4ab2a"],[1,"#c8995700"]
  ]));
  g.lineJoin="round";
  g.translate(7,12);
  stroke(g,numbers[n],5.22,"#040503ef");
  g.translate(-.6,-.54);
  stroke(g,numbers[n],4,ramp(g,0,0,0,30,[
    [0,"#a68252"],[.19,"#ecd19d"],[.38,"#fff0c5"],
    [.57,"#f3d6a5"],[.76,"#cfab74"],[1,"#96713e"]
  ]));
  stroke(g,numbers[n],4.4,ramp(g,0,0,0,30,[
    [0,"#ffe3b643"],[.48,"#ffe2a60c"],[1,"#d59a5330"]
  ]));
  return g.canvas;
}

export function glassFrame(g,x,y,w,h) {
  x-=w*.5;
  y-=h*.5;
  box(g,x-3,y-3,w+6,h+6,3.4,ramp(g,x,y,x+8,y+h,[
    [0,"#16180d"],[.34,"#373c24"],[.7,"#797247"],[.94,"#c4b97c"],[1,"#8e8158"]
  ]));
  box(g,x-1.5,y-1.5,w+3,h+3,2.5,"#070802");
  box(g,x,y,w,h,1.7,ramp(g,x,y,x,y+h,[
    [0,"#030604"],[.19,"#0d120e"],[.61,"#141711"],[.89,"#11160f"],[1,"#0a0e08"]
  ]));
}

const panes=new Map();
function makePane(w,h) {
  const g=canvas2D(w,h,2);
  g.beginPath();
  g.roundRect(0,0,w,h,1.7);
  g.clip();
  // A curved sky reflection is brightest at the lip and clears the middle
  // of the display. Weather on the outside of the glass is drawn separately.
  g.fillStyle=ramp(g,0,0,w*.78,h*.48,[
    [0,"#e1faff2a"],[.15,"#f2fbff19"],[.27,"#fff9e317"],
    [.28,"#fff7ec08"],[.56,"#d3eae90a"],[1,"#c3ede800"]
  ]);
  g.beginPath();
  g.moveTo(0,0);
  g.lineTo(w,0);
  g.lineTo(w,h*.18);
  g.bezierCurveTo(w*.73,h*.41,w*.28,h*.24,0,h*.46);
  g.closePath();
  g.fill();
  g.fillStyle=ramp(g,0,0,0,h,[
    [0,"#010302c4"],[.052,"#0004"],[.135,"#0000"],[.85,"#0000"],
    [.947,"#05040036"],[.97,"#0908035a"],[1,"#ebe2bd50"]
  ]);
  g.fillRect(0,0,w,h);
  g.fillStyle=ramp(g,0,0,w,0,[
    [0,"#000a"],[.042,"#0000"],[.97,"#0000"],[1,"#0009"]
  ]);
  g.fillRect(0,0,w,h);
  g.fillStyle=ramp(g,2,0,w,0,[
    [0,"#dbfbff2c"],[.14,"#f3ffff8f"],[.31,"#e3f1ee52"],
    [.55,"#d0e9d909"],[.84,"#cce1d500"],[1,"#dae7da30"]
  ]);
  g.beginPath();
  g.moveTo(2,h*.18);
  g.quadraticCurveTo(1.45,1.25,5,1.25);
  g.quadraticCurveTo(w*.52,.22,w-2,1.83);
  g.lineTo(w-2,2.43);
  g.quadraticCurveTo(w*.56,1.62,6,3.05);
  g.quadraticCurveTo(2.92,3.28,2,h*.18);
  g.fill();
  box(g,w*.28,h-2,w*.7,1.24,.6,ramp(g,w*.28,0,w*.98,0,[
    [0,"#fbebbf00"],[.72,"#e6e4cd52"],[1,"#c3e2d91b"]
  ]));
  return g.canvas;
}

export function glassReflection(g,x,y,w,h) {
  if(!panes.has(w)) panes.set(w,makePane(w,h));
  g.drawImage(panes.get(w),x-w*.5,y-h*.5,w,h);
}

let pieces;
export function parts() {
  if(!pieces) {
    const faces=segments.map(shape=>new Path2D(shape));
    pieces={
      bullets:Array.from({length:3},(_,n)=>cartridge(false,n)),
      empty:cartridge(true),
      seven:Array.from({length:10},(_,n)=>sevenSegment(n,false,faces)),
      flash:Array.from({length:10},(_,n)=>sevenSegment(n,true,faces)),
      reels:Array.from({length:10},(_,n)=>roller(n))
    };
  }
  return pieces;
}
