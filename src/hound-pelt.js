import * as T from 'three';
import {fitCollar} from './hound-tack.js';
import {clamp,bell,ramp,mix,random} from './math.js';

// The volume is evaluated only when the game is built in memory. A single
// skin bridges the cheek of the shoulder, rib cage, tuck, haunches, wrists
// and ankles. Different regions of that skin share the same muscle weights.
const V=T.Vector3;
const {sin,cos,abs,min,max,sqrt,floor}=Math;
const voxel=.0057;
const nx=66,ny=119,nz=148;
const sheet=nx*ny,N=sheet*nz;
const x0=-.188,y0=-.019,z0=-.59;
const box=(x,y,z)=>new V(x,y,z);
const smooth=(a,b,k)=>{
  const h=max(0,1-abs(a-b)/k);
  return min(a,b)-.25*k*h*h;
};
const corner=[0,1,nx,nx+1,sheet,sheet+1,sheet+nx,sheet+nx+1];
const edges=[0,1,2,3,4,5,6,7,0,2,1,3,4,6,5,7,0,4,1,5,2,6,3,7];

function coatVolume(){
  const fields=Array.from({length:6},()=>new Float32Array(N).fill(.23));
  // A local ellipsoid measured along each muscle. The narrow band
  // extends past its surface to cover the blend with its neighbours.
  function shape(part,x,y,z,w,h,d,rot=0,k=.034){
    const out=fields[part];
    const c=cos(rot),s=sin(rot),r=min(w,h,d);
    const band=1+.046/r;
    const dx=w*band,dy=band*Math.hypot(h*c,d*s),dz=band*Math.hypot(d*c,h*s);
    const left=max(0,floor((x-dx-x0)/voxel)),right=min(nx,1+Math.ceil((x+dx-x0)/voxel));
    const bottom=max(0,floor((y-dy-y0)/voxel)),top=min(ny,1+Math.ceil((y+dy-y0)/voxel));
    const far=max(0,floor((z-dz-z0)/voxel)),near=min(nz,1+Math.ceil((z+dz-z0)/voxel));
    for(let j=far;j<near;j++){
      const v=z0+voxel*j-z;
      for(let i=bottom;i<top;i++){
        const u=y0+voxel*i-y;
        const base=j*sheet+i*nx;
        const q=((u*c+v*s)/h)**2+((v*c-u*s)/d)**2;
        for(let m=left;m<right;m++){
          const p=base+m;
          const val=(sqrt(q+((x0+voxel*m-x)/w)**2)-1)*r;
          out[p]=smooth(out[p],val,k);
        }
      }
    }
  }
  // Scapular mass, heart, tapered brisket, ribs and warm, narrow flank.
  shape(0,0,.300,-.059,.113,.149,.167,.186);
  shape(0,0,.295,.05,.089,.119,.082,.168,.027);
  shape(0,0,.309,-.162,.108,.127,.137,-.046,.039);
  shape(0,0,.342,-.254,.086,.084,.151,-.064,.042);
  shape(0,0,.314,-.368,.094,.116,.156,.084,.024);
  shape(0,0,.325,-.441,.102,.11,.102,.074,.029);
  shape(0,0,.366,-.423,.083,.07,.081,0,.025);
  shape(0,0,.381,-.48,.052,.048,.056,-.36,.021);
  // Nape and throat meet below the skull behind the moving jaw.
  shape(1,0,.413,.043,.104,.145,.102,.419);
  shape(1,0,.507,.083,.085,.124,.078,.54,.026);
  shape(1,0,.437,.101,.065,.111,.042,.402,.022);
  // Paired sweeps under the ears run from the mastoid to the breast.
  // Bridge the motor points at the base so the collar can roll with it.
  for(const s of [-1,1]){
    shape(1,s*.057,.432,.068,.043,.115,.047,.702,.018);
    shape(1,s*.044,.406,-.014,.043,.09,.046,.627,.024);
  }
  for(const s of [-1,1]){
    const f=s<0?2:3,h=f+2;
    shape(f,s*.075,.354,-.005,.051,.099,.061,-.414);
    shape(f,s*.086,.309,.021,.045,.062,.054,.06,.022);
    shape(f,s*.086,.266,.004,.046,.08,.046,.454,.021);
    shape(f,s*.077,.208,-.019,.039,.061,.043,-.078,.019);
    shape(f,s*.077,.172,-.012,.033,.059,.033,.07,.016);
    shape(f,s*.076,.128,-.003,.025,.067,.028,-.135,.018);
    shape(f,s*.076,.08,.003,.023,.026,.027,0,.012);
    shape(f,s*.076,.057,.009,.022,.034,.024,-.242,.012);
    shape(f,s*.076,.033,.015,.026,.023,.027,0,.011);
    // The hamstring tapers down behind the knee. Its long tendon
    // reaches the heel above the actual hind paw.
    shape(h,s*.079,.311,-.426,.06,.108,.091,-.255);
    shape(h,s*.087,.257,-.39,.055,.091,.073,-.587,.033);
    shape(h,s*.089,.206,-.361,.043,.061,.052,-.158,.022);
    shape(h,s*.087,.183,-.406,.038,.04,.073,-.423,.018);
    shape(h,s*.085,.162,-.448,.031,.077,.028,1.063,.017);
    shape(h,s*.084,.133,-.488,.024,.053,.023,.927,.016);
    shape(h,s*.084,.112,-.504,.024,.026,.03,-.172,.012);
    shape(h,s*.084,.076,-.49,.023,.054,.024,-.366,.012);
    shape(h,s*.084,.039,-.477,.022,.028,.026,-.42,.012);
  }
  const d=new Float32Array(N);
  for(let i=0;i<N;i++){
    let v=fields[0][i];
    for(let part=1;part<6;part++)v=smooth(v,fields[part][i],part===1?.044:.034);
    d[i]=v;
  }
  return {fields,d};
}

