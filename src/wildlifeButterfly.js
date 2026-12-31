import * as T from 'three';
import {random,TAU} from './math.js';
import {shell,daylight,skyShader} from './wildlifeMesh.js';

// Coordinates below are millimetres on a specimen board. The two panels
// share a pigment map, but have separate, curved and scalloped silhouettes.
function pigment(){
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=576;
  const g=canvas.getContext('2d');
  const r=random(83675);
  g.scale(6,6);
  g.fillStyle='#281b1c';g.fillRect(0,0,64,96);
  g.lineCap='round';g.lineJoin='round';
  function path(d,paint,w){
    const p=new Path2D(d);
    if(w){g.strokeStyle=paint;g.lineWidth=w;g.stroke(p)}
    else{g.fillStyle=paint;g.fill(p)}
  }
  function fleck(x,y,a,b,angle,color){
    g.beginPath();g.ellipse(x,y,a,b,angle,0,TAU);g.fillStyle=color;g.fill();
  }
  const dark='#301918',bone='#fff1c1',chalk='#fffbed',indigo='#2b1820';
  g.save();g.translate(4,35);
  const ember=g.createRadialGradient(21,-8,1,21,-8,25);
  for(const [u,c] of [[0,'#ffcf4e'],[.46,'#ff9a14'],[.83,'#e5590b'],[1,'#9d3714']])
    ember.addColorStop(u,c);
  path('M1 -4 Q17 -17 31 -22 C27 -17 33 -16 33 -13 L29 -11 Q34 -9 37 -11 Q43 -9 40 -4 Q37 3 29 4 L17 6 L1 2 Z',ember);
  path('M1 -3 Q18 -19 37 -26 C31 -22 24 -19 20 -15 Z','#f3a53b');
  path('M1 -4 Q14 -12 23 -16 Q20 -11 28 -10 L24 -8 Q18 -10 17 -7 Z','#ffc452');
  path('M10 -9 Q14 -14 19 -13 L17 -10 L20 -9 Q15 -8 10 -9 M23 -19 Q28 -21 35 -25 L32 -20 L25 -15 Z',dark);
  path('M24 -6 Q28 -8 31 -11 Q29 -7 34 -4 L30 -5 Q29 -3 25 -4 Z M12 -1 Q14 -4 18 -4 Q19 -1 15 0 Z','#682612');
  path('M9 2 Q20 0 21 -3 L25 -1 Q18 2 14 4 Z','#e95008');
  // Median cell, costa, and the branches feeding the apical marks.
  for(const d of [
    'M1 -4 Q18 -13 39 -22 M4 -4 Q20 -8 31 -16 Q40 -22 51 -27',
    'M4 -4 Q13 -4 24 -8 Q31 -10 32 -14 M20 -6 Q31 -7 47 -13',
    'M15 -5 Q24 -4 44 -5 M10 -4 Q19 -2 42 1 M4 -2 Q13 0 33 6',
    'M25 -8 Q33 -11 46 -17 M16 -5 Q13 -8 11 -9'
  ]){
    path(d,'#90341366',1.02);path(d,'#44201de6',.38);
  }
  for(const [x,y,a,b,angle] of [
    [34.3,-22.3,3.25,1.60,-.62],[37,-19.1,2.65,1.36,-.48],
    [38.8,-15.6,1.57,1.17,-.42],[42,-12.45,1.24,1.35,-.13],
    [43,-19,1.07,.62,-.24],[43.4,-24.3,2.6,1.22,-.35],
    [47.1,-26.2,1.35,.90,-.93],[38.7,-25.8,1.3,.46,-.47],
    [19.9,-15.3,2.1,.77,-.57],[25.4,-18.5,1.4,.71,-.50]
  ])fleck(x,y,a,b,angle,angle<-.54?bone:chalk);
  for(const [x,y,angle] of [[48.9,-23,1.58],[48,-19,1.82],[46.3,-15.4,1.81],
    [44.7,-10.5,1.81],[42.6,-6.8,2.11],[40.1,-2.9,2.37],[36.6,.4,2.38],[32.5,3.4,2.56]]){
    fleck(x,y,1.1,.57,angle,bone);
    fleck(x-1.73,y-.74,.88,.44,angle,'#94bbcb');
    fleck(x+.99,y+.35,.32,.18,angle,chalk);
  }
  g.restore();
  g.save();g.translate(4,57);
  const sun=g.createRadialGradient(20,13,1,20,13,22);
  for(const [u,c] of [[0,'#ffb321'],[.50,'#ff8c0e'],[.84,'#db4d09'],[1,'#853419']])
    sun.addColorStop(u,c);
  path('M1 0 Q20 -8 38 4 C39 9 35 17 27 22 C16 29 10 27 5 20 Z',sun);
  path('M3 2 Q12 11 27 7 Q22 12 25 14 Q15 8 12 17 Z','#ffca3c');
  path('M2 0 Q12 4 36 3 L38 6 Q17 9 4 2 Z','#9f35198c');
  for(const [x,y] of [[40,9],[38,14.5],[34,20.3],[29,25],[23,28],[16,30],[9,27]]){
    const a=Math.atan2(y-4,x-4);
    const vein='M3 1 Q'+(x*.56)+' '+(y*.41)+' '+x+' '+y;
    path(vein,'#a641165e',1.22);path(vein,'#502019e6',.36);
    const dx=Math.cos(a),dy=Math.sin(a),o=a+1.57;
    fleck(x-dx*7.7,y-dy*7.7,2.23,1.96,o,'#e45309');
    fleck(x-dx*7.5,y-dy*7.5,1.58,1.34,o,indigo);
    fleck(x-dx*7.1,y-dy*7.1,.55,.29,o,'#d79144');
    fleck(x-dx*3.45,y-dy*3.45,2.68,1.88,o,indigo);
    fleck(x-dx*3.1,y-dy*3.1,1.79,.95,o,'#418aae');
    fleck(x-dx*3.46,y-dy*3.46,1.29,.49,o,'#95dcf3');
    fleck(x-dx*1.16,y-dy*1.16,1.35,.39,o,bone);
  }
  path('M3 1 Q6 15 10 26 L4 23 Z','#59301f');
  g.restore();

  // Dusting of displaced scales. The mip chain integrates these at distance.
  for(let i=0;i<1550;i++){
    const x=4+51*r(),y=3+85*r(),a=.12+.40*r();
    fleck(x,y,a,a*.38,Math.atan2(y-(y<46?35:57),x),r()<.5?'#ffe8a84d':'#220e1842');
  }
  const data=g.getImageData(0,0,canvas.width,canvas.height),d=data.data;
  for(let i=0;i<d.length;i+=4){
    const k=.82+.36*r();
    d[i]*=k;d[i+1]*=k;d[i+2]*=k;
  }
  g.putImageData(data,0,0);
  const map=new T.CanvasTexture(canvas);
  map.name='Copper, cream and blue scales';
  map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=2;
  return map;
}

