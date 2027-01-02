import * as T from 'three';
import {airFlow} from './fieldGust.js';
import {clamp,random} from './math.js';
import {visibleField} from './fieldView.js';

// Each sector has the same number of seeds. Select deeper prefixes of
// the same rooted population when a long lens resolves individual ears.
// The distribution favours rising faces without removing plants in the
// lee, which parallax can expose as the observer moves above the reeds.
const sectors=128,seeds=3072,width=1024,extent=2.078;

function survey(terrain){
  const n=terrain.userData.columns;
  const v=terrain.attributes.position.array,norm=terrain.attributes.normal.array;
  const stride=3*(n+1),rows=v.length/stride;
  const d=[],half=[],cdf=new Float32Array(rows);
  for(let i=0;i<rows;i++){
    d.push(-v[i*stride+2]);
    half.push(-v[i*stride]);
  }
  let start=0,stop=rows-1;
  while(d[start]<26.1)start++;
  while(d[stop]>171.4)stop--;
  const packed=new Float32Array(4*sectors*seeds);
  let k=0,low=0,high=0;
  for(let sector=0;sector<sectors;sector++){
    const r=random(160327+sector*16),a=extent*((sector+.5)/sectors-.5);
    let ridge=-.15,sum=0;
    for(let i=start;i<stop;i++){
      const j=clamp(Math.round(.5*n*(1.+a*d[i]/half[i])),0,n);
      const y=v[i*stride+j*3+1];
      const ray=(y-.803)/d[i];
      const rise=Math.max(0,ray-ridge),dip=Math.max(0,ridge-ray)*d[i];
      sum+=.037+.323/(1+7.23*dip*dip)+Math.min(3.1,639*rise);
      cdf[i]=sum;
      ridge=Math.max(ray,ridge);
    }
    const shift=r(),slip=r();
    for(let j=0;j<seeds;j++){
      const choice=sum*((shift+j*.75487766624)%1);
      let lo=start,hi=stop-1;
      while(lo<hi){
        const m=(lo+hi)>>1;
        if(choice<cdf[m])hi=m;
        else lo=m+1;
      }
      const row=lo,f=r(),z=d[row]+(d[row+1]-d[row])*f;
      const x=z*extent*((sector+(slip+j*.569840290998)%1)/sectors-.5);
      // Barycentric weights on the very same triangles as the soil.
      const span=half[row]+f*(half[row+1]-half[row]);
      const col=clamp(.5*n*(1+x/span),0,n-.0001);
      const left=Math.floor(col),u=col-left;
      const p=row*stride+left*3;
      const du=u*span/half[row],dv=(1-u)*span/half[row+1];
      let i0=p,i1=p+3,i2=p+stride+3,b1=du-f*half[row+1]/half[row],b2=f;
      if(b1<0){
        i1=p+stride;
        b1=dv-(1-f)*half[row]/half[row+1];
        b2=f-b1;
      }
      const b0=1.-b1-b2;
      const y=b0*v[i0+1]+b1*v[i1+1]+b2*v[i2+1];
      const nx=b0*norm[i0]+b1*norm[i1]+b2*norm[i2];
      const nz=b0*norm[i0+2]+b1*norm[i1+2]+b2*norm[i2+2];
      const east=clamp(Math.round(nx*127)+64,0,127);
      const south=clamp(Math.round(nz*127)+64,0,127);
      // Include stubble, soil displacement and the full wind arc,
      // also in the long-lens population normally hidden in the tail.
      low=Math.min(low,(y-1.12-.34)/(z-1));
      high=Math.max(high,(y-1.12+.89)/(z-1));
      packed[k++]=x;
      packed[k++]=y;
      packed[k++]=-z;
      packed[k++]=east+128*south+.998*r();
    }
  }
  const t=new T.DataTexture(packed,width,sectors*seeds/width,T.RGBAFormat,T.FloatType);
  t.name='Root positions and terrain normals';
  t.minFilter=t.magFilter=T.NearestFilter;
  t.needsUpdate=true;
  return {t,low,high};
}

