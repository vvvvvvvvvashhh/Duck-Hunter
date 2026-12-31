import * as T from 'three';
import {bell,clamp} from './math.js';
import {reedSite as bed,nearSoil} from './reedsSoil.js';
import {upland} from './fieldSlope.js';

// Mounds in the bank are physical, so the stem bases stay buried when the
// camera descends into the grass and when a gust exposes a patch of duff.
export function bankside(){
  // Row zero is also row zero of fieldSlope.relief(). Evaluate its
  // coordinates before conversion to Float32 to weld all 145 vertices.
  const cols=144,rows=27;
  const g=new T.PlaneGeometry(1,1,cols,rows);
  const a=g.attributes.position;
  for(let i=0;i<a.count;i++){
    const j=i%(cols+1),d=4.93-2.47*Math.floor(i/(cols+1))/rows;
    const x=(j/cols-.5)*(2.08*d+1.14);
    a.setXYZ(i,x,nearSoil(x,d),-d);
  }
  g.computeVertexNormals();
  return g;
}

// The rows are storage/visibility batches. Growth follows the relief in
// world space, so no line of equal-height plants survives across the bank.
// Distance, spacing, length, width, blades, dry tips, arch, growth habit.
export const courses=[
  [3.47,.267,.62,.027, 8,.079,1.21],
  [3.76,.194,.584,.034, 9,-.071,.71],
  [4.08,.218,.682,.039, 9,-.28,.49],
  [4.36,.213,.728,.041, 10,-.31,.41],
  [4.67,.215,.702,.041, 10,-.36,.37],
  [4.96,.206,.681,.04, 10,-.41,.38],
  [5.24,.214,.666,.037, 10,-.44,.29],
  [5.51,.219,.665,.037, 9,-.43,.24],
  [5.79,.203,.661,.036, 9,-.43,.25],
  [6.09,.208,.639,.036, 9,-.46,.22],
  [6.41,.219,.581,.032, 9,-.39,.27],
  [3.83,.168,.682,.026, 9,-.051,1.57],
  [3.451,.118,.843,.031, 9,-.053,.86,1],
  [3.557,.198,.653,.019, 7,.167,.93,2],
  [3.175,.163,.754,.022, 8,-.051,1.3,3],
  [3.001,.172,.737,.028, 8,.117,1.12,1]
];

// Opposing fans emerge from the two edges of the hollow. Their older,
// longer blades cross in front of the chest at different depths. Leave
// a space in the middle so we can see the spread of stems underneath.
// Root x, depth, length, blade count, direction, start of bend, width,
// optional fraction pressed down and age. Each fan spans a different arc.
export const fansByCourse={
5:[
  // Low sheaves left where the dog has run behind the open nest. Their
  // tips lie at several angles and do not span the width of the track.
  [-.271,5.348,.307,4,.281,.167,.014,.95,.718],
  [-.254,5.578,.365,4,-.62,.211,.019,.847,.697],
  [ .032,5.244,.349,5,2.707,.212,.016,.952,.761],
  [ .048,4.935,.262,3,3.118,.128,.017,.926,.594],
  [-.262,4.804,.297,4,.521,.194,.013,.872,.624],
  [-.294,5.021,.334,4,-.19,.083,.021,.988,.831],
],
12:[
  [-.357,3.638,.972,8,.09,.474,.031],
  [-.242,3.561,.907,6,.14,.421,.038],
  [-.141,3.308,.897,5,-.36,.417,.032],
  [ .207,3.584,.847,7,2.93,.488,.033],
  [ .327,3.483,.973,8,3.25,.495,.041],
  [ .439,3.663,1.02,8,3.21,.548,.038],
  [ .125,3.194,.897,5,3.09,.426,.027],
  [-.454,3.797,.923,6,.43,.513,.029],
  [-.303,3.724,.812,5,-.174,.53,.026],
  // Older, flattened leaves cover the floor below the dog's resting
  // position, visible from the low viewpoint with the HUD hidden.
  [-.188,3.137,.654,7,.15,.255,.036],
  [ .159,3.283,.621,6,3.224,.237,.039],
  // A loose pair of upright tufts behind the fallen stalks. Their outer
  // leaves catch against the shoulder, with gaps between their tips.
  [-.396,3.681,.924,6,.28,.548,.022,.67,-.083],
  [-.355,3.57,.793,4,-.53,.418,.017,.48,.129],
  [-.203,3.59,.761,6,3.256,.372,.024,.85,-.108],
  [-.113,3.625,.684,4,-.371,.411,.017,.72,.094],
],
9:[
  // Broken heads of old grass along the trail, with alternating tall
  // and crushed pockets so the bare ground never has a cut edge.
  [-1.374,6.462,.587,7,.37,.437,.021,.57,.028],
  [-1.308,6.409,.516,4,.84,.279,.026,.91,.124],
  [-1.171,6.359,.514,6,1.27,.32,.014,.79,-.087],
  [-1.071,6.538,.493,5,2.05,.311,.021,.83,.087],
  [-.927,6.233,.46,6,2.18,.417,.018,.74,.117],
  [-.751,6.086,.397,4,1.80,.292,.024,.94,.016],
  [-1.089,5.811,.619,7,.71,.306,.021,.64,-.071],
  [-.996,5.752,.546,5,.92,.25,.018,.91,.161],
  [-.735,5.419,.576,4,1.84,.356,.019,.77,.023],
  [-.586,5.326,.463,5,1.32,.364,.023,.932,.163],
]
};

export function plantsAt(x,z,index,scatter){
  const b=bed(x,-z);
  const {seat,rut,folded,bank,soil,lip,pocket,back,line,drift,waves,trough}=b;
  const rootY=z< -4.93 ? upland(x,-z):soil;
  const laid=index===12||index===15;
  const close=index>=11||index<2;
  const trampled=clamp(1.19*rut+.514*seat+.318*folded+.39*pocket+.243*trough);
  const mass=clamp(.578+.44*drift+.346*waves+.414*lip-.55*trampled);
  const opening=bell(x,-.411,.187)*bell(z,-3.86,.67);
  const tap=laid?1.:clamp(trampled+opening*.44);
  const low=laid ? -.024+.057*lip : bank*(close ? .72:1.)-.149*pocket-.106*opening;
  const growth=low+.026*waves+.027*(scatter-.5)-.026*back;
  const tone=.12*drift+.092*waves+.104*back-.108*lip-.15*seat;
  const lean=.164*waves+.09*drift+.083*lip;
  const worn=.218*rut+.062*waves+.056*(1.-back);
  const fan=rut>.15 ? 1.16+.17*waves : x>0 ? 2.68+.32*drift:.346+.23*drift;
  return {
    buried:rootY-.026, length:growth-.774*(rootY-soil), tone,lean,worn,fan,laid:tap,
    blades:(laid ? .94:.641)+.386*mass-.135*rut,
    sparse:!laid&&(index===0||-z>4.44||index===13)&&scatter<.068+.221*(1.-mass)+.18*rut,
    trail:Math.abs(x-line)<.357&&z< -4.35,
    sprout:close&&Math.abs(x)>.497&&trampled<.26
  };
}
