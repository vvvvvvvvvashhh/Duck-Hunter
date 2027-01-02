import {cinema} from './edition.js';
// The grading happens before the UI is composed. No CSS filters and no
// second copy of the scene. Highlights are allowed to exceed 1 in the
// floating-point negative until the shoulder brings them back into gamut.
export const filmStock=/*glsl*/`
uniform float film;
uniform vec2 outputSize;
vec3 printLight(vec3 c,vec2 uv,float y,float rain,float sunset,float beam,float soft){
  if(film<.5)return c;
  // Small-scale reflected light, large-scale forward scattering and the
  // average of the entire field are different levels of the optical pyramid.
  vec3 blur=textureLod(daylight,uv,4.2).rgb;
  float middle=dot(blur,lum);
  float high=smoothstep(.36,1.18,middle);
  float mask=(1.-.63*soft)*(1.-.36*rain);
  vec3 halide=max(blur-c,0.)*mask;
  c+=halide*vec3(.048,.031,.015)*high;
  if(fidelity>2.5){
    float meter=dot(textureLod(daylight,vec2(.5),12.).rgb,lum);
    float adapted=clamp(.28-meter,-.17,.144);
    // Preserve local texture in a dark hedgerow next to a bright sky. The
    // guard rails on metering also prevent lightning or zoom from pumping.
    c*=1.+adapted*.34;
    float shade=1.-smoothstep(.028,.176,middle);
    c*=1.+shade*.033;
    vec3 wide=textureLod(daylight,uv,5.9).rgb;
    c+=max(wide-c,0.)*vec3(.015,.014,.012)*smoothstep(.27,.83,dot(wide,lum));
    // Tiny area of a distant sun or reflection emerging under dark foliage.
    float highlight=max(.0,dot(textureLod(daylight,uv,1.7).rgb,lum)-.61);
    c+=vec3(1.,.83,.61)*(.084*min(highlight,1.7)*mask);
  }
  ${cinema?`
  // A small amount of light returns from the backing. Only the warm
  // wavelengths spread beyond the hot core of a specular reflection.
  vec3 halo=textureLod(daylight,uv,2.32).rgb;
  float residual=max(0.,dot(halo,lum)-.41);
  c+=min(.81,residual)*max(vec3(0.),halo-c)*vec3(.117,.048,.014);
  `:''}
  float separation=clamp(dot(c-blur,lum),-.062,.083);
  c*=1.+separation*mix(.79,1.14,step(2.5,fidelity))*(1.-.81*soft);
  c+=vec3(1.,.716,.358)*beam*mask*(.014+.012*sunset)*smoothstep(.074,.5,y);
  return max(c,vec3(0.));
}
vec3 develop(vec3 linear,float sh){
  if(film<.5)return stock(clamp(linear,0.,1.));
  vec3 ink=expose(linear,sh);
  if(fidelity>2.5){
    // A chromatic shoulder keeps the warm hue of a bright feather.
    float top=max(max(linear.r,linear.g),linear.b);
    vec3 roll=linear/max(.001,top)*(.783+.215*(1.-exp(-max(.0,top-.706)*3.18)));
    ink=mix(ink,roll,.326*smoothstep(.71,2.34,top));
  }
  vec3 c=stock(ink);
  float l=dot(c,lum);
  float hi=smoothstep(.375,.97,l);
  float lo=1.-smoothstep(.097,.481,l);
  float mid=4.*l*(1.-l);
  float curve=l*(1.-l)*(l-.452);
  if(film<1.5){
    // Reversal print. Dense green shadows, warm sun, a clean blue sky.
    // Recover colour in wet midtones, with a smooth guard for already
    // saturated feathers, poppies and the amber hour.
    float wetLight=clamp(skyLight.x+.46*skyLight.y,0.,1.);
    float chroma=max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b);
    float room=1.-smoothstep(.215,.64,chroma);
    float vivid=(.114+.196*wetLight)*(1.-.63*skyLight.z)*room;
    c=mix(vec3(l),c,1.+vivid*(.61+.39*mid));
    c+=(.322+.108*wetLight)*curve+vec3(-.004,.003,.007)*lo+vec3(.01,.004,-.009)*hi;
    c+=(vec3(.003,.007,.001)+wetLight*vec3(.018,.018,.012))*mid;
    ${cinema?`
    // Soft density toe, cool secondary illumination in open shade,
    // slightly warm paper white. Do not bleach colour in storm light.
    float day=1.-skyLight.z;
    vec3 dark=vec3(.007,.014,.021)*(.87+.13*wetLight);
    c+=dark*lo*day*(1.-.86*hi);
    c+=vec3(.009,.003,-.006)*mid*(1.-wetLight)*day;
    c+=(.209-.101*wetLight)*curve;
    c=mix(vec3(dot(c,lum)),c,1.-.047*room*day);
    float top=max(c.r,max(c.g,c.b));
    float shoulder=smoothstep(.798,1.016,top);
    c=mix(c,c*(1.-.024*shoulder),hi);
    `:''}
  }else if(film<2.5){
    // Amber: honey whites and warm lifted blacks.
    c=mix(vec3(l),c,.903);
    c+=vec3(.071,.019,-.062)*mid+vec3(.043,.015,-.031)*hi+vec3(.042,.029,.026)*lo;
    c+=.225*curve;
  }else if(film<3.5){
    // Alpine: cyan shadows and low saturation in the distance.
    c=mix(vec3(l),c,.814);
    c+=vec3(-.049,.016,.043)*mid+vec3(-.011,.034,.063)*lo+vec3(.001,.012,.032)*hi;
    c+=.433*curve;
  }else{
    float value=dot(c,vec3(.308,.618,.074));
    value+=.761*curve;
    c=mix(vec3(.019,.024,.031),vec3(1.,.987,.955),value);
  }
  return clamp(c,0.,1.);
}
`;
