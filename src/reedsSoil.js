import {bell,clamp,ramp} from './math.js';

// Distances run away from the viewer. A shallow rut skirts the left
// shoulder, then turns back towards the sunlit grass at the old roots.
// The same bed raises the ground, groups the tussocks and lays down grass.
// A low grassy shoulder under the blind and the irregular worn path
// where animals come through. Ground, feet and roots share this survey.
export function trackAt(x,d){
  const spine=-.128-.55*ramp(4.12,5.53,d)+.082*Math.sin(d*3.3-1.25)+.18*ramp(3.71,2.67,d);
  // Untrampled islands break up the lip of the run. The path pinches
  // and splits around two roots instead of framing an open clearing.
  const width=.594+.083*Math.sin(4.36*d+.26)+.093*bell(d,4.28,.4);
  const knot=bell(x,-.177+.303*(d-3.43),.157)*bell(d,3.527,.232)
    +.913*bell(x,.237-.17*(d-3.82),.189)*bell(d,3.883,.271)
    +.86*bell(x,-.547,.19)*bell(d,3.94,.207);
  return (1.-.656*clamp(knot))*ramp(1.28,.36,Math.abs(x-spine)/width)*ramp(2.35,3.031,d)*ramp(5.64,4.437,d);
}
export function reedSite(x,d,soilOnly=false) {
  const along=clamp((d-4.25)/2.45);
  const line=-.325-.825*along+.069*Math.sin(6.28*along);
  const edge=.259+.069*along+.032*Math.sin(8.74*d+2.41*x);
  const rut=bell(x,line,edge)*ramp(3.71,4.49,d);
  const drift=.54*Math.sin(2.86*x-1.07*d)+.46*Math.cos(1.95*x+3.04*d);
  const waves=.51*Math.sin(6.47*x+3.84*d)+.32*Math.cos(3.48*x-6.94*d)+.17*Math.cos(12.3*x+6.41*d);
  // A high near lip on the right falls away into the distance. The lower
  // left lip recedes behind it and breaks where the trail begins.
  const right=bell(x,.586+.17*(d-4.02),.381)*bell(d,4.09,.755);
  const left=bell(x,-.868-.301*(d-4.19),.389)*bell(d,4.1,.746);
  const lip=right+.82*left;
  const back=ramp(4.76,6.41,d);
  // The rim breaks into separate thickets on a wide view. Long, sloping
  // depressions are visible between them even when the wind changes.
  const trough=bell(x,1.513+.289*(d-4.9),.419)+.87*bell(x,-2.2-.395*(d-4.9),.41)
     +.72*bell(x,3.59+.633*(d-5.08),.411);
  const high=.8*bell(x,-1.617-.147*(d-4.5),.371)*bell(d,4.52,.582)
     +bell(x,2.079+.221*(d-4.),.481)*bell(d,4.19,.691)
     +.8*bell(x,.496+.231*(d-4.91),.46)*bell(d,5.22,.503);
  const knoll=.219*Math.exp(-(((x+.14)/1.31)**4))*ramp(2.46,3.764,d)*ramp(5.87,4.577,d);
  const soil=.008+knoll+(.205+.079*drift)*back+.097*lip+.022*waves-.031*rut+.055*high-.037*trough;
  if(soilOnly)return soil;
  const seat=bell(x,.034-.154*(d-3.43),.364)*bell(d,3.78,.756);
  const folded=bell(x,.028,.405)*bell(d,3.18,.454);
  const pocket=bell(x,-.222,.206)*bell(d,3.94,.443);
  const bank=.084*drift+.107*waves+.169*lip-.096*seat-.086*rut+.157*high
    -(.13+.074*bell(d,4.16,.641)+.061*waves)*trough;
  return {rut,seat,folded,drift,waves,lip,pocket,bank,soil,back,line,trough};
}

export function nearSoil(x,d){return reedSite(x,d,true);}

// Linear light. The two welded meshes evaluate the same weather, dirt
// and flattened fibres along their common edge in world coordinates.
export const bankPigment=/* glsl */`
  float duffHash(vec2 cell){
    vec3 p=fract(cell.xyx*vec3(.1031,.11369,.13787));
    p+=dot(p,p.yzx+31.53);
    return fract((p.x+p.y)*p.z);
  }
  float duffNoise(vec2 p){
    vec2 f=fract(p),k=floor(p);
    f=f*f*(3.-2.*f);
    float n=mix(mix(duffHash(k),duffHash(k+vec2(1.,0.)),f.x),
                mix(duffHash(k+vec2(0.,1.)),duffHash(k+1.),f.x),f.y);
    // A grazing ray covers many more centimetres along the ground than
    // across it. Average frequencies above the projected pixel footprint.
    vec2 span=fwidth(p);
    return mix(n,.5,smoothstep(.215,.846,max(span.x,span.y)));
  }
  vec3 commonSoil(vec3 point,float wet,float gold,float sun,float cloud,float flash){
    vec2 q=point.xz;
    float fleckMass=duffNoise(q*3.14);
    float clod=duffNoise(q*12.6);
    float soilGrain=duffNoise(vec2(q.x-.54*q.y,q.y+.81*q.x)*vec2(34.,19.));
    float stalk=duffNoise(vec2(q.x+.83*q.y,q.y-.93*q.x)*vec2(14.,37.));
    float litter=smoothstep(.614,.916,.72*stalk+.376*soilGrain);
    vec3 soil=mix(vec3(.09,.056,.027),vec3(.238,.185,.088),fleckMass);
    soil*=.614+.502*clod+.23*soilGrain;
    soil+=vec3(.061,.049,.023)*litter;
    soil*=1.-wet*vec3(.331,.261,.16);
    vec3 diffuse=mix(vec3(.367,.382,.414),vec3(.248,.322,.449),cloud);
    vec3 direct=mix(vec3(.423,.396,.308),vec3(.531,.281,.103),gold);
    return soil*(diffuse+sun*direct+flash*vec3(.511,.663,.895))+.004;
  }
`;
