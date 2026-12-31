import * as T from 'three';

// The horizon and the ground use the same air mass. Keep all input optional
// so an isolated scene without the weather controller still opens in sunshine.
export function weatherUniforms(){
  return {
    wxAir:{value:new T.Vector4(0,0,0,0)},
    wxLight:{value:new T.Vector4(0,0,0,1)},
    wxTrailing:{value:0},
    wxThunder:{value:new T.Vector2(0,-1)},
    wxFront:{value:new T.Vector4(0,0,-.068,2)}
  };
}
const ranges=[.068,.068,.179,.214,.103,.252,.148,.196];
export function weatherValues(u,w,t=0){
  u.wxAir.value.set(w?.overcast??0,w?.rain??0,w?.wet??0,w?.squall??0);
  u.wxLight.value.set(w?.sunbreak??0,w?.rainbow??0,w?.gold??0,w?.sun??1);
  const side=w?.flashSide>0?1:-1;
  u.wxTrailing.value=w?.trailing??0;
  u.wxThunder.value.set(w?.flash??0,side);
  const curtain=w?.curtain??Math.max(w?.rain??0,.5*(w?.overcast??0),.5*(w?.rainbow??0));
  u.wxFront.value.set(curtain,w?.cloudTime??t,side*ranges[(w?.flashId??0)&7],w?.flashAge??.055);
}
export const atmosphere=/*glsl*/`
  uniform vec4 wxAir,wxLight,wxFront;
  uniform vec2 wxThunder;
  uniform float wxTrailing;
  // A northwesterly front crosses the view. Sunlight breaks through its
  // trailing edge first, while the shower still hangs over the eastern field.
  float weatherFront(vec2 sky,float density){
    // The trough passes overhead at peak cover. Turn from the leading
    // to the trailing side while both edges are still mostly off camera,
    // so the clearing edge crosses a wide view at a steadier speed.
    float c=max(wxAir.x,.42*wxAir.y+.28*wxLight.y);
    float side=mix(sky.x,-sky.x,wxTrailing);
    // A broad leading shelf pushes ahead of the densest precipitation.
    // The upper edge comes into view before its shadow reaches the valley.
    float edge=1.63*(c-.51)-side*.936+.69*(sky.y-.176)+density;
    float cover=smoothstep(-.371,.334,edge);
    return min(1.,cover*smoothstep(.043,.224,c)+.149*c);
  }
  // The 193 m curtain subtends less sky than the nearby rolling lip.
  // A second gust reaches the drops partway through their descent.
  float rainDrift(float t){
    return .00829*t+.024*sin(.12*t)-.015*sin(.21*t);
  }
  // Both distant foliage and the bottom of the rain curtain sample this
  // angular profile. The next valley can stay bright under a dark shelf.
  float rainFoot(float angle){
    float x=angle-rainDrift(wxFront.y)+.19;
    float v=.54+.289*cos(6.97*x+.688*sin(3.84*x)-.77);
    v+=.094*sin(12.78*x+1.227+.033*wxFront.y)+.035*sin(20.18*x+2.697);
    float opening=smoothstep(.08,.86,wxLight.x+.54*wxLight.y);
    float path=mix(1.,.34+.66*smoothstep(-.27,.24,angle),opening);
    return wxFront.x*path*(.083+.917*smoothstep(.187,.875,v));
  }
`;

