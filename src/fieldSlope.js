import * as T from 'three';
import {bell,ramp} from './math.js';
import {nearSoil} from './reedsSoil.js';

const {sin,cos}=Math;
// The field is measured from the blind, along -Z. The furrow starts in
// the foreground reeds, dips under the olive and is lost behind the bank.
export function trace(d){
  const turn= -1.891-.235*(d-9)+.024*(d-9)**2;
  const bend=-.41+1.91*sin((d-16.9)*.254)-.103*(d-19);
  return turn*(1-ramp(8.3,13.5,d))+bend*ramp(8.3,13.5,d)*(1-ramp(24,36,d))
    +(-4.51+2.09*cos(.163*d+.61))*ramp(24,36,d)+.066*sin(d*1.3)+.034*sin(2.11*d);
}

// Use overlapping shoulders with different axes. Looking across the low
// saddle reveals the lighter western wheat beyond the cool grazed slope.
export function upland(x,d){
  // The last row of the reed bed and the first of this survey share the
  // same samples. Both ends of the blend also have matching tangents.
  if(d<=5.05)return nearSoil(x,d);
  const meadow=.195+.039*sin(1.14*x+.57*d)*cos(.37*x-.82*d)
    +.025*cos(2.4*x-.71*d)+.016*sin(3.27*x+2.94*d);
  const lip=.122*bell(x+.55*d,1.46,.87)*bell(d,8.1,2.67)
    +.253*bell(x-.35*d,-.968,1.01)*bell(d,8.37,2.5)
    -.162*bell(x+.196*d,1.2,1.419)*bell(d,9.46,3.13);
  const edge=lip+.342*bell(x+.42*d,-.18,4.56)*bell(d,19,6.2)
    +.213*bell(x-.37*d,-.28,3.49)*bell(d,16.51,6.25)
    +.532*bell(x-.137*d,-1.44,3.42)*bell(d-.72*x,19.29,4.61)
    +.173*bell(x+.114*d,.63,4.15)*bell(d-.42*x,16.44,3.1)
    -.097*bell(x-.284*d,-4.19,2.37)*bell(d,14.18,3.86);
  if(d<6.62){
    const t=ramp(5.05,6.62,d);
    return nearSoil(x,d)*(1-t)+(meadow+edge)*t;
  }
  if(d<13)return meadow+edge;
  const east=2.59*bell(x-.458*d,-7.28,15.44)*bell(d+.31*x,62.6,22.86)
    +2.71*bell(x-.32*d,15.95,17.13)*bell(d-.19*x,69.86,27.4);
  const field=.153+.32*ramp(17,37,d)
    +.36*sin(.129*x-.126*d+.8)*ramp(17,47,d)
    +.483*bell(x+.29*d,-2.09,8.16)*bell(d+.32*x,33.1,9.39)
    -.553*bell(d-.43*x,36,12.52)*bell(x,-2.6,17.15)
    -.327*bell(x+.218*d,1.17,12.86)*bell(d,55.3,16.81)
    +.124*cos(.651*x+.102*d)*sin(.467*d+.209*x)
    +.053*cos(.55*d-1.14*x);
  const close=meadow+edge+(field+east-meadow)*ramp(13,29,d);
  if(d<62)return close;
  const shoulder=x+.201*(d-157);
  const mill=4.56*bell(shoulder,-25.2,30.41)*bell(d-.23*x,151,41.7)
    +.92*bell(x,-24.4,11.73)*bell(d,132,23.77)
    -1.59*bell(x,-3.9,15.74)*bell(d,132,29.85)
    +1.43*bell(x+.33*d,-15.7,23.1)*bell(d,119,36.2);
  const heath=1.02+.74*sin(.064*x+.047*d)+.364*sin(.111*x-.062*d)
    +.37*sin(.011*d+.157*x)*cos(.082*d)
    +3.28*bell(x-.15*d,23.72,30.59)*bell(d,122,32.47)
    +3.09*bell(x+.32*d,-70.3,41.91)*bell(d,128,43.1);
  const far=close+(mill+heath-close)*ramp(63,123,d);
  if(d<166)return far;
  const fold=bell(d+.088*x,213,21.7)*(.51+3.41*bell(x-.246*d,-35.1,53.71)+
    4.71*bell(x+.19*d,-77.31,62.73)+1.2*sin(.045*x+.027*d)+.33*sin(.271*x-.106*d));
  const ridge=bell(d-.053*x,282,31.16)*(6.77+3.77*sin(.032*x+1.74)+
    2.13*cos(.068*x-.043*d)+1.36*sin(.092*x+.086*d)+.75*cos(.141*x-.031*d)
    +2.11*bell(x,-156,56.31)+.453*sin(.32*x+.19*d)+.291*cos(.53*x+.313*d));
  return far+(fold+ridge+.65-far)*ramp(166,207,d);
}

// Near the eye every cell is smaller than a boot print. Enlarge in
// proportion to distance to retain the same resolution on both slopes.
export function relief(){
  const points=[],ids=[];
  const cols=144;
  for(let i=0,d=4.93;d<311;i++,d*=1.024){
    for(let j=0;j<=cols;j++){
      const x=(j/cols-.5)*(2.08*d+1.14);
      const k=points.length/3;
      points.push(x,upland(x,d),-d);
      if(i&&j)ids.push(k-cols-2,k-cols-1,k,k-cols-2,k,k-1);
    }
  }
  const g=new T.BufferGeometry();
  g.userData.columns=cols;
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(ids);
  g.computeVertexNormals();
  return g;
}