// One vertex per surface cell. The four cells sharing a crossed edge
// give a consistently wound quad. No shrink-wrap seams at the shoulder.
function surface(d){
  const ids=new Int32Array(N).fill(-1),positions=[],indices=[],slots=[];
  function quad(i,j,k,flip){
    const a=ids[i],b=ids[i-j],c=ids[i-j-k],e=ids[i-k];
    if(min(a,b,c,e)<0)return;
    if(flip)indices.push(a,c,b,a,e,c);
    else indices.push(a,b,c,a,c,e);
  }
  for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
    const base=z*sheet+y*nx;
    for(let x=1;x<nx-1;x++){
      const i=base+x,a=d[i];
      if(abs(a)>voxel*2.4)continue;
      let px=0,py=0,pz=0,n=0;
      for(let j=0;j<edges.length;j+=2){
        const u=edges[j],v=edges[j+1],p=d[i+corner[u]],q=d[i+corner[v]];
        if((p<0)===(q<0))continue;
        const t=p/(p-q),bit=u^v;
        px+=(u&1)+(bit===1?t:0);
        py+=((u&2)>>1)+(bit===2?t:0);
        pz+=((u&4)>>2)+(bit===4?t:0);
        n++;
      }
      if(!n)continue;
      ids[i]=slots.length;
      slots.push(i);
      positions.push(x0+voxel*(x+px/n),y0+voxel*(y+py/n),z0+voxel*(z+pz/n));
      const inside=a<0;
      if(inside!==(d[i+1]<0))quad(i,nx,sheet,!inside);
      if(inside!==(d[i+nx]<0))quad(i,sheet,1,!inside);
      if(inside!==(d[i+sheet]<0))quad(i,1,nx,!inside);
    }
  }
  // Relax the grid-scale residual while retaining the widths of toes.
  const count=slots.length;
  const agg=new Float32Array(positions.length),degree=new Uint16Array(count);
  for(let pass=0;pass<4;pass++){
    agg.fill(0);degree.fill(0);
    for(let j=0;j<indices.length;j+=3)for(let k=0;k<3;k++){
      const i=indices[j+k],b=indices[j+(k+1)%3];
      degree[i]++;
      for(let q=0;q<3;q++)agg[i*3+q]+=positions[b*3+q];
    }
    for(let i=0;i<positions.length;i++)positions[i]=mix(positions[i],agg[i]/max(1,degree[floor(i/3)]),pass%2?-.31:.62);
  }
  return {positions,indices,slots};
}

