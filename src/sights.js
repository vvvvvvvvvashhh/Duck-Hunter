// Use the browser cursor plane so the sight can move even while the GPU
// is busy rendering the field. Match the paths of the keyboard/touch SVG.
export function mouseSights(svg){
  const ring=Array.from(svg.querySelectorAll('.metal path'),p=>new Path2D(p.getAttribute('d')));
  const cache=new Map();
  return (aim,height)=>{
    const size=Math.min(68,Math.max(52,Math.round(.0515*height)));
    const key=size*2+aim;
    if(cache.has(key))return cache.get(key);
    const hot=aim?13:Math.ceil(size/2)+3;
    const art=document.createElement('canvas');
    art.width=art.height=hot*2+1;
    const ctx=art.getContext('2d');
    if(!ctx)return 'crosshair';
    // An odd-sized bitmap places the ink centre at the hot pixel centre.
    ctx.translate(hot+.5,hot+.5);
    ctx.scale(size/52,size/52);
    ctx.translate(-26,-26);
    if(!aim){
      ctx.lineCap='round';ctx.strokeStyle='#071009';ctx.lineWidth=3.55;
      for(const part of ring)ctx.stroke(part);
      ctx.strokeStyle='#fffef0';ctx.lineWidth=1.72;
      for(const part of ring)ctx.stroke(part);
      ctx.beginPath();ctx.arc(26,26,2.1,0,Math.PI*2);
      ctx.fillStyle='#ff7422';ctx.fill();
      ctx.lineWidth=3.15;ctx.strokeStyle='#090f0c';ctx.stroke();
      ctx.lineWidth=1.15;ctx.strokeStyle='#fffef0';ctx.stroke();
      ctx.fill();
    }else{
      // The bright centre stays on the exact hit pixel. Diffusion fades
      // continuously to alpha zero, without a hard edge or a white rim.
      const beam=ctx.createRadialGradient(26,26,0,26,26,9.6);
      for(const [r,c] of [[0,'#edffcb'],[.095,'#baff70'],[.18,'#43ff30'],[.255,'#12f629f7'],
        [.34,'#00b824b5'],[.47,'#00c72765'],[.68,'#1aff3029'],[1,'#00ff2400']])beam.addColorStop(r,c);
      ctx.fillStyle=beam;ctx.fillRect(16,16,20,20);
    }
    const out=art.cloneNode(),shade=out.getContext('2d');
    if(!shade)return 'crosshair';
    if(!aim)shade.filter='drop-shadow(0px .7px .62px #0c1913) drop-shadow(0px .8px 1.45px #101b14c7)';
    shade.drawImage(art,0,0);
    const value='url("'+out.toDataURL()+'") '+hot+' '+hot+', crosshair';
    cache.set(key,value);
    return value;
  };
}