function wing(m,side,hind){
  const line=new T.Shape();
  if(hind){
    line.moveTo(1.3,1);
    line.bezierCurveTo(8,-4,31,-4,39,3);
    for(const c of [[43,6,40.6,10],[41.2,13,38.5,15.5],[38.1,19,34.7,21],
      [34,24.1,29.6,25.7],[27.6,28.7,23,29],[20.2,32,15.3,31],[12,31.7,9,28.3],[3.4,27.2,1.3,1]])
      line.quadraticCurveTo(...c);
  }else{
    line.moveTo(1.3,-4.2);
    line.bezierCurveTo(13,-16,35,-29,48,-31);
    line.bezierCurveTo(53,-31.8,51.3,-25.2,50.3,-21.4);
    for(const c of [[50.6,-19.4,48.4,-16.5],[48.7,-15,46.5,-12.3],[47,-11,44.8,-8],
      [44.8,-6,42,-3.1],[42,-1.8,38.7,.5],[37.3,3.1,33.5,4.1],[31,5.9,27,6.1]])
      line.quadraticCurveTo(...c);
    line.bezierCurveTo(16,7.5,6,4,1.3,-4.2);
  }
  const edge=line.getPoints(4);
  const cx=hind?18:23,cy=hind?12:-9;
  function skin(x,y){
    const ripple=.15*Math.cos(41*Math.atan2(y,x))*(x/52);
    const camber=(hind?-.21:.44)+.59*Math.sin(x*.099)+ripple-.0019*y*y;
    return m.dot(-y,camber,side*x,0xffffff,.84+.17*x/48,hind?2:1,(4+x)/64,((hind?57:35)+y)/96);
  }
  const center=skin(cx,cy);
  let last;
  for(let ring=1;ring<=5;ring++){
    const f=ring/5;
    let first;
    for(let i=0;i<edge.length;i++){
      const p=edge[i],k=skin(cx+(p.x-cx)*f,cy+(p.y-cy)*f);
      if(i===0){first=k;continue}
      if(ring===1)m.tri(center,k-1,k);
      else m.quad(last+i-1,k-1,k,last+i);
    }
    last=first;
  }
}

