import * as T from 'three';
import {connectSkin} from './hound-pelt.js';
import {TAU,random as seededRandom,clamp,mix,ramp,bell} from './math.js';

// All dimensions below are metres. The rest pose of a cross-section is
// its own XY plane. Skinning blends its two adjacent anatomical frames.
// This also deforms the grain, guard hairs and their shadow silhouettes.
const saddle=[.021,.014,.012],russet=[.574,.121,.027];
const ivory=[1.064,.975,.83],flax=[.92,.613,.338];
const {sin,cos,pow,max,min,abs,sqrt}=Math;
const tint=(a,b,v)=>a.map((x,i)=>mix(x,b[i],clamp(v)));
const scale=(a,v)=>a.map(x=>x*v);
const irregular=(a,b)=>sin(6.7*a+11*b)+.64*sin(3.1*a-24.7*b)+.34*cos(17.31*a+24.5*b);
const fur=(rand,a,t)=>.91+.065*sin(5.11*a+31*t)+.054*irregular(a,t)+.15*(rand()-.5);

function flag(a,t,u,v,r){
  const f=irregular(a,t);
  const white=ramp(.596,.668,t+.042*v+.013*f);
  const underside=ramp(-.42,.38,v+.082*f);
  const mantle=ramp(.048,.231,t+.014*f);
  const undercoat=tint(russet,flax,.19+.394*r);
  return tint(tint(saddle,undercoat,underside*mantle),ivory,white);
}

const tailShape=Array.from({length:17},(_,i)=>{
  const t=i/16;
  const radius=(.0286+.014*ramp(.193,.0,t)-.0128*t+.0051*bell(t,.41,.32))*(1-.936*pow(t,10));
  return [t,radius*.883,radius];
});

