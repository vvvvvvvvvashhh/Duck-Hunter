import {cinema} from './edition.js';
import * as T from 'three';
import {airFlow} from './fieldGust.js';
import {weatherUniforms,weatherValues,rainBands} from './skyWeather.js';
import {cloudUniforms} from './cloudLight.js';
import {canopyUniforms} from './canopyLight.js';
import {coatOcclusion} from './hound-shadow.js';
import {bankPigment} from './reedsSoil.js';
import {meadowStems} from './seedheads.js';
import {barley} from './fieldBarley.js';
import {fieldTriangles} from './fieldView.js';
import {distanceTrees} from './fieldHorizon.js';
import {relief,trace} from './fieldSlope.js';
import {createMill} from './fieldMill.js';
import {random} from './math.js';

function seedNoise(){
  const r=random(918);
  const a=new Uint8Array(256**2*4);
  for(let i=0;i<a.length;i++)a[i]=r()*256;
  const t=new T.DataTexture(a,256,256);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=T.LinearFilter;
  t.minFilter=T.LinearMipmapLinearFilter;
  t.anisotropy=4;
  t.generateMipmaps=true;
  t.needsUpdate=true;
  return t;
}

const earthVertex=/*glsl*/`
${airFlow}
attribute float pathOffset;
varying vec3 point;
varying vec3 face;
varying vec4 soil;
void main(){
  vec3 p=position;
  soil=seedBed(p.xz,pathOffset,p.y);
  // The last few centimetres of dense stubble close up under the ears.
  // On the pass, at the tree and by the hedge the actual loam is exposed.
  float stubble=.046+.122*smoothstep(11.,37.,-p.z)+.121*soil.w;
  p.y+=stubble*(1.-soil.y)*(1.-.79*soil.z)*(1.-smoothstep(158.,191.,-p.z));
  // Leave the entire shared row undisturbed, including the rut and the
  // stubble. The same easing is applied to the roots on this shoulder.
  p.y=mix(position.y,p.y,smoothstep(5.97,6.75,-p.z));
  point=p;
  face=normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const earthFragment=/*glsl*/`