function anatomy(){
  const m=shell(),r=random(17851);
  const umber=0x38211d,coal=0x211a20,buff=0xdb9c57,fawn=0x94643c;
  const rows=[];
  for(let i=0;i<8;i++){
    const u=i/7,x=-21+i*2.32,h=.58+1.37*Math.sqrt(u);
    rows.push([x,-.32-.98*(1-u),h*.88,h*.79,coal,0x956138],
      [x+.49,-.31-.98*(1-u),h,h*.88,i<5?fawn:umber,buff],
      [x+1.86,-.33-.98*(1-u),h,h*.85,umber,0xc68144]);
  }
  m.body(rows,0,7,5);
  m.body([[-6,.04,.56,.75,coal],[-4.2,0,2.44,1.83,umber,fawn],
    [-1,0,2.97,2.38,0x613623,0xd09355],[2,0,2.84,2.32,umber,buff],
    [4.68,.30,2.02,1.74,coal,fawn],[5,.11,.96,.93,coal],
    [6,.37,1.96,1.77,umber],[7.58,.4,1.72,1.55,coal,buff],[8.1,.48,.31,.48,coal]],0,10);
  for(let i=0;i<55;i++){
    const x=r()*7-3.8,a=TAU*r(),y=2.84*Math.cos(a),z=2.17*Math.sin(a);
    const color=r()<.24?0xd89343:0x94512a;
    const a0=m.dot(x-.51,y*.90,z*.9,umber);
    m.dot(x+.27,y*.91,z*.94,coal);
    m.dot(x-.44-.79*r(),y*1.14,z*1.19,color);
    m.tri(a0,a0+1,a0+2);
  }
  for(const s of [-1,1]){
    const z=1.41*s;
    m.body([[5.66,.61,.44,.14,coal],[6.2,.56,1.36,1.08,coal],
      [7.36,.51,1.35,.94,0x3b2520],[8.25,.46,.27,.28,coal]],z,8);
    m.body([[6.9,1.33,.17,.04,buff],[7.24,1.38,.33,.3,0xfff4d3],[7.46,1.38,.04,.05,buff]],z*1.54,5);
    m.stalk([[6.88,1.65,s,.18],[10.1,4.3,s*1.9,.16],[16.1,7.1,s*4.74,.14],
      [20,7.51,s*6.21,.18],[21.6,7.46,s*6.81,.42,coal],[22.65,7.2,s*7.22,.35,buff],
      [22.9,7.02,s*7.28,.04,buff]],coal,5,4);
    for(let i=0;i<3;i++){
      const x=(i-1)*3.16;
      m.stalk([[x,-1.1,s*1.55,.43,umber],[x*1.39,-2.58,s*3.28,.34,buff],
        [x*2.38+1.3,-5.71,s*4.84,.24],[x*2.7+2.22,-7.24,s*4.67,.17],
        [x*2.69+3.79,-7.59,s*4.21,.09]],coal,4,3);
    }
    wing(m,s,true);wing(m,s,false);
  }
  const proboscis=[];
  for(let i=0;i<=18;i++){
    const u=i/18;
    proboscis.push([7.23+5.99*u*(2-u),-1-7.96*u,0,.281-.129*u]);
  }
  m.stalk(proboscis,coal,4,6,true);
  return m.geometry();
}

