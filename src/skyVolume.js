import * as T from 'three';
import {random} from './math.js';
import {rainSheet} from './skyStorm.js';

// A repeatable cellular volume. Red contains squared-distance billows, the
// other channels decorrelate the displacement of neighbouring condensations.
function billows(){
  const n=64,bytes=new Uint8Array(n*n*n*4),r=random(70765);
  for(let i=0;i<bytes.length;i+=4){
    bytes[i+1]=r()*256;bytes[i+2]=r()*256;bytes[i+3]=r()*256;
  }
  for(let k=0;k<n;k+=8)for(let j=0;j<n;j+=8)for(let i=0;i<n;i+=8){
    const x=i+8*r(),y=j+8*r(),z=k+8*r();
    for(let w=Math.floor(z)-8;w<=z+9;w++){
      const dz=(z-w)*(z-w);
      for(let v=Math.floor(y)-8;v<=y+9;v++){
        const dy=dz+(y-v)*(y-v);
        if(dy>77)continue;
        const base=((w&63)*n+(v&63))*n;
        for(let u=Math.floor(x)-8;u<=x+9;u++){
          const d=dy+(x-u)*(x-u);
          const at=(base+(u&63))*4;
          const value=255-3.34*d;
          if(value>bytes[at])bytes[at]=value;
        }
      }
    }
  }
  const tex=new T.Data3DTexture(bytes,n,n,n);
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
  tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// Detached wisps have air beneath them and cast their own shadows.
// The live sunlight pass traces the same shape and cellular volume.
const DEPTH=92;
function thermals(renderer){
  const gl=renderer.getContext();
  const W=Math.min(1152,gl.getParameter(gl.MAX_3D_TEXTURE_SIZE)),H=96,D=DEPTH;
  const cells=new Uint8Array(W*H*D),r=random(12591);
  const slice=W*H;
  // Conservative near and far bounds for each cone of view. The top
  // of a rising lobe occupies a much shorter depth range than its foot.
  // Include every possible displacement and the filter footprint.
  const conesX=576,conesY=72,range=new Uint8Array(2*conesX*conesY);
  for(let i=0;i<range.length;i+=2)range[i]=255;
  function enclose(x,y,z,rx,ry,rz){
    const start=Math.max(-.152,z-rz-.032),end=Math.min(.152,z+rz+.032);
    const lo=1+(232/118)*start,hi=1+(232/118)*end;
    const l=x-rx-.048,r=x+rx+.056;
    const left=Math.max(0,Math.floor((.5+Math.min(l/lo,l/hi,l)/2.48)*conesX));
    const right=Math.min(conesX-1,Math.ceil((.5+Math.max(r/lo,r/hi,r)/2.48)*conesX));
    const low=Math.max(0,Math.floor((y-ry-.032)/hi*conesY/.264));
    const high=Math.min(conesY-1,Math.ceil((y+ry+.059)/lo*conesY/.264));
    const a=Math.floor((.152+start)*255/.304),b=Math.ceil((.152+end)*255/.304);
    for(let j=low;j<=high;j++){
      const row=2*j*conesX;
      for(let i=row+2*left;i<=row+2*right;i+=2){
        if(a<range[i])range[i]=a;
        if(b>range[i+1])range[i+1]=b;
      }
    }
  }
  // x, y and z are in units of the distance to the cloud bank.
  function puff(x,y,z,rx,ry,rz,strength){
    enclose(x,y,z,rx,ry,rz);
    const cx=(x/2.48+.5)*W,cy=y*H/.216,cz=(z/.28+.5)*D;
    const sx=rx*W/2.48,sy=ry*H/.216,sz=rz*D/.28;
    const left=Math.max(0,Math.floor(cx-sx)),right=Math.min(W-1,Math.ceil(cx+sx));
    const front=Math.max(0,Math.floor(cz-sz)),back=Math.min(D-1,Math.ceil(cz+sz));
    for(let k=front;k<=back;k++){
      const d=1-((k+.5-cz)/sz)**2;
      if(d<0)continue;
      const h=Math.sqrt(d)*sy;
      const low=Math.max(0,Math.floor(cy-h)),high=Math.min(H-1,Math.ceil(cy+h));
      for(let j=low;j<=high;j++){
        const f=d-((j+.5-cy)/sy)**2;
        if(f<=0)continue;
        const w=Math.sqrt(f)*sx,row=k*slice+j*W;
        const a=Math.max(left,Math.floor(cx-w)),b=Math.min(right,Math.ceil(cx+w));
        for(let i=a;i<=b;i++){
          const v=255*strength*(f-((i+.5-cx)/sx)**2);
          if(v>cells[row+i])cells[row+i]=v;
        }
      }
    }
  }
  // A shared condensation level under a deep convective tower. Sections
  // overlap in depth: the near, ascending columns occlude the brighter
  // back wall and cut shadows across its broad, nearly horizontal base.
  function tower(x,y,z,rx,ry,rz,strength=1){
    puff(x,y,z,rx,ry,rz,strength);
    // Follow the curved surface, with the largest daughter lobes high up.
    // Their centres lie inside the parent. They cannot float off as flecks.
    for(let i=0;i<18;i++){
      const lat=.08+1.27*r(),azimuth=r()*2*Math.PI;
      const d=Math.cos(lat),s=Math.sin(lat),a=Math.cos(azimuth),b=Math.sin(azimuth);
      const radius=Math.min(rx,ry)*(.21+.208*r());
      const lift=.73+.19*r();
      const ox=x+rx*lift*d*a,oy=y+ry*lift*s,oz=z+rz*lift*d*b;
      puff(ox,oy,oz,radius*1.06,radius,radius*.91,.93*strength);
      if(i%3!==0)continue;
      for(let j=0;j<4;j++){
        const u=r()*2*Math.PI,h=radius*(.32+.29*r());
        puff(ox+.69*radius*Math.cos(u),oy+radius*(.26+.44*r()),oz+.75*radius*Math.sin(u),h,h*.94,h,.83*strength);
      }
    }
  }
  // The day opens along the edge of a field of cumuli. A bank climbs
  // behind the tree, with an oblique break across the valley. Its distant
  // neighbour is much lower and seen through the whole depth of the air.
  // Coordinates are in a single volume. The viewer is at z = -118/232.
  //
  // Windward wall. Light from behind the tree reaches the top of each
  // ascending column but the broad, overlapping footprints cut it off
  // from the underneath. The road of clear sky opens towards +x.
  puff(-.263,.058,.079,.095,.021,.043,.82);
  tower(-.302,.074,.065,.073,.043,.041,.89);
  tower(-.265,.094,.061,.054,.041,.047);
  tower(-.227,.084,.069,.046,.036,.038);
  tower(-.231,.067,.043,.057,.035,.042);
  tower(-.184,.069,.047,.047,.026,.035);
  tower(-.161,.063,.061,.045,.021,.031,.77);
  // Crown in the rear wall. A dip in the wall leaves space for the
  // rising sunlit face. Smaller lobes lean away from the older towers.
  puff(-.068,.061,.034,.096,.027,.063,.96);
  tower(-.124,.081,.023,.041,.039,.043);
  tower(-.095,.099,.058,.053,.046,.046);
  tower(-.078,.132,.052,.039,.048,.044);
  tower(-.036,.119,.039,.033,.035,.036);
  tower(-.078,.105,.011,.049,.044,.046);
  tower(-.027,.098,.039,.032,.033,.042);
  tower(-.005,.079,.041,.019,.021,.033);
  // Three separate rises in front of the main wall. Leave hollows
  // between them so raised lobes cast into, and across, one another.
  tower(-.116,.073,-.023,.034,.037,.042);
  tower(-.089,.071,-.041,.041,.034,.046);
  tower(-.061,.091,-.027,.033,.037,.036);
  tower(-.039,.063,-.051,.038,.024,.038);
  tower(-.007,.056,-.038,.024,.016,.027,.86);
  tower(.005,.061,-.006,.014,.014,.027,.71);
  // Streamers along the base, some carried out of the wall by shear.
  // Keep a visible column of bright air beneath the cloud.
  for(let i=0;i<56;i++){
    const x=-.143+.181*r(),w=.008+.027*r();
    const base=.043+.0026*Math.sin(43.*x)+.0026*Math.cos(81.*x);
    puff(x,base+.014*r(),-.046-.034*r(),w,w*(.11+.21*r()),w,.29+.43*r());
  }
  // Beyond the break: isolated, more distant cells which have just
  // reached condensation. They are lower, smaller and more diffuse.
  tower(.061,.049,.093,.017,.012,.024,.67);
  tower(.107,.052,.111,.019,.019,.019,.82);
  tower(.128,.052,.094,.023,.016,.018,.79);
  tower(.153,.048,.101,.023,.011,.019,.73);
  tower(.209,.042,.106,.016,.012,.021,.66);
  puff(.127,.043,.106,.056,.011,.022,.71);
  // Closer, at the opposite edge. The bottom is seen almost end-on
  // and leaves the whole flight path open between the two cloud fields.
  puff(.421,.062,.079,.094,.021,.035,.88);
  tower(.353,.052,.086,.024,.016,.026,.72);
  tower(.375,.061,.089,.034,.025,.026);
  tower(.391,.064,.091,.041,.031,.029);
  tower(.412,.074,.081,.044,.034,.033);
  tower(.448,.094,.071,.041,.046,.047);
  tower(.494,.084,.053,.046,.047,.056);
  tower(.511,.058,.015,.052,.028,.032,.8);
  // Upwind and downwind cells pass the same window on a long hunt.
  puff(-.571,.069,.032,.082,.025,.048,.91);
  tower(-.421,.051,.087,.027,.013,.029,.69);
  tower(-.542,.093,.041,.056,.038,.044);
  tower(-.598,.123,-.015,.052,.061,.055);
  tower(-.632,.086,-.029,.047,.034,.052);
  tower(-.687,.055,.074,.042,.021,.035,.79);
  puff(-.929,.053,.041,.145,.021,.063,.9);
  tower(-.883,.078,.014,.064,.056,.071);
  tower(-.954,.065,-.009,.069,.043,.056);
  tower(-1.026,.051,.016,.074,.027,.049,.81);
  puff(.883,.054,.024,.211,.025,.091,.9);
  tower(.796,.069,-.013,.092,.047,.064);
  tower(.91,.079,.009,.076,.066,.061);
  tower(.983,.082,-.014,.064,.057,.067);
  tower(1.036,.053,-.031,.059,.032,.049,.74);
  // A dissolving lower fragment casts its own small shadow on the
  // valley. Air passes underneath the windward lip at the far left.
  tower(-.128,.068,-.096,.035,.014,.029,.67);
  tower(-.097,.066,-.102,.019,.011,.021,.57);
  tower(-.081,.116,-.011,.021,.026,.028,.9);
  tower(-.043,.112,-.007,.023,.037,.034,.94);
  tower(-.025,.087,-.023,.021,.022,.028,.83);
  tower(.019,.067,.034,.013,.013,.022,.68);
  for(let i=0;i<26;i++){
    const x=-.213+.116*r(),w=.011+.029*r();
    puff(x,.061+.012*r(),-.087-.018*r(),w,.004+.006*r(),w*.811,.43+.34*r());
  }

  const columns=new T.DataTexture(range,conesX,conesY,T.RGFormat);
  columns.needsUpdate=true;
  const volume=new T.Data3DTexture(cells,W,H,D);
  volume.format=T.RedFormat;
  volume.magFilter=volume.minFilter=T.LinearFilter;
  volume.needsUpdate=true;
  return {columns,shape:volume};
}

const veils=/*glsl*/`
  varying vec2 vUv;
  uniform sampler2D noiseMap;
  ${rainSheet}
  float value(vec2 p){
    vec2 f=fract(p);
    return texture2D(noiseMap,(floor(p)+f*f*(3.-2.*f)+.5)/256.).r;
  }
  float lowVeil(vec2 p){
    if(p.y>.085)return 0.;
    vec2 q=p*vec2(2.97,13.7);
    float broad=value(q+2.173);
    float roll=value(q*vec2(3.65,2.91)+47.4);
    q.y+=.23*roll+.09*value(q*8.);
    float under=.38*broad+.27*roll+.19*value(q*vec2(13.,8.))+.11*value(q*vec2(35.,18.))+.05*value(q*64.);
    float density=under-.25-abs(.026-p.y)*6.9;
    float low=value(p*vec2(14.2,81.)+2.81);
    float fleck=value(p*vec2(34.,229.)+42.)*.62+value(p*vec2(102.,480.)+11.)*.38;
    float d=.58*low+.42*fleck-13.4*abs(p.y-.021);
    float edge=smoothstep(.392,.708,d);
    float spread=smoothstep(.09,.456,density);
    return min(1.,.69*spread+.52*edge)*smoothstep(.0,.015,p.y)*(1.-smoothstep(.044,.084,p.y));
  }
  void main(){
    vec2 ray=vec2(.63*tan((vUv.x-.5)*2.18),vUv.y*.09);
    gl_FragColor=vec4(lowVeil(ray),precipitation(vUv));
  }`;

export function bakeClouds(renderer,noise){
  const volume=billows(),{columns,shape}=thermals(renderer);
  const width=Math.min(4096,renderer.capabilities.maxTextureSize);
  const pass=new T.WebGLRenderTarget(width,448,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  });
  const trail=new T.WebGLRenderTarget(Math.min(width,2048),256,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping
  });
  const storm=new T.WebGLRenderTarget(Math.min(width,2304),576,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,wrapS:T.RepeatWrapping
  });
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const quad=new T.PlaneGeometry(2,2);
  const uniforms={noiseMap:{value:noise}};
  const vertexShader=`varying vec2 vUv;void main(){gl_Position=vec4(position.xy,0.,1.);vUv=uv;}`;
  const previous=renderer.getRenderTarget();
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:veils});
  try{
    renderer.setRenderTarget(trail);
    renderer.render(new T.Mesh(quad,material),camera);
  }finally{
    renderer.setRenderTarget(previous);
    material.dispose();
    quad.dispose();
  }
  // The two distant fields use the live camera integrators on their
  // first draw. They differ only in projection, light and sample count.
  return {fair:pass.texture,storm:storm.texture,veils:trail.texture,volume,shape,columns,
    distant:{fair:pass,storm}};
}