// Pigment is anchored to the rest surface. The same white stocking
// stays over its heel while bending and stretching, including wet fur.
function pigment(x,y,z,random){
  const a=abs(x);
  const fine=sin(x*163+y*117+z*79)+.493*sin(y*258-z*237)+.46*cos(x*289+z*304-y*347);
  const rough=cos(29*x+16*y-37*z)+.6*sin(x*63-y*71+48*z)+.28*fine;
  const h=y+.007*rough+.002*fine;
  const white=clamp(ramp(.153,.112,h+.011*rough+.064*(z+.461))+ramp(.022,.091,z+.035*rough-.15*(y-.35))*ramp(.537,.426,h-.624*(z-.121)+.174*a+.009*rough)
    +ramp(.175,.142,h)*ramp(-.233,-.094,z)+ramp(-.12,-.041,z+.083*x)*ramp(.279,.189,h)*.75);
  const blanket=ramp(.234,.306,h+.016*rough+.012*cos(16*z)+.64*(a-.094)**2)
    *ramp(.032,-.043,z+.037*sin(y*34+21*x)+.134*(.37-y)-.042*ramp(.334,.476,y));
  const edge=ramp(.34,.19,h)*ramp(-.03,-.11,z);
  const belly=ramp(.211,.139,h)*ramp(-.082,-.216,z)*ramp(-.481,-.293,z)*ramp(.11,.051,a);
  const dorsal=ramp(-.473,-.355,z+.043*x)*ramp(.135,.012,z);
  const spot=ramp(.919,1.713,rough+.22*fine)*ramp(.273,.081,h);
  const red=[.607+.122*edge,.142+.063*edge,.036+.023*edge];
  const ivory=[1.109,.992,.845],hazel=[.62,.215,.036];
  const tips=ramp(.31,.446,h)*clamp(.34+.26*rough-.14*fine+.31*cos(z*17-31*x));
  const saddle=[.021+.029*(1-dorsal)+.034*tips,.013+.017*tips,.01+.007*tips];
  const grain=(.862+.214*random()+.091*rough+.069*fine)*(1.+.296*belly);
  const russet=ramp(.448,.518,y)*(.63+.29*ramp(.164,.022,z));
  const throat=[.294,.064,.019];
  return red.map((base,c)=>grain*mix(mix(mix(base,throat[c],russet),saddle[c],blanket),mix(ivory[c],hazel[c],.64*spot),white));
}