export function createButterfly(sky=daylight()){
  const motion=new T.Vector4(),map=pigment();
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,
    uniforms:{...sky,motion:{value:motion},pigment:{value:map}},
    vertexShader:/* glsl */`
      attribute vec3 part;
      uniform vec4 motion;
      varying vec3 tone,pos,detail;
      varying float underside;
      void main(){
        vec3 p=position;
        float phase=motion.x,base=motion.y,arc=motion.z,rest=motion.w;
        float kind=part.x;
        underside=0.;
        if(kind==1.||kind==2.){
          float side=sign(p.z),len=abs(p.z)-1.3,span=len/50.;
          float hind=kind-1.,fold=phase-.29*span-.115*hind;
          float f=sin(fold);
          float angle=base+arc*(f+.076*cos(2.*fold)+.077)+.033*span-.041*hind;
          // The leading veins change direction first. The softer trailing
          // edge follows, with a small delay increasing towards the tips.
          float bend=arc*cos(fold);
          float camber=p.y+bend*(.056*p.x-2.3*sin(3.14159*span));
          float sa=sin(angle),ca=cos(angle);
          p.z=side*(1.3+ca*len-sa*camber);
          p.y=1.19+sa*len+ca*camber;
          p.x+=len*(.059*bend+.054*arc*f);
          vec3 normal=mat3(modelViewMatrix)*vec3(0.,ca,-side*sa);
          underside=1.-smoothstep(-.07,.07,normalize(normal).z);
        }else if(kind==3.){
          float foot=smoothstep(1.3,7.5,-p.y);
          float w=foot*(1.-rest);
          p.x-=w*4.19;p.y+=w*3.;p.z*=1.-.52*w;
          float stepAlong=max(0.,sin(.226*phase+.376*p.x+sign(p.z)));
          p.y+=rest*foot*.47*stepAlong*stepAlong;
        }else if(kind==4.){
          float reach=max(0.,p.x-7.)/16.;
          p.y+=reach*(.78*sin(phase*.21+.31*p.z)+.7*arc*sin(phase-.49));
          p.z+=reach*.41*sin(phase*.14+sign(p.z));
        }else if(kind==5.){
          p.y+=(-.46+arc*1.44*cos(phase-.41))*smoothstep(3.,20.,-p.x);
        }else if(kind==6.){
          // A spiral beneath the palps uncoils when the legs touch down.
          float u=part.y;
          vec3 spine=vec3(7.23+5.99*u*(2.-u),-1.-7.96*u,0.);
          float a=1.571-7.92*u;
          vec3 coil=vec3(7.23,-2.57,0.)+(1.57-1.13*u)*vec3(cos(a),sin(a),0.);
          vec3 sip=vec3(.44*sin(.151*phase),.25*cos(.23*phase),.73*sin(.194*phase));
          p+=mix(coil-spine,sip*u*u,rest);
        }
        tone=color;
        detail=part;
        pos=mat3(modelMatrix)*p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:/* glsl */`
      varying vec3 tone,pos,detail;
      varying float underside;
      uniform sampler2D pigment;
      ${skyShader}
      void main(){
        vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
        vec3 sun=wildSun();
        float incidence=dot(n,sun);
        float spec=max(0.,dot(n,normalize(sun+vec3(0.,0.,1.))));
        vec3 c=tone;
        if(detail.x>.5&&detail.x<2.5){
          vec3 scales=texture2D(pigment,detail.yz).rgb;
          scales*=mix(vec3(1.),vec3(.95,.89,.73),underside);
          float transmit=(.75+.21*light.z)*max(0.,-incidence);
          c*=scales*(.67+.71*max(0.,incidence)+transmit)*vec3(1.11,1.,.84);
          c+=vec3(.21,.18,.12)*pow(spec,23.)*sqrt(scales)*light.x;
          // The low sun catches the scales as the wings roll edge-on.
          float grazing=pow(1.-abs(n.z),3.);
          c+=vec3(.56,.24,.07)*grazing*light.z*sqrt(scales);
        }else{
          c*=.39+.94*max(0.,incidence);
          c+=vec3(.14,.098,.067)*pow(spec,16.);
        }
        gl_FragColor=vec4(wildTone(c),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(anatomy(),material);
  mesh.name='Painted lady';
  mesh.scale.setScalar(.00116);
  return {mesh,motion};
}