const vertex=/*glsl*/`
  ${airFlow}
  uniform highp sampler2D sowing;
  uniform ivec2 limits;
  uniform float density;
  centroid varying vec3 pigment;
  void main(){
    int sector=gl_InstanceID%limits.y+limits.x;
    int sampleId=gl_InstanceID/limits.y;
    int id=sector*${seeds}+sampleId;
    vec4 root=texelFetch(sowing,ivec2(id%${width},id/${width}),0);
    vec3 p=root.xyz;
    vec2 q=p.xz;
    float d=-p.z;
    float seed=fract(root.w);
    float u=position.y;
    float size=fract(13.621*seed+q.y*.713);
    float turn=fract(21.35*seed+q.x*.327)-.5;
    vec2 tilt=(vec2(mod(floor(root.w),128.),floor(root.w*.0078125))-64.)/127.;
    float phase=swath(q);
    vec2 shape=textureLod(grain,q*vec2(.00291,.00314),0.).rg;
    float channel=q.x+4.51-2.09*cos(.163*d+.61);
    vec4 bed=seedBed(q,channel,p.y);
    float crop=bed.w,prone=bed.z;
    float stubble=.046+.122*smoothstep(11.,37.,d)+.121*crop;
    p.y+=stubble*(1.-bed.y)*(1.-.79*prone)*(1.-smoothstep(158.,191.,d));
    float opening=smoothstep(0.,.274,1.-(float(sampleId)+.5)/density);
    float growth=opening*(1.-.84*prone)*smoothstep(26.,32.,d)*(1.-smoothstep(151.,171.,d));
    float wave=wind*(.085+.087*shape.x)+.311*phase;
    float lean=wave+.384*turn;
    float h=(.128+.14*size)*(.731+.49*shape.x)*growth;
    p.y-=.067;
    p.y+=h*u*(1.-.49*lean*lean*u);
    p.xz+=vec2(lean,.211*lean+.111*turn)*u*h*(.374+.626*u);
    p.x+=position.x*(.0097+.0071*seed+.000047*d)*growth;
    float cover=canopyShadowAt(p);
    float irradiance=cropShade(p,vec3(tilt.x,1.,tilt.y),cover);
    vec3 weather=weatherPatch(q,cover);
    vec3 raw=mix(vec3(.284,.341,.143),vec3(.612,.507,.237),.439*shape.g+.561*seed);
    vec3 barley=mix(vec3(.591,.419,.202),vec3(.943,.782,.481),.39*shape.g+.61*seed);
    vec3 col=mix(raw,barley,crop);
    float glint=smoothstep(.683,.987,size+.21*phase)*smoothstep(.621,.989,u);
    col*=.61+.467*smoothstep(.08,.889,u)+.197*position.z;
    float facing=smoothstep(.24,.91,phase+.319*turn)*wxLight.w;
    col+=vec3(.185,.184,.136)*(phase+.059)+vec3(.171,.162,.124)*glint;
    col+=vec3(.092,.098,.082)*facing*u;
    col=col*irradiance+vec3(.012,.052,.122)*max(0.,1.-irradiance);
    col=surface(fieldDistance(col,p),weather,.312*glint);
    col=wetCrop(col,cropSpray(q,irradiance,weather.y),.349*glint);
    pigment=pow(max((col+.055)/1.055,vec3(.009)),vec3(2.4));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

export function barley(uniforms,terrain){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    -.391,0,-.49,.388,0,.06,-.831,.654,-.24,.873,.654,.19,.11,1.,.19
  ],3));
  g.setIndex([0,1,2,2,1,3,2,3,4]);
  const limits=new T.Vector2(0,sectors);
  const density={value:419};
  const {t,low,high}=survey(terrain);
  const m=new T.Mesh(g,new T.ShaderMaterial({
    uniforms:{...uniforms,limits:{value:limits},density,sowing:{value:t}},
    side:T.DoubleSide,vertexShader:vertex,
    fragmentShader:/*glsl*/`
      centroid varying vec3 pigment;
      void main(){
        gl_FragColor=vec4(pigment,1.);
        #include <colorspace_fragment>
      }`
  }));
  m.name='Ears on the wheat slopes';
  m.frustumCulled=false;
  m.onBeforeRender=(renderer,scene,camera)=>{
    const [left,right,bottom,top]=visibleField(camera,25.);
    // Keep the full stalk and both of its wind-blown positions.
    if(bottom>high||top<low){g.instanceCount=0;return}
    const lo=clamp(Math.floor((.5+(left-.017)/extent)*sectors),0,sectors-1);
    const hi=clamp(Math.ceil((.5+(right+.017)/extent)*sectors),lo+1,sectors);
    limits.set(lo,hi-lo);
    const zoom=camera.view?.enabled ? camera.view.fullWidth/camera.view.width:1;
    density.value=Math.min(seeds,419*zoom**1.091);
    g.instanceCount=Math.ceil(density.value)*limits.y;
  };
  return m;
}