// Cubic profile without overshooting at the ends.
function at(rows,index,j){
  const i=min(rows.length-2,Math.floor(index)),v=index-i,s=1-v;
  const left=rows[max(0,i-1)][j],a=rows[i][j],b=rows[i+1][j],right=rows[min(rows.length-1,i+2)][j];
  return a+(b-a)*v*v*(3-2*v)+.5*(b-left)*v*s*s-.5*(right-a)*s*v*v;
}
function coatMaterial(map){
  const fabric=new T.MeshStandardMaterial({vertexColors:true,map,roughness:.901,side:T.DoubleSide});
  const climate=new T.Vector4();
  fabric.name='Hound • double coat';
  fabric.onBeforeCompile=shader=>{
    shader.uniforms.surfaceClimate={value:climate};
    shader.fragmentShader='uniform vec4 surfaceClimate;\n'+shader.fragmentShader
     .replace('#include <map_fragment>',`
       vec4 pile=texture2D(map,vMapUv);
       float wetPelt=surfaceClimate.x;
       diffuseColor.rgb*=pile.r*(1.-wetPelt*(.52-.326*pile.g));
     `)
     .replace('#include <roughnessmap_fragment>',`
       #include <roughnessmap_fragment>
       roughnessFactor=mix(roughnessFactor,.598-.184*pile.g,wetPelt);
     `)
     .replace('#include <opaque_fragment>',`
       vec3 V=normalize(vViewPosition);
       float rim=pow(max(0.,1.-abs(dot(V,normal))),3.);
       float nap=(.28+.71*pile.g)*rim;
       vec3 nWorld=transpose(mat3(viewMatrix))*normal;
       vec3 world=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
       float key=surfaceClimate.z*incidentSun;
       float high=smoothstep(.018,.36,world.y-surfaceClimate.w);
       // Dark wet pile holds a cold band of reflected sky along the
       // back. The lower brisket sees grass and ochre, not open sky.
       float sky=smoothstep(-.28,.69,nWorld.y);
       float cloud=smoothstep(.216,.96,surfaceClimate.y);
       float rainShade=cloud*(.33+.67*wetPelt);
       float reflectSky=smoothstep(-.31,.67,reflect(-V,normal).y);
       float tuft=smoothstep(.25,.78,pile.g)*(.42+.58*pile.r);
       outgoingLight*=mix(.401,.998,high)*(.805+.195*sky);
       outgoingLight*=mix(vec3(1.),vec3(.476,.652,.849),rainShade);
       outgoingLight+=wetPelt*vec3(.043,.068,.108)*high*reflectSky*
          (.069+.931*sky)*(.259+.741*tuft)*(.298+.702*cloud);
       outgoingLight+=diffuseColor.rgb*vec3(.135,.09,.041)*max(.0,-nWorld.y)*key*high;
       outgoingLight+=nap*(vec3(.011,.016,.02)+vec3(.13,.084,.036)*key*(1.-.25*wetPelt));
       outgoingLight+=.035*wetPelt*rim*rim*vec3(.698,.852,1.);
       #include <opaque_fragment>
     `);
  };
  return {fabric,climate};
}
export function makeFrameSet(group,map){
  const random=seededRandom(62344);
  const bones=[],skin=[],weight=[],points=[],normals=[],colours=[],tex=[],indices=[];
  function bone(name,t){
    const pivot=new T.Bone();
    pivot.name=name;
    pivot.userData.station=t;
    pivot.userData.handle=bones.length;
    group.add(pivot);
    bones.push(pivot);
    return pivot;
  }
  function vertex(pos,n,c,uv,l,h,k){
    points.push(...pos);normals.push(...n);colours.push(...c);tex.push(...uv);
    skin.push(l,h,0,0);weight.push(1-k,k,0,0);
  }
  function coat(profile,sides,slices,len,name,dye,tuft){
    const first=points.length/3;
    const frames=profile.map((p,i)=>bone(name+' '+i,p[0]));
    const last=frames.length-1,rows=last*slices;
    const base=frames[0].userData.handle;
    for(let j=0;j<=rows;j++){
      const g=j/slices,i=min(last-1,Math.floor(g)),k=g-i;
      const along=at(profile,g,0);
      const t=(along-profile[0][0])/(profile[last][0]-profile[0][0]);
      const w=at(profile,g,1),h=at(profile,g,2);
      const prev=max(0,g-.121),next=min(last,g+.121);
      const ds=len*(at(profile,next,0)-at(profile,prev,0))/(profile[last][0]-profile[0][0]);
      const dw=(at(profile,next,1)-at(profile,prev,1))/ds;
      const dh=(at(profile,next,2)-at(profile,prev,2))/ds;
      for(let m=0;m<=sides;m++){
        const a=TAU*(m/sides-.5),u=sin(a),v=cos(a);
        const uv=[2.32*m/sides+.057*irregular(a,t),t*len*5.1+.114*sin(2.83*a+9.6*t)];
        const grain=1+.006*irregular(3.68*a,t*4.9);
        const p=[w*u*grain,h*v*grain,0];
        const n=new T.Vector3(h*u,w*v,-u*u*dw*h-v*v*dh*w).normalize().toArray();
        const c=scale(dye(a,t,u,v,random()),fur(random,a,t)*(.913+.084*cos(a)));
        const index=first+j*(sides+1)+m;
        vertex(p,n,c,uv,base+i,base+i+1,k);
        if(m<sides&&j<rows){
          const below=index+sides+1;
          indices.push(index,below,index+1,index+1,below,below+1);
        }
      }
    }
    // Each tuft follows the same pair of bones as the patch it grows
    // from. Bias the ends in the direction the coat naturally lies.
    const many=tuft;
    for(let i=0;i<many;i++){
      const row=1+Math.floor(random()*(rows-3)),col=Math.floor(random()*sides);
      const start=first+row*(sides+1)+col;
      const f=random(),v=random(),j=row/slices+v/slices,l=min(last-1,Math.floor(j));
      function blend(array,n,k){
        const a=start*n+k,b=(start+sides+1)*n+k;
        return mix(mix(array[a],array[a+n],f),mix(array[b],array[b+n],f),v);
      }
      const n=[0,1,2].map(k=>blend(normals,3,k)),c=[0,1,2].map(k=>blend(colours,3,k));
      const p=[0,1,2].map(k=>blend(points,3,k));
      const id=points.length/3;
      const width=.00024+.00065*random(),bristle=.0031+random()*.006;
      const slide=.0027+.0061*random();
      const shadow=scale(c,.79+.26*random());
      const uv=[blend(tex,2,0),blend(tex,2,1)];
      for(const sign of [1,-1]){
        vertex([p[0]+sign*width*n[1],p[1]-sign*width*n[0],0],n,shadow,uv,base+l,base+l+1,j-l);
      }
      const drift=(random()-.5)*.003;
      vertex([p[0]+n[0]*bristle+n[1]*drift,p[1]+n[1]*bristle-n[0]*drift,0],n,scale(c,1.19),[uv[0],uv[1]+.019],
        base+l,base+l+1,clamp(j-l+slide*last/len));
      indices.push(id,id+1,id+2);
    }
    return frames;
  }
  // The toe knuckles flex independently when the forepaw drapes over the nose.
  function pad(anchor,offset,radii,c,claw=false,flex=null){
    const first=points.length/3;
    const count=claw?6:10,vCount=claw?5:8;
    const idx=anchor.userData.handle;
    for(let j=0;j<=vCount;j++){
      const t=j/vCount,z=-cos(Math.PI*t),r=sin(Math.PI*t);
      for(let k=0;k<=count;k++){
        const a=TAU*k/count,x=r*sin(a),y=r*cos(a),taper=claw?1-.84*t:1-.21*t;
        const n=new T.Vector3(x/radii[0],y/radii[1],z/radii[2]).normalize().toArray();
        const p=[offset[0]+radii[0]*x*taper,offset[1]+radii[1]*y*taper,offset[2]+radii[2]*z];
        if(claw)p[1]-=.008*t*t;
        p[1]=max(.001,p[1]);
        const pigment=scale(c,(.69+.25*y+.127*random())*(1-.46*ramp(.016,.003,p[1])));
        vertex(p,n,pigment,[k/count*.25,.55*t],idx,flex?flex.userData.handle:idx,flex?ramp(.009,.046,p[2]):0);
        if(j<vCount&&k<count){
          const v=first+j*(count+1)+k,b=v+count+1;
          indices.push(v,b,v+1,v+1,b,b+1);
        }
      }
    }
  }
  const legs=[];
  for(let i=0;i<4;i++){
    const forward=i<2;
    const name=(i%2?'Left ':'Right ')+(forward?'fore':'hind');
    const paw=bone(name+' paw',1);
    const digits=forward?bone(name+' digits',1):paw;
    if(forward){
      // Knuckle centre, inside the paw. Both bones share the same bind pose.
      paw.add(digits);digits.position.set(0,.023,.03);
      digits.userData.inv=new T.Matrix4().makeTranslation(0,-.023,-.03);
    }
    const a=forward?1.096:1.006;
    pad(paw,[0,.026,0],[.035*a,.032,.04*a],ivory);
    pad(paw,[0,.012,-.002],[.029*a,.012,.033*a],[.092,.054,.043]);
    if(forward)pad(paw,[0,.028,.023],[.038,.026,.032],ivory,false,digits);
    for(let j=0;j<4;j++){
      const s=j-1.5,x=.018*a*s,z=(.049-.009*abs(s))*a;
      const tint=scale(ivory,.89+.19*random());
      pad(digits,[x,forward?.022:.021,z-(forward?.002:0)],[.0131*a,forward?.023:.021,(forward?.027:.0241)*a],tint);
      pad(digits,[x,.013,z+.021*a],[.0059,.0058,.01],[.376,.227,.101],true);
    }
    legs.push({paw,digits});
  }
  const tail=coat(tailShape,22,2,.421,'Flag',flag,2373);
  const g=new T.BufferGeometry();
  for(const [key,data,n] of [['position',points,3],['normal',normals,3],['uv',tex,2],['color',colours,3],['skinWeight',weight,4]]){
    g.setAttribute(key,new T.Float32BufferAttribute(data,n));
  }
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));
  g.setIndex(indices);
  const {fabric,climate}=coatMaterial(map);
  const mesh=new T.SkinnedMesh(g,fabric);
  mesh.frustumCulled=false;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.358,-.208),1.49);
  mesh.name='Birch • field body';
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh);
  const skeleton=new T.Skeleton(bones,bones.map(b=>b.userData.inv||new T.Matrix4()));
  mesh.bind(skeleton,new T.Matrix4());
  const pelt=connectSkin(group,fabric);
  return {legs,tail,climate,mesh,pelt};
}