${airFlow}
${rainBands}
${bankPigment}
${coatOcclusion}
uniform sampler2D veils,swardContact;
varying vec3 point;
varying vec3 face;
varying vec4 soil;
void main(){
  vec2 p=point.xz;
  float d=-p.y;
  vec2 ray=(point.xy-vec2(0.,1.12))/d;
  vec3 n=normalize(face);
  vec3 clod=texture2D(grain,p*.0352).rgb;
  vec3 grit=texture2D(grain,p*.138).gba;
  vec2 patchy=texture2D(grain,p*vec2(.00133,.00186)).rg;
  float cover=canopyShadowAt(point);
  float shade=cropShade(point,n,cover);
  vec3 air=weatherPatch(p,cover);
  float dry=dryness(p);
  vec2 airMass=p-vec2(2.02,.58)*windPhase;
  vec2 spray=cropSpray(p,shade,air.y);
  vec2 wave=texture2D(grain,airMass*vec2(.00083,.001834)).ba;
  float surge=swath(p)*smoothstep(9.,42.,d);
  float shine=wind*(.52*wave.r+.48*wave.g-.51)+.91*surge;
  float variegation=(patchy.g-.49)*.23+(clod.g-.5)*.13+(grit.b-.51)*.18;
  vec3 turf=mix(vec3(.219,.253,.088),vec3(.469,.379,.157),dry);
  turf+=vec3(.138,.099,.038)*smoothstep(.12,.86,patchy.r);
  turf+=variegation+.082*shine;
  vec3 ears=mix(vec3(.634,.469,.238),vec3(.91,.729,.403),.38*dry+.34*patchy.r+.28*wave.g);
  ears+=vec3(.177,.172,.127)*shine+.61*variegation;
  // Follow the hillside rather than a repeating strip across the
  // picture. Two narrow tramlines break up the tillage at a distance.
  float east=p.x+.249*d+3.78*sin(d*.079+2.28)+2.11*sin(d*.141-.8);
  float crossing=d+.41*p.x-2.23*sin(p.x*.12);
  float wheel=min(abs(east-28.71),abs(east-30.21));
  float rut=1.-smoothstep(.057,.501+fwidth(east)*.4,wheel);
  float tram=1.-smoothstep(.214,1.26+fwidth(crossing),abs(crossing-72.3));
  float bounds=smoothstep(27.,48.,d)*(1.-smoothstep(94.,107.,d));
  ears*=1.-.246*(.81+.31*wave.r)*bounds*max(tram,rut);
  ears*=.89+.151*wave.r+.095*patchy.g;
  vec3 crop=mix(turf,ears,soil.w);
  if(d>24.&&d<181.){
    // At grazing incidence a flat noise lookup would blur out all
    // stalks along the view direction. Project the last visible ears
    // across the slope from their world roots, with two scales of wind.
    vec2 axis=ray-vec2(.133,.019)*surge/d;
    vec2 awns=texture2D(grain,axis*vec2(5.318,2.44)).rb;
    vec2 kernel=texture2D(grain,axis*vec2(2.983,1.21)).ga;
    float chaff=.126*(awns.r-.475)+.087*(kernel.y-.513);
    float tip=smoothstep(.67,.991,awns.y+.097*surge)*.087;
    float cropDepth=smoothstep(24.,41.,d)*(1.-smoothstep(123.,181.,d));
    float facing=smoothstep(.17,.94,surge+.32*(kernel.g-.51))*wxLight.w;
    crop+=vec3(1.,.919,.761)*(chaff+tip)*cropDepth;
    crop+=vec3(.08,.089,.078)*facing*cropDepth*(.32+.68*soil.w);
    // Slower-ripening pockets over wetter, heavier ground.
    vec2 drainage=texture2D(grain,p*.000397+vec2(.1,.716)).ra;
    float soft=1.-smoothstep(.29,.648,drainage.x+.84*n.x-.53*n.z);
    crop*=1.-vec3(.187,.109,.052)*soft*cropDepth;
    crop+=vec3(.089,.061,.022)*smoothstep(.426,.812,drainage.y)*cropDepth;
  }
  float glint=smoothstep(.46,.89,grit.b+.186*shine)*.38;
  if(d<52.){
    // The flattened verge is much wider than the sparse patches of
    // exposed earth. Break the edge with dry stubble and darker clods.
    float track=smoothstep(.296,.857,soil.y+.504*(clod.g-.53)+.48*(grit.g-.47));
    float depression=1.-smoothstep(.1,.89,abs(soil.x)+.47*(clod.r-.5));
    float wetSoil=clamp(.38*depression+.847*wxAir.z+.253*clod.g,0.,1.);
    float sheen=smoothstep(.397,.815,clod.g*.65+grit.b*.38)*wetSoil;
    vec3 loam=mix(vec3(.592,.487,.326),vec3(.326,.267,.197),wetSoil);
    loam+=.256*(grit.r-.459)+.143*(clod.r-.51);
    loam+=sheen*vec3(.123,.172,.214)*(.42+.58*wxAir.z);
    vec3 mat=vec3(.514,.448,.271)+variegation+.106*(dry-.5);
    crop=mix(crop,mat,soil.z*.61);
    crop=mix(crop,loam,track);
    // Loose straw lies across, and partly embedded in, the clods. Sample
    // across the compressed depth footprint so a grazing view still has
    // fine horizontal detail without a tiled or screen-locked pattern.
    vec2 bed=vec2(p.x-.261*p.y+.116*sin(.792*p.y)+.022*(clod.b-.5),p.y);
    vec2 fine=texture2D(grain,bed*vec2(.436,.138)).ra;
    vec2 fibre=texture2D(grain,bed*vec2(.387,.0241)).bg;
    vec2 crossFibre=texture2D(grain,vec2(p.x+.342*p.y,p.y)*vec2(.284,.0521)).bg;
    float chip=smoothstep(.719,.878,fibre.r+.095*grit.b);
    float brittle=smoothstep(.714,.919,crossFibre.g+.132*grit.r);
    float pin=smoothstep(.641,.832,fine.r+.214*clod.g);
    float wisp=(chip+.669*brittle)*(1.-.534*wetSoil);
    float ridges=.184*(fine.r-.519)+.117*(fine.g-.53)+.159*(fibre.g-.48);
    crop+=vec3(.099,.082,.056)*wisp+.641*ridges;
    crop+=vec3(.063,.066,.071)*pin*(.433+.56*wetSoil);
    glint=mix(glint,sheen,track);
    if(d<33.){
      vec2 screen=(p*vec2(1.,-1.)+vec2(34.,0.))/vec2(68.,34.);
      vec2 shadow=.198*fieldSun.xz/max(.164,fieldSun.y);
      shadow.x-=wind*.033*(.41+wave.g);
      float foot=texture2D(swardContact,screen).r;
      float side=texture2D(swardContact,screen+shadow/vec2(68.,-34.)).g;
      crop*=1.-(.196*foot+.216*side*wxLight.w)*(1.-smoothstep(28.,33.,d));
    }
  }
  if(d>147.){
    // The woods beyond the mill are seen in relief on the opposite
    // flank. Avoid painted contour lines and horizontal colour bands.
    float openLand=smoothstep(.29,.77,patchy.x+.91*n.x+.29*patchy.y-.17);
    vec3 heath=mix(vec3(.237,.318,.286),vec3(.567,.573,.357),openLand);
    heath+=.33*variegation+.059*(wave.g-.5);
    crop=mix(crop,heath,smoothstep(149.,186.,d));
    shade=mix(shade,1.,.61*smoothstep(141.,297.,d));
  }
  vec3 rgb=crop*shade;
  rgb+=vec3(.016,.061,.143)*max(0.,1.-shade);
  rgb+=vec3(.104,.092,.051)*max(0.,shade-.98);
  ${cinema?`
  // Alternating warm open ground and cool slopes add depth without
  // repainting the crown or applying the same contrast to all distances.
  float sunPatch=cloudDirect(point);
  float open=smoothstep(.25,.92,sunPatch)*wxLight.w;
  float valley=smoothstep(14.,49.,d)*(1.-smoothstep(128.,178.,d));
  vec3 shaded=rgb*vec3(.841,.937,1.031)+vec3(.013,.023,.045);
  vec3 wheat=rgb*vec3(1.037,1.003,.937)+vec3(.006,.004,.002);
  rgb=mix(rgb,mix(shaded,wheat,open),valley*(.94-.41*wxAir.x));
  `:''}
  rgb=fieldDistance(rgb,point);
  rgb=wetCrop(surface(rgb,air,glint),spray,glint);
  if(d>139.&&wxFront.x>.004){
    float drops;
    float screen=weatherFront(ray,.294*(.824-cover));
    vec4 sheet=rainBandsAt(veils,ray,vec2(0.),screen,drops);
    float bank=smoothstep(.38,.91,rainFoot(ray.x));
    float lost=smoothstep(139.,248.-43.*bank,d);
    rgb=mix(rgb,sheet.rgb,sheet.a*(.713+.269*bank)*lost);
  }
  vec3 radiance=pow(max((rgb+.055)/1.055,vec3(0.)),vec3(2.4));
  if(d<6.38){
    vec3 duff=commonSoil(point,wxAir.z,wxLight.z,wxLight.w,wxAir.x,wxThunder.x);
    radiance=mix(duff,radiance,smoothstep(4.93,6.38,d));
  }
  if(d<9.7){
    float overlap=1.-smoothstep(8.53,9.7,d);
    radiance*=pawShelter(point)*mix(1.,shadeByDog(point),.714*wxLight.w*cloudDirect(point)*overlap);
  }
  gl_FragColor=vec4(radiance,1.);
  #include <colorspace_fragment>
}`;

function rollingField(uniforms){
  const g=relief(),v=g.attributes.position;
  const path=new Float32Array(v.count);
  for(let i=0;i<v.count;i++)path[i]=v.getX(i)-trace(-v.getZ(i));
  g.setAttribute('pathOffset',new T.BufferAttribute(path,1));
  const soil=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader:earthVertex,fragmentShader:earthFragment}));
  soil.name='Grazed bank, bridle path and rolling winter wheat';
  return fieldTriangles(soil,4.9);
}

export function createField(sun=cloudUniforms(),veils=null,coat={}){
  const field=new T.Group();
  field.name='Open fields';
  const noise=seedNoise();
  const uniforms={
    ...coat,...weatherUniforms(),...canopyUniforms(),...sun,
    fieldSun:{value:new T.Vector3(-.73,.74,-.31).normalize()},
    millAngle:{value:new T.Vector2(1,0)},windPhase:{value:0},
    t:{value:0},wind:{value:.5},hedge:{value:new T.Vector4(-2.7,-11.9,1.9,-10.9)},
    grain:{value:noise},hamlet:{value:new T.Vector3()},
    coppice:{value:null},veils:{value:veils||noise}
  };
  const west=distanceTrees(uniforms);
  const mill=createMill(uniforms);
  // Draw after the opaque bank, animals and reeds so depth rejects hidden grass.
  const soil=rollingField(uniforms);
  const layers=[mill.sails,...meadowStems(uniforms),barley(uniforms,soil.geometry),west,soil];
  layers.forEach((layer,i)=>{layer.renderOrder=40+i;field.add(layer)});
  let last=-1,speed=1;
  return {
    group:field,hedge:uniforms.hedge.value,
    update(t,wind,weather){
      uniforms.t.value=t;uniforms.wind.value=wind;
      const dt=t-last,next=.577+.661*wind+.219*(weather?.squall??0);
      if(last<0||dt<0||dt>1)uniforms.windPhase.value=t;
      else uniforms.windPhase.value+=.5*dt*(speed+next);
      last=t;speed=next;
      weatherValues(uniforms,weather,t);
      uniforms.fieldSun.value.set(weather?.sunX??-.73,weather?.sunY??.74,weather?.sunZ??-.31).normalize();
      mill.update(t,wind,weather);
    }
  };
}
