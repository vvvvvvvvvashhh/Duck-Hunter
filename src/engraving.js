// A print of a primary feather. Two asymmetric vanes, interrupted barbs,
// a tapering rachis and a few loose filaments. The SVG is stamped once.
export function engrave(){
  let seed=937;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const xy=(x,y)=>x.toFixed(1)+' '+y.toFixed(1);
  const spine=t=>76-25*t-t*t*38;
  let fine='',bold='';
  for(const side of [-1,1]){
    const cuts=side===1?[.28,.526,.56,.68]:[.235,.332,.384,.726,.8];
    for(let i=0;i<106;i++){
      const t=.146+.84*i/106;
      const x=8+101*t,y=spine(t),r=random();
      const trench=cuts.reduce((k,c)=>Math.min(k,.26+.74*Math.min(1,Math.abs(t-c)*71)),1);
      const u=Math.sin((t-.126)*Math.PI/.875);
      const width=side===1?11.4:16;
      const fluff=Math.min(1,(t-.145)*8);
      const reach=width*(.15+.85*Math.pow(u,.54))*(.93+.07*r)*trench*(.65+.35*fluff);
      const end=Math.min(.998,t+(.04+.11*u)*(.8+.2*r));
      const shift=(spine(t)-spine(end))*.54;
      const ex=8+101*end+side*shift*trench,ey=spine(end)+side*reach;
      const q=xy(x+(ex-x)*.42+4*(1-fluff),y-(y-ey)*.38+side*4.5);
      const barb='M'+xy(x,y+side*.83)+'Q'+q+' '+xy(ex,ey);
      if(random()>.36)fine+=barb;
      else bold+=barb;
    }
  }
  document.getElementById('quill').innerHTML='<path opacity=".73" stroke-width=".7" d="'+fine+'"/><path stroke-width="1.04" d="'+bold+'"/><path fill="currentColor" stroke="none" d="M5 77Q57 65 109 13Q59 65 5 79Z"/>';
  // The loading screen shares a single reusable print of wind-blown barley.
  let stems='',leaves='',hairs='';
  for(let i=0;i<25;i++){
    const x=i*24+random()*17;
    const h=51+(62+random()*153)*Math.pow(1-x/610,.75);
    const d=26+random()*99;
    const px=a=>x+d*(a*.27+a*a*.73),py=a=>300-h*a;
    stems+='M'+xy(x,300)+'Q'+xy(x+.14*d,300-h*.5)+' '+xy(px(1),py(1));
    for(let j=0;j<3;j++){
      const a=.02+j*.16+random()*.06,side=random()>.45?1:-1;
      const l=43+68*random(),xx=px(a),yy=py(a);
      leaves+='M'+xy(xx,yy)+'q'+xy(side*11,-l*.38)+' '+xy(side*l*.81,-l*.49)+'Q'+xy(xx+side*11,yy-l*.41)+' '+xy(xx,yy)+'Z';
    }
    for(let j=0;j<9;j++){
      const w=.932-j*.068,sg=j%2===0?1:-1;
      const a=.704+j*.033,dx=(.58*d/h+sg*.33)*w,dy=(-1+.39*sg*d/h)*w;
      const xi=px(a),yi=py(a);
      leaves+='M'+xy(xi,yi)+'q'+xy(dx*13-6,dy*11)+' '+xy(dx*19,dy*21)+'Q'+xy(xi+dx*9+5,yi+dy*9)+' '+xy(xi,yi)+'Z';
      hairs+='M'+xy(xi,yi)+'l'+xy(dx*37,dy*37);
    }
  }
  document.getElementById('grain').innerHTML='<path d="'+stems+'" fill="none" stroke="currentColor" stroke-width="1.32"/><path d="'+leaves+'" fill="currentColor"/><path d="'+hairs+'" fill="none" stroke="currentColor" stroke-width=".74"/>';
}
