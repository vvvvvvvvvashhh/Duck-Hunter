import * as T from 'three';

// Each bending leaf has three stations on its midrib. They are read only
// close to the dog. An unused neighbour of the random phase is enough to
// give each blade a unique address, including on its dew drops and spray.
export function midribs(rows){
  const data=new Uint16Array(32768*12),used=new Uint8Array(32768);
  const half=T.DataUtils.toHalfFloat;
  const rings=new Uint16Array(40);
  let assigned=0;
  for(const {g} of rows){
    const a=g.attributes,p=a.position.array,u=a.plant.array,h=a.habit.array;
    let current=0;
    for(let i=0;i<a.position.count;){
      const first=i;
      let n=0;
      do{
        if(u[i*4+2]===-1)rings[n++]=i;
        i++;
      }while(i<a.position.count&&(u[i*4+3]!==0||u[i*4+2]!==-1));
      if(u[(i-1)*4+2]===0)rings[n++]=i-1;
      const k=first*4;
      // Leaves attached to a small flowering stem follow its bend.
      if(h[k+3]<0){
        for(let j=first;j<i;j++)h[j*4+2]=current;
        continue;
      }
      if(assigned++>=used.length)throw new RangeError('Sedge midrib table is full');
      current=h[k+2];
      while(used[current])current=(current+1)&32767;
      used[current]=1;
      for(let j=first;j<i;j++)h[j*4+2]=current;
      const width=rings[1]-rings[0];
      let top=0;
      for(let j=1;j<n;j++)if(p[rings[j]*3+1]>p[rings[top]*3+1])top=j;
      top=Math.max(2,top);
      let mid=1;
      while(mid<top-1&&u[rings[mid]*4+3]<.604*u[rings[top]*4+3])mid++;
      for(let station=0;station<3;station++){
        const j=rings[station===0 ? mid:station===1 ? top:n-1];
        const l=(j*3),r=Math.min(i-1,j+width-1)*3;
        const slot=current*12+station*4;
        data[slot]=half((p[l]+p[r])*.5-u[k]);
        data[slot+1]=half((p[l+1]+p[r+1])*.5);
        data[slot+2]=half((p[l+2]+p[r+2])*.5-u[k+1]);
        data[slot+3]=half(u[j*4+3]);
      }
    }
  }
  const map=new T.DataTexture(data,384,256,T.RGBAFormat,T.HalfFloatType);
  map.name='Sedge midribs';
  map.needsUpdate=true;
  return map;
}