// This sheet crosses the skyline. Sample it in the same angular coordinates
// on the hills so precipitation stays continuous across their silhouettes.
export const rainBands=/*glsl*/`
vec4 rainBandsAt(sampler2D textureMap,vec2 p,vec2 warp,float front,out float droplets){
  float clock=wxFront.y;
  float h=max(0.,p.y)*inversesqrt(1.+dot(p,p));
  vec2 flow=vec2(p.x-rainDrift(clock),p.y);
  float rain=wxAir.y,prism=wxLight.y;
  vec2 light=(p-vec2(-.238,.151))/vec2(.364,.228);
  float gorge=exp(-dot(light,light))*wxLight.x;
  vec2 opening=(p-vec2(-.181,.064))/vec2(.396,.124);
  float gap=exp(-dot(opening,opening));
  // Project a wind-sheared volume of spray. The rain that still
  // reaches the ground follows the same footprint as the distant field.
  // At altitude the cells tilt and disperse. Low mist spreads sideways
  // in the lee of the hills, independent of the fast streaks at the lens.
  float high=smoothstep(.012,.177,h);
  float gust=sin(5.21*flow.x+.249*clock-7.21*p.y);
  float fall=p.y*(.39+.107*gust+.126*warp.x-.264*p.y);
  vec2 area=vec2(.5+(flow.x+fall+.19)/2.24,p.y/.35);
  vec3 layer=texture2D(textureMap,area+vec2(.0017,.009)*clock).gba;
  vec2 shear=vec2(.217-.0035*clock+.025*p.y*gust,.093+.026*clock);
  shear+=vec2(.023,.162)*(layer.gr-.5)+high*vec2(.005,.033)*warp;
  vec3 eddy=texture2D(textureMap,area*vec2(1.47,1.14)+shear).gba;
  float billow=.54*layer.r+.27*eddy.r+.19*layer.g-.5;
  float curl=.46*layer.g+.31*eddy.g+.23*eddy.b-.5;
  float foot=rainFoot(p.x+fall+high*(.192*billow+.089*curl));
  float rainout=smoothstep(.025,.167,h+.046*billow);
  float deck=.12*wxFront.x+foot*(.74-.16*high);
  deck+=wxFront.x*(.116*high+(.36+.39*high)*billow+.206*curl);
  deck=clamp(deck,0.,1.);
  float heavy=smoothstep(.047,.966,deck);
  float level=1.-smoothstep(.121+.031*warp.y+.04*billow,.326,p.y);
  float beneath=smoothstep(.09,.86,front+.26*rain+.39*prism+.136*billow);
  float water=level*(1.-exp(-deck*(1.37+.62*rainout)))*(.07+.93*beneath);
  droplets=mix(.479,.35+.39*heavy+.39*billow+.21*curl,level);
  // A thick shower loses contrast in the moist boundary layer.
  // Let shadow colour the cloud base, not dark lines in the valley.
  vec3 rainColor=mix(vec3(.449,.553,.636),vec3(.252,.341,.411),heavy);
  rainColor-=vec3(.073,.083,.086)*high;
  rainColor+=vec3(.106,.102,.081)*gap*(1.-.58*heavy);
  rainColor+=vec3(.235,.166,.087)*gorge;
  float low=exp(-h*(12.7+5.31*curl));
  rainColor+=vec3(.139,.139,.135)*low;
  rainColor+=vec3(.06,.071,.077)*(high*warp.y-.36*billow-.28*curl);
  // The tail of a downdraft spreads over the far-side ridge. It can
  // swallow a patch of skyline without flattening the entire valley.
  float bottom=1.-smoothstep(.009,.098+.059*billow,h+.024*curl);
  float pool=smoothstep(.41,.967,foot+.34*billow-.18*curl)*bottom;
  float driftFog=wxFront.x*pool*(.61+.39*beneath);
  water+=.84*driftFog*(1.-water);
  vec3 valley=mix(vec3(.425,.526,.593),vec3(.691,.701,.636),gorge);
  rainColor=mix(rainColor,valley,.66*driftFog);
  return vec4(rainColor,water);
}
`;

// Trace rays through spherical drops once at startup. Refraction disperses
// the sunlight; each internal reflection reverses the order of the colours.
// Bin energy by the cosine of the angle away from the anti-solar direction.
export function spectrumTexture(){
  const n=2048,energy=new Float32Array(n*3),data=new Uint8ClampedArray(n*4);
  const bell=(x,m,s)=>Math.exp(-.5*((x-m)/s)**2);
  for(let wavelength=390;wavelength<=710;wavelength+=5){
    const water=1.323+.0031/(wavelength*.001)**2;
    const red=bell(wavelength,609,37)+.199*bell(wavelength,419,16);
    const green=bell(wavelength,546,31),blue=bell(wavelength,457,24);
    for(let j=0;j<448;j++){
      const i=(j+.5)*Math.PI/896;
      const a=Math.cos(i),b=Math.sin(i),r=Math.asin(b/water),c=Math.cos(r);
      const s=((a-water*c)/(a+water*c))**2,p=((water*a-c)/(water*a+c))**2;
      const lightS=a*b*s*(1-s)**2,lightP=a*b*p*(1-p)**2;
      for(let order=1;order<=2;order++){
        const angle=order===1?4*r-2*i:Math.PI+2*i-6*r;
        const bin=Math.floor(n*(Math.cos(angle)-.495)/.34);
        if(bin<0||bin>=n)continue;
        const weight=order===1?lightS+lightP:.78*(s*lightS+p*lightP);
        energy[bin*3]+=red*weight;
        energy[bin*3+1]+=green*weight;
        energy[bin*3+2]+=blue*weight;
      }
    }
  }
  // Convolve the fold caustic with the finite solar disc and the spread
  // of drop sizes. Keep some white return on the inside of the primary.
  const kernel=Float32Array.from({length:109},(_,j)=>bell(j,54,15.2));
  const smooth=new Float32Array(n*3),peaks=[0,0,0];
  for(let i=0;i<n;i++){
    for(let c=0;c<3;c++){
      let value=0;
      for(let j=0;j<kernel.length;j++){
        const k=Math.min(n-1,Math.max(0,i+j-54));
        value+=kernel[j]*energy[k*3+c];
      }
      smooth[3*i+c]=value;
      peaks[c]=Math.max(peaks[c],value);
    }
    const a=Math.acos(.495+.34*(i+.5)/n);
    const start=Math.min(1,Math.max(0,(a-.721)/.038));
    const end=Math.min(1,Math.max(0,(.922-a)/.086));
    data[i*4+3]=255*start*start*(3-2*start)*end*end*(3-2*end);
  }
  for(let i=0;i<n;i++)for(let c=0;c<3;c++)data[4*i+c]=255*smooth[3*i+c]/peaks[c];
  const tex=new T.DataTexture(new Uint8Array(data.buffer),n,1);
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
  return tex;
}