// Each driver is a rigid transform from the reference skeleton to this
// frame. Rotation is measured about the joint and not the mesh origin.
const vertical=new V(0,1,0),q=new T.Quaternion(),axis=new V(),baseDir=new V(),delta=new V();
const axisTurn=new T.Quaternion();
function driver(b,a,z,start,end,heading,tilt=0,inhale=0){
  q.setFromAxisAngle(vertical,heading);
  baseDir.subVectors(z,a);
  axis.subVectors(end,start);
  // Fit each limb along its rest axis. Preserve cross-section at the
  // elbow and hock even when the shoulder glides or the wrist folds.
  const ds=b.matrixAutoUpdate?0:clamp(axis.length()/baseDir.length(),.8,1.34)-1;
  baseDir.normalize().applyQuaternion(q);
  axis.normalize();
  b.quaternion.setFromUnitVectors(baseDir,axis).multiply(q);
  if(tilt)b.quaternion.premultiply(axisTurn.setFromAxisAngle(axis,tilt));
  b.scale.set(1.+inhale,1.+.226*inhale,1.);
  if(!b.matrixAutoUpdate){
    const e=b.matrix.makeRotationFromQuaternion(b.quaternion).elements;
    baseDir.subVectors(z,a).normalize();
    for(let i=0;i<3;i++){
      const k=ds*axis.getComponent(i);
      e[i]+=k*baseDir.x;e[i+4]+=k*baseDir.y;e[i+8]+=k*baseDir.z;
      e[12+i]=start.getComponent(i)-a.x*e[i]-a.y*e[4+i]-a.z*e[8+i];
    }
    b.matrixWorldNeedsUpdate=true;
  }else b.position.copy(start).sub(delta.copy(a).multiply(b.scale).applyQuaternion(b.quaternion));
}
const barrel=[box(0,.318,-.413),box(0,.333,-.218),box(0,.337,0),box(0,.446,.054),box(0,.54,.106)];
const limb=Array.from({length:4},(_,i)=>{
  const s=i%2?1:-1;
  return i<2?
    [box(.081*s,.336,.023),box(.08*s,.211,-.021),box(.076*s,.076,.003),box(.076*s,.018,.019)]:
    [box(.079*s,.317,-.427),box(.086*s,.192,-.349),box(.084*s,.11,-.505),box(.084*s,.018,-.466)];
});
const fd=new Float32Array(6);
function weights(out,slot,y,z,fields){
  const k=.027;
  let total=0;
  for(let j=0;j<6;j++){
    let f=0;
    for(let c=0;c<8;c++)f+=fields[j][slot+corner[c]];
    fd[j]=Math.exp(-.125*f/k*2.17);
    total+=fd[j];
  }
  out.fill(0);
  const l=ramp(-.408,-.033,z);
  out[0]=fd[0]*(1-l);out[1]=fd[0]*l;
  const upper=ramp(.383,.487,y),nape=ramp(.294,.431,y);
  out[1]+=fd[1]*(1-nape);
  out[2]=fd[1]*nape*(1-upper);
  out[3]=fd[1]*nape*upper;
  for(let i=0;i<4;i++){
    const h=fd[2+i];
    if(h<total*.0001)continue;
    const fore=i<2;
    const cap=ramp(.283,.384,y-(fore?.081:-.091)*(z+(fore?0:.41)));
    out[fore?1:0]+=cap*h;
    const a=ramp(fore?.178:.154,fore?.252:.243,y+(fore?-.084:.112)*(z+(fore?.02:.355)));
    const b=ramp(fore?.113:.145,fore?.055:.072,y);
    const start=4+3*i;
    out[start]=(1-cap)*a*h;
    out[start+1]=(1-cap)*(1-a)*(1-b)*h;
    out[start+2]=(1-cap)*(1-a)*b*h;
  }
}
export function connectSkin(group,material){
  const {fields,d}=coatVolume();
  const {positions,indices,slots}=surface(d);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const n=Array.from(g.attributes.normal.array);
  const weightsAt=new Float32Array(16),bones=[],fractions=[],colour=[],uv=[];
  const rand=random(21917);
  for(let i=0;i<slots.length;i++){
    const x=positions[i*3],y=positions[i*3+1],z=positions[i*3+2];
    weights(weightsAt,slots[i],y,z,fields);
    const base=bones.length;
    let sum=0;
    for(let j=0;j<4;j++){
      let top=0;
      for(let k=1;k<16;k++)if(weightsAt[k]>weightsAt[top])top=k;
      bones.push(top);fractions.push(weightsAt[top]);sum+=weightsAt[top];weightsAt[top]=0;
    }
    for(let j=0;j<4;j++)fractions[base+j]/=sum;
    colour.push(...pigment(x,y,z,rand));
    uv.push(3.4*x+4.39*z+.112*sin(y*31+z*7),4.31*y-2.31*x+.103*sin(z*19-y*8));
  }
  // Short, tapered guard hairs break the outline in a low raking sun.
  // Skin both tips with the same four joints as the root of each hair.
  for(let j=0;j<12600;j++){
    const i=floor(rand()*slots.length),start=positions.length/3;
    const nx=n[3*i],ny=n[i*3+1],nz=n[i*3+2];
    const run=.0027+.0079*rand(),lift=.0016+.0031*rand(),r=.00027+.00056*rand();
    const t=ramp(.37,.19,positions[3*i+1]);
    const nap=ramp(.356,.483,positions[3*i+1])*ramp(-.104,.045,positions[3*i+2]);
    for(let w=-1;w<=1;w++){
      const end=w===0;
      const dx=end?nx*lift:.31*r*w;
      const dy=end?ny*lift-run*(.29+.63*t+.82*nap):r*w*(1.-t);
      const dz=end?nz*lift-run*(1-t-.43*nap):r*w*t;
      positions.push(positions[3*i]+dx,positions[3*i+1]+dy,positions[3*i+2]+dz);
      n.push(nx,ny,nz);
      const light=end?1.18:.94;
      for(let k=0;k<3;k++)colour.push(colour[3*i+k]*light);
      uv.push(uv[2*i],uv[2*i+1]+(end?.024:0));
      for(let k=0;k<4;k++){
        bones.push(bones[4*i+k]);fractions.push(fractions[4*i+k]);
      }
    }
    indices.push(start,start+1,start+2);
  }
  for(const [key,data,size] of [['position',positions,3],['normal',n,3],['color',colour,3],['uv',uv,2],['skinWeight',fractions,4]]){
    g.setAttribute(key,new T.Float32BufferAttribute(data,size));
  }
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4));
  g.setIndex(indices);
  const bonesList=Array.from({length:16},(_,i)=>{
    const b=new T.Bone();
    if(i>=4)b.matrixAutoUpdate=false;
    b.name=i<4?['Haunch','Chest','Neck','Nape'][i]:'Limb '+(i-4);
    group.add(b);
    return b;
  });
  const skin=new T.SkinnedMesh(g,material);
  skin.frustumCulled=false;skin.castShadow=skin.receiveShadow=true;
  skin.name='Birch • continuous coat';
  skin.boundingSphere=new T.Sphere(new V(),1.43);
  group.add(skin);
  skin.bind(new T.Skeleton(bonesList,bonesList.map(()=>new T.Matrix4())),new T.Matrix4());
  fitCollar(group,skin,(p,links,ratio)=>{
    const x=clamp((p.x-x0)/voxel,0,nx-1.001),y=clamp((p.y-y0)/voxel,0,ny-1.001),z=clamp((p.z-z0)/voxel,0,nz-1.001);
    const i=floor(x)+nx*floor(y)+sheet*floor(z);
    if(links){
      weights(weightsAt,i,p.y,p.z,fields);
      const sum=weightsAt[0]+weightsAt[1]+weightsAt[2]+weightsAt[3];
      links.push(0,1,2,3);
      for(let j=0;j<4;j++)ratio.push(weightsAt[j]/sum);
      return 0;
    }
    const u=x-floor(x),v=y-floor(y),w=z-floor(z);
    return mix(mix(mix(d[i],d[i+1],u),mix(d[i+nx],d[i+nx+1],u),v),
      mix(mix(d[i+sheet],d[i+sheet+1],u),mix(d[i+sheet+nx],d[i+sheet+nx+1],u),v),w);
  });
  const waist=new V();
  function update(hips,chest,neck,legs,front,rear,lean,sway,breath){
    waist.lerpVectors(hips,chest,.47);
    waist.y+=.009;
    driver(bonesList[0],barrel[0],barrel[1],hips,waist,rear,sway);
    driver(bonesList[1],barrel[2],barrel[1],chest,waist,front,-lean,breath*4.69);
    driver(bonesList[2],barrel[2],barrel[3],chest,neck[0],front);
    driver(bonesList[3],barrel[4],barrel[3],neck.at(-1),neck[0],front);
    for(const leg of legs){
      const i=leg.i,b=limb[i],j=4+3*i,heading=leg.front?front:rear;
      driver(bonesList[j],b[0],b[1],leg.shoulder,leg.joint,heading);
      driver(bonesList[j+1],b[1],b[2],leg.joint,leg.wrist,heading);
      driver(bonesList[j+2],b[3],b[2],leg.toe,leg.wrist,leg.yaw);
    }
    skin.boundingSphere.center.copy(chest);
  }
  return {update,skin};
}