export const contactShader=/* glsl */`
  uniform sampler2D uMidribs;
  // Project the moving midrib onto the plane of the animal. The third
  // channel fades pressure behind the muzzle or beyond the contact patch.
  vec3 bentStation(vec4 section,vec2 root,vec2 tilt,vec2 body,float angle,float cs){
    vec2 sway=tilt*section.w;
    vec2 xz=root+section.xz+section.y*sway+body*section.w;
    float y=section.y-max(-.069,dot(section.xz+.5*section.y*sway,sway));
    float dz=xz.y-uDog.y;
    float ahead=(dz+angle*(xz.x-uDog.x))*cs;
    float k=(uDog.y-cameraPosition.z)/(xz.y-cameraPosition.z);
    return vec3((xz.x-uDog.x-dz*angle)*cs*k,mix(cameraPosition.y,y,k),ahead);
  }

  // Elliptical lower arcs of the muzzle and the hanging duck. Only the
  // depth of intrusion is needed; no vertex is placed on either surface.
  vec2 intrusion(vec3 p,vec3 shape){
    vec2 d=vec2(p.x+.009,p.x*uBird.x-uBill.x+shape.x);
    vec2 offset=d*vec2(5.66,shape.y);
    vec2 h=p.y-vec2(uRoute.w,uBill.y-shape.z)-offset*offset*vec2(.121,.213);
    vec2 touch=1.-smoothstep(vec2(.69),vec2(1.34),abs(offset));
    vec2 fore=smoothstep(vec2(-.082,uBill.z-.198),vec2(.122,uBill.z-.016),vec2(p.z));
    vec2 impact=fore*touch*max(h,vec2(0.));
    if(uSecondBill.w>.001){
      float other=(p.x-uSecondBill.x+shape.x)*shape.y;
      float dy=p.y-uSecondBill.y+shape.z-other*other*.201;
      float overlap=smoothstep(uSecondBill.z-.198,uSecondBill.z-.016,p.z)*(1.-smoothstep(.69,1.34,abs(other)));
      impact.y=max(impact.y,dy*overlap*uSecondBill.w);
    }
    return (1.-smoothstep(1.23,1.73,p.z))*impact;
  }

  vec3 drape(float seed,float s,vec2 root,vec2 lean,vec2 body,float angle,float base){
    float cs=inversesqrt(1.+angle*angle);
    int key=int(seed*32767.+.5);
    ivec2 slot=ivec2((key&127)*3,key>>7);
    vec4 top=texelFetch(uMidribs,slot+ivec2(1,0),0);
    vec3 a=bentStation(texelFetch(uMidribs,slot,0),root,lean,body,angle,cs);
    vec3 b=bentStation(top,root,lean,body,angle,cs);
    vec3 c=bentStation(texelFetch(uMidribs,slot+ivec2(2,0),0),root,lean,body,angle,cs);
    // How a leaf falls depends on the direction it was already curling.
    // A crossing leaf yields further than a stiff short upright sheath.
    float crosswise=clamp((c.x-a.x)*2.44,-1.,1.);
    vec3 shape=vec3(.023*(seed-.5),6.34+1.65*seed,.018+.027*abs(crosswise));
    vec2 force=max(max(intrusion(a,shape),intrusion(b,shape)),intrusion(c,shape));
    force=max(force,max(intrusion((a+b)*.5,shape),intrusion((b+c)*.5,shape)));
    force*=vec2(uDog.z,uRoute.y);
    float dip=max(force.x,1.199*force.y);
    float where=force.y/(force.x+force.y+.017);
    float radial=.33*base+.41*a.x+.26*b.x;
    float tipX=uBird.x*uBill.x;
    if(uSecondBill.w>.001&&abs(radial-uSecondBill.x)<abs(radial-tipX))tipX=uSecondBill.x;
    radial-=where*tipX;
    float away=radial*inversesqrt(.0049+radial*radial);
    float t=s/max(.53,top.w);
    float stiff=.351-.184*where;
    float flexion=t*t/(stiff+(1.-stiff)*t*t);
    float yieldToSide=abs(away)*(.46+.31*where);
    float arc=dip*flexion;
    float down=arc*(.993+.397*seed)*(1.-.287*yieldToSide);
    float slide=arc*((.174+.174*seed)*away+.071*crosswise);
    return vec3(slide,-down,arc*(.34+.167*seed));
  }

  vec3 brushMuzzle(vec3 p,float angle,float s,float seed){
    float cs=inversesqrt(1.+angle*angle);
    float dz=p.z-uDog.y;
    float ahead=(dz+angle*(p.x-uDog.x))*cs;
    float k=(p.z-cameraPosition.z)/(uDog.y-cameraPosition.z);
    float x=(p.x-uDog.x-dz*angle)*cs+.009;
    float y=p.y-mix(cameraPosition.y,uRoute.w,k);
    float g=5.8*x;
    float pressure=max(0.,y-.5*x*g+.079+.046*(seed-.5)+.024*s*s);
    float slip=pressure*pressure/((pressure+.084)*(1.+g*g));
    slip*=uDog.z*smoothstep(-.12,.07,ahead)*(1.-smoothstep(1.22,1.68,ahead));
    return vec3(.7*g,-1.,.227)*slip;
  }

  // A brief gust can swing a blade through the gap between two samples.
  // Ease it around the underside of the bill along the surface normal.
  // The tangent term keeps high, slanted ends instead of a vertical cut.
  vec3 brushTip(vec3 p,float angle,float seed,vec2 root,vec3 tip){
    float cs=inversesqrt(1.+angle*angle);
    float dz=p.z-uDog.y;
    float ahead=(dz+angle*(p.x-uDog.x))*cs;
    float k=(p.z-cameraPosition.z)/(uDog.y-cameraPosition.z);
    float x=(p.x-uDog.x-dz*angle)*cs-tip.x*k;
    float y=p.y-mix(cameraPosition.y,tip.y,k);
    float tangent=clamp(1.41*(p.x-root.x)+.41*(seed-.5),-.417,.417);
    float slope=(15.4+8.6*seed)*x;
    float g=slope+tangent;
    float overlap=max(0.,y-x*(.5*slope+tangent)+.044+.026*seed);
    float slide=overlap*overlap/((overlap+.039)*(1.+g*g));
    slide*=uRoute.y*smoothstep(tip.z-.126,tip.z-.013,ahead)*(1.-smoothstep(1.26,1.71,ahead));
    return vec3(g,-1.,.23)*slide;
  }
  vec3 brushBill(vec3 p,float angle,float seed,vec2 root){
    return brushTip(p,angle,seed,root,vec3(uBird.x*uBill.x,uBill.yz));
  }
`;
