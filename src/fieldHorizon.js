import * as T from 'three';
import {airFlow} from './fieldGust.js';
import {random,TAU} from './math.js';
import {upland} from './fieldSlope.js';
import {fieldTriangles} from './fieldView.js';

// A few groups of thorn, willow and poplar on different shoulders of the
// fields. Even at a long focal length they have trunks, backs and gaps.
export function distanceTrees(uniforms){
  const r=random(943802),positions=[],habits=[],tones=[],index=[],crowns=[];
  const layout=random(140155);
  const W=768,H=512;
  const shade=new Uint8Array(W*H*2);
  function contact(x,d,w,h){
    const cx=(x+160)*W/320,cy=d*H/210;
    const a=(w+.39)*W/320,b=(w+.29)*H/210;
    for(let j=Math.max(0,Math.floor(cy-b*2));j<Math.min(H,cy+b*2);j++){
      for(let i=Math.max(0,Math.floor(cx-a*2));i<Math.min(W,cx+a*2);i++){
        const k=2*(i+j*W),v=((i-cx)/a)**2+((j-cy)/b)**2;
        shade[k]=Math.max(shade[k],244*Math.exp(-1.19*v));
        shade[k+1]=Math.max(shade[k+1],Math.min(255,h*133)*Math.exp(-.884*v));
      }
    }
  }
  function vertex(x,y,z,mobility,warm,value,wood,u,v,w){
    const k=positions.length/3;
    positions.push(x,y,z);
    habits.push(mobility,warm);
    tones.push(value,wood);
    crowns.push(u,v,w);
    return k;
  }
  function tree(cx,d,height,width,kind=0){
    const cy=upland(cx,d),cz=-d;
    const warm=.62*r()+(kind===2?.33:0.);
    const lean=height*.145*(r()-.33);
    const l=height>1.85;
    const fine=d<93;
    const trunk=kind===1?.372:kind===2?.328:.141;
    // Broad crowns fork low. The exposed fork holds a wind-pruned west
    // arm, a leader and a longer, sagging leeward branch at three depths.
    const fork=kind===2?(cx<0?
      [[-.34,.813,.04,1.04],[-1.04,.624,.17,.75],[.24,.728,-.12,.87],[.92,.519,.24,.74]]:
      [[-.11,.87,.05,1.03],[-.994,.582,.35,.754],[.67,.771,-.31,.87],[1.29,.546,.15,.591]]):null;
    contact(cx,d,width,height);
    function v(x,y,z,tone,wood=0,nx=0,ny=0,nz=0){
      return vertex(cx+x+lean*y,cy+height*y,cz+z,y*y*height,warm,tone,wood,nx,ny,nz);
    }
    // A tapered trunk with two forks. Carry the wood down below the turf.
    const rad=.013+.013*height;
    for(let j=0;j<5;j++){
      const a=TAU*j/5,b=a+TAU/5;
      const i=v(rad*Math.cos(a),-.38,rad*Math.sin(a),.59,1);
      const k=v(rad*Math.cos(b),-.38,rad*Math.sin(b),.67,1);
      const s=v(.47*rad*Math.cos(a),.638,.47*rad*Math.sin(a),.88,1);
      const t=v(.47*rad*Math.cos(b),.638,.47*rad*Math.sin(b),.913,1);
      index.push(i,k,s,s,k,t);
    }
    for(const s of [-1,1]){
      const a=v(-rad*.68,.258,0,.71,1),b=v(rad*.81,.277,0,.89,1);
      const p=width*s*(.146+r()*.121),h=.389+.082*r();
      const c=v(p-rad*.63,h,.02,.813,1),e=v(p+rad*.61,h,.03,.68,1);
      index.push(a,b,c,b,c,e);
      for(let j=0;j<(fine?6:2);j++){
        const shoulder=s*width*(.234+.525*r()),rise=.51+.223*r(),reach=(.321-r())*width;
        const limb=fork?.[(s===1?2:0)+j%2];
        const t=limb?v(limb[0]*width+.37*(shoulder-s*.54*width),limb[1]+.47*(rise-.63),limb[2]*width+.61*reach,.91,1):
          v(shoulder,rise,reach,.925,1);
        index.push(c,e,t);
      }
    }
    // Lobes have different tilt, projected height and value. Small shoots
    // extend beyond them to break up both the outline and the sunward face.
    const count=fine?(l?17:12):l?8:5;
    const n=fine?7:5;
    for(let j=0;j<count;j++){
      const a=TAU*(j*.619+.076*r()),radial=j===0?0:Math.sqrt(r());
      let dx=.816*width*radial*Math.cos(a),dz=.689*width*radial*Math.sin(a);
      const u=(j<3?.774:.288+.541*r())*(1.-.315*radial*radial);
      let y=trunk+(1.-trunk)*u;
      let w=width*(.301+.336*r())*(j===0?1.21:1.);
      let h=(1.-trunk)*(.199+.217*r())*(kind===1?1.26:1.);
      if(fork){
        const [x0,y0,z0,size]=fork[j%4];
        dx=width*x0+dx*.456;
        dz=width*z0+dz*.719;
        y=y0+.32*(u-.53);
        w*=size*1.076;
        h*=size*.895;
      } else if(kind===1){
        dx*=1.32-.823*y;
        w*=1.651-1.09*y;
      }
      const tone=(.56+.74*y-.28*dx/width-.11*dz/width)*(.829+.362*r());
      const top=v(dx-.061*w,y+h,dz+.078*w,tone*1.32,0,0,1,0);
      const bottom=v(dx+.11*w,y-h,dz-.045*w,tone*.49,0,0,-1,0);
      const lower=[],upper=[];
      for(let k=0;k<n;k++){
        const theta=k*TAU/n+a;
        for(let layer=0;layer<2;layer++){
          const x=Math.cos(theta+.273*layer),z=Math.sin(theta+.273*layer);
          const m=.756+.377*r(),b=(.43+.28*r())*(layer?1:-1);
          const value=tone*(.832+.31*r()-.121*x+.361*b);
          const id=v(dx+x*w*m,y+b*h,dz+z*w*m,value,0,x*m,b,z*m);
          (layer?upper:lower).push(id);
        }
      }
      for(let k=0;k<n;k++){
        const q=(k+1)%n;
        index.push(upper[k],upper[q],top,lower[q],lower[k],bottom,
          lower[k],lower[q],upper[k],lower[q],upper[q],upper[k]);
      }
      const sprigs=fine?(l?19:10):3;
      for(let k=0;k<sprigs;k++){
        const phi=TAU*r(),e=(r()-.5)*Math.PI;
        const x=Math.cos(phi)*Math.cos(e),z=Math.sin(phi)*Math.cos(e),dy=Math.sin(e);
        const m=.87+.312*r(),p=dx+w*x*m,q=dz+w*z*m,t=y+h*dy*m;
        const value=tone*(.781+.58*r()-.27*x+.34*dy);
        const tw=w*(.086+.17*r()),th=h*(.204+.213*r());
        const i0=v(p-tw,t-th*.54,q-.14*tw,value*.69,0,-1.331,-.57,z);
        const i1=v(p+tw,t-th*.39,q+.71*tw,value*.946,0,1.296,-.74,z);
        const i2=v(p+tw*(x+.37),t+th,q+tw*z,value*1.28,0,.131,1.472,z);
        index.push(i0,i1,i2);
      }
    }
  }
  function brake(x,d,count,span,depth,h){
    for(let i=0;i<count;i++){
      if(layout()<.18)continue;
      const t=(i+layout()*.88)/count-.5;
      const size=h*(.39+.62*layout())*(1.-.61*t*t);
      tree(x+t*span,d+t*depth+1.62*layout()-.72,size,size*(.39+.53*layout()));
    }
  }
  // Broken hedges end above the track. Leave a clear saddle in front
  // of the mill and a much broader opening between the far trees.
  brake(-8.41,32.48,9,8.67,5.74,1.07);
  brake(7.48,39.66,6,4.85,5.12,1.12);
  tree(4.21,54.74,2.29,1.18,2);
  tree(3.18,56.11,1.55,.686);
  brake(2.87,55.47,7,6.493,4.18,1.19);
  tree(-21.42,64.12,3.82,1.638,2);
  brake(-22.28,61.11,12,11.74,-4.61,1.92);
  brake(22.67,56.6,12,12.36,7.16,1.526);
  tree(28.73,55.62,2.26,.41,1);
  tree(29.57,56.97,2.51,.49,1);
  brake(-52.51,82.23,15,17.17,12.11,2.56);
  brake(6.61,107.14,13,17.24,-6.47,2.81);
  tree(2.25,108.6,3.19,.55,1);
  tree(3.71,110.9,3.76,.69,1);
  brake(-57.63,119.45,15,19.36,8.39,2.68);
  brake(64.26,112.42,17,25.08,16.16,3.61);
  brake(-11.61,191.74,20,35.16,-19.39,3.96);
  brake(29.63,218.46,27,44.16,-13.49,4.41);
  brake(-112.87,199.67,24,38.45,12.53,5.62);
  brake(109.1,180.37,34,45.51,-11.06,4.89);
  // Off-axis hedges trace the field boundaries across several contours.
  // Break the uninterrupted swath of gold on the east slope.
  brake(12.52,44.13,12,8.33,6.39,1.174);
  brake(35.72,79.44,15,14.37,-11.38,1.24);
  tree(35.16,78.19,2.28,.87);
  brake(-6.47,73.71,12,11.04,-5.65,1.04);
  brake(-46.45,165.9,21,23.05,13.28,3.24);
  tree(-24.28,66.72,1.84,.772);
  tree(-23.61,67.27,2.748,.417,1);
  tree(-20.02,62.51,.773,.586);
  tree(12.64,43.12,1.774,.45,1);
  tree(12.13,42.94,1.422,.354,1);
  tree(12.04,43.29,.878,.687);
  tree(15.77,46.83,1.507,.925,2);
  tree(17.84,48.57,.85,.89);
  tree(11.31,62.45,.711,.622);
  tree(10.88,64.08,1.469,.69);
  tree(4.926,55.17,1.493,.657);
  tree(1.034,87.46,2.741,.415,1);
  tree(.48,88.29,2.018,.382,1);
  const t=new T.DataTexture(shade,W,H,T.RGFormat);
  t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;
  t.needsUpdate=true;
  uniforms.coppice.value=t;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('habit',new T.Float32BufferAttribute(habits,2));
  g.setAttribute('pigment',new T.Float32BufferAttribute(tones,2));
  g.setAttribute('crown',new T.Float32BufferAttribute(crowns,3));
  g.setIndex(index);
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,alphaToCoverage:true,
    vertexShader:/*glsl*/`
      attribute vec2 habit,pigment;
      attribute vec3 crown;
      ${airFlow}
      centroid varying vec3 color;
      centroid varying vec3 samplePos;
      centroid varying vec4 shell;
      void main(){
        vec3 p=position;
        float q=dot(p.xz,vec2(.51,.272))-1.837*windPhase;
        float gust=sin(q+.49*sin(.862*p.z+.827*p.x))+.431*sin(.234*q+4.71*t);
        p.x+=wind*habit.x*(.056+.036*gust);
        p.y-=wind*habit.x*.016;
        float cover=cloudShadeAt(p);
        vec3 air=weatherPatch(p.xz,cover);
        vec3 foliage=mix(vec3(.173,.231,.129),vec3(.362,.349,.178),habit.y);
        float key=max(0.,dot(crown,fieldSun))*wxLight.w;
        foliage*=.931+.263*key;
        vec3 col=mix(foliage,vec3(.241,.193,.152),pigment.y)*pigment.x;
        col*=(min(cover,1.)+.637*max(0.,cover-1.))*(.974+.056*gust*wind);
        col+=vec3(.021,.059,.111)*max(0.,1.-cover);
        col+=vec3(.088,.113,.052)*smoothstep(1.52,2.36,pigment.x);
        color=surface(fieldDistance(col,p),air,.13);
        samplePos=position;
        shell=vec4(crown,pigment.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:/*glsl*/`
      uniform sampler2D grain;
      centroid varying vec3 color;
      centroid varying vec3 samplePos;
      centroid varying vec4 shell;
      void main(){
        // Carve gaps between finer clusters in each three-dimensional
        // crown, retaining both the shaded rear and the sunlit rim.
        vec2 q=samplePos.xy+samplePos.z*vec2(.226,.137);
        vec2 branch=texture2D(grain,q*.0331).bg-.5;
        vec2 leaves=texture2D(grain,q*.117).ga-.5;
        vec2 tips=texture2D(grain,q*.327).br-.5;
        float radius=length(shell.xy+vec2(.07,-.05)*shell.z);
        float edge=smoothstep(.35,1.071,radius+.17*branch.r);
        float coverage=.923-.734*edge+.73*branch.x+.874*leaves.y+.44*tips.x;
        float a=mix(smoothstep(.268,.556,coverage),1.,shell.w);
        if(a<.167)discard;
        float light=.422*branch.g+.474*leaves.x+.31*tips.y;
        float haze=1.-smoothstep(50.,227.,-samplePos.z);
        float glint=smoothstep(.184,.58,light+.254*edge);
        vec3 c=color*(1.+light*.892*haze);
        c+=vec3(.243,.192,.067)*glint*haze*color.g;
        gl_FragColor=vec4(pow(max((c+.055)/1.055,vec3(0.)),vec3(2.4)),a);
        #include <colorspace_fragment>
      }`
  });
  const group=new T.Mesh(g,mat);
  group.name='Willows, poplars and thorn hedges';
  return fieldTriangles(group,26.,.022);
}
