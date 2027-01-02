import * as T from 'three';

// Temporal supersampling confined to the projected bounds of a bird. Each
// tile is a complete, depth-tested 3D rendering at a different instant with
// its own wrist, elbow, feather and head transforms. Resolve in linear
// light before applying the photographic response.
const jitter=[[-.125,-.375],[.375,-.125],[-.375,.125],[.125,.375]];
// Opposite pairs cancel the spatial and temporal centroids. Every row and
// column of the eight-sample pattern is visited once. The shutter ramps
// yield exact binary fractions and sum to one, including coverage.
const fine=[[1,3],[-7,-5],[5,-1],[-3,7],[3,-7],[-5,1],[7,5],[-1,-3]]
  .map(([x,y])=>[x/16,y/16]);
const middle=[[1,5],[-5,-1],[3,-3],[-3,3],[5,1],[-1,-5]]
  .map(([x,y])=>[x/12,y/12]);
const weights={4:[45,83,83,45],6:[24,46,58,58,46,24],8:[15,30,39,44,44,39,30,15]};
const moving=['glide','fall','bank','launch','alarm','call','dive','press','turnLead','rudder'];

// Reuse a single scratch atlas for the flock. Pack up to four complete
// instants per resolve, without exceeding the full 1536² tile budget.
// Only the premultiplied, depth-free integration survives for each bird.
// Allocate in steps so changing wing spans don't resize the FBO each frame.
function fit(target,w,h,hdr,depth){
  const width=Math.max(target?.width||0,Math.ceil(w/128)*128);
  const height=Math.max(target?.height||0,Math.ceil(h/128)*128);
  if(!target)target=new T.WebGLRenderTarget(width,height,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    colorSpace:hdr?T.LinearSRGBColorSpace:T.SRGBColorSpace,
    depthBuffer:depth,generateMipmaps:false
  });
  else target.setSize(width,height);
  target.viewport.set(0,0,w,h);
  target.scissor.set(0,0,w,h);
  target.scissorTest=true;
  return target;
}
function integrate(){
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{photo:{value:null},weight:{value:new T.Vector4()},pitch:{value:new T.Vector2()}},
    transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,
    depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D photo;
      uniform vec4 weight;
      uniform vec2 pitch;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy),d=ivec2(pitch);
        vec4 c=texelFetch(photo,p,0)*weight.x;
        if(weight.y>0.)c+=texelFetch(photo,p+ivec2(d.x,0),0)*weight.y;
        if(weight.z>0.)c+=texelFetch(photo,p+ivec2(0,d.y),0)*weight.z
                           +texelFetch(photo,p+d,0)*weight.w;
        gl_FragColor=c;
      }`
  }));
  mesh.frustumCulled=false;
  return mesh;
}
function zone(scene){
  const u={tiles:{value:null},bounds:{value:new T.Vector4()},depth:{value:0},fill:{value:new T.Vector2(1,1)},resolved:{value:false}};
  const mat=new T.ShaderMaterial({
    transparent:true,premultipliedAlpha:true,depthWrite:true,
    uniforms:u,
    vertexShader:`
      uniform vec4 bounds;
      uniform float depth;
      varying vec2 v;
      void main(){
        v=uv;
        gl_Position=vec4(bounds.xy+position.xy*bounds.zw,depth,1.);
      }`,
    fragmentShader:`
      uniform sampler2D tiles;
      uniform vec2 fill;
      uniform bool resolved;
      varying vec2 v;
      void main(){
        vec4 c;
        if(resolved){
          vec2 last=fill-.5/vec2(textureSize(tiles,0));
          c=texture2D(tiles,min(v*fill,last));
        }else{
          vec2 a=.5*v*fill;
          c=.25*(texture2D(tiles,a)+texture2D(tiles,a+vec2(.5,0.))+
                 texture2D(tiles,a+vec2(0.,.5))+texture2D(tiles,a+vec2(.5)));
        }
        if(c.a<.0005)discard;
        gl_FragColor=c;
        #include <colorspace_fragment>
      }`
  });
  const panel=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  panel.name='Flight exposure';panel.frustumCulled=false;
  panel.visible=false;panel.renderOrder=12;
  scene.add(panel);
  return {u,panel,target:null,pose:new T.Vector3(),saved:new T.Vector3(),time:-2,phase:0,
    rotation:new T.Euler(),lastRotation:new T.Euler(),previous:{},fast:false};
}
export function createExposure(scene,camera,renderer,flight,hunt){
  const cam=new T.PerspectiveCamera(),coords=new T.Vector3(),adjust=new T.Matrix4();
  const zones=flight.birds.map(()=>zone(scene));
  const velocity=new T.Vector3(),clearColor=new T.Color();
  const state={phase:0,glide:0,fall:0,wind:0};
  const turn=new T.Vector3(),delta={},eye=new T.Vector3(),now=new T.Vector3(),point=new T.Vector3();
  const tips=Array.from({length:10},()=>new T.Vector3());
  let enabled=true,scratch=null,resolve=null,format=0,samples=0,passes=0;

  // The rig's head frame is in millimetres. Tracking the midpoint between
  // the eyes compensates for most translation while keeping a little drift.
  function sight(a,out){
    out.set(265,52,0).applyMatrix4(a.group.children[0].material.uniforms.headFrame.value);
    if(a.state.hen)out.x-=7.2;
    return out.multiplyScalar(a.group.scale.x*(a.state.hen?.000946:.001)).applyQuaternion(a.group.quaternion)
      .add(a.group.position).project(camera);
  }
  function pose(a,z,seconds,elapsed,phaseDelta,measure=false){
    const f=seconds/elapsed,r=z.rotation;
    a.group.position.copy(z.pose).addScaledVector(velocity,f);
    a.group.rotation.set(r.x+turn.x*f,r.y+turn.y*f,r.z+turn.z*f,r.order);
    state.phase=a.state.phase+phaseDelta*f;
    for(const k of moving)state[k]=(a.state[k]??0)+delta[k]*f;
    a.update(hunt.t+seconds,0,state,measure);
    sight(a,now);
  }
  // Measure projected travel on the live skeleton at the two ends of the
  // proposed shutter. A stroke reversal can be much slower than mid-beat.
  function travel(a,z,dt,elapsed,phaseDelta,W,H){
    let span=0;
    for(const sign of [-1,1]){
      pose(a,z,sign*dt*.5,elapsed,phaseDelta,true);
      let j=0;
      for(const wing of a.wings)for(const v of wing){
        point.copy(v).multiplyScalar(a.group.scale.x).applyQuaternion(a.group.quaternion).add(a.group.position).project(camera);
        point.x-=now.x;point.y-=now.y;
        const prev=tips[j++];
        if(sign<0)prev.copy(point);
        else span=Math.max(span,Math.hypot((point.x-prev.x)*W*.5,(point.y-prev.y)*H*.5));
      }
    }
    return span;
  }
  function begin(dims,rate=1){
    const {quality,width:W,height:H}=dims;
    const high=quality===2,ultra=quality===3;
    const limit=ultra?1536:Math.min(high?1728:1216,Math.max(352,Math.ceil(H*(high?.94:.859)/32)*32));
    const use=enabled&&quality!==1&&(ultra||dims.ss>=.82);
    const mode=ultra?(dims.hdr?2:1):dims.displayHDR?3:0;
    if(mode!==format){
      scratch?.dispose();scratch=null;
      if(resolve)resolve.material.uniforms.photo.value=null;
      for(const z of zones){
        z.target?.dispose();z.target=null;z.u.tiles.value=null;
        z.u.resolved.value=ultra;z.time=-2;
      }
      format=mode;
    }
    const alpha=renderer.getClearAlpha();
    const prior=renderer.getClearColor(clearColor);
    const auto=renderer.autoClear;
    samples=passes=0;
    const display=H/(dims.outH||H);
    for(const b of hunt.birds){
      const a=flight.birds[b.slot],z=zones[b.slot];
      const {group}=a;
      z.panel.visible=false;
      if(!group.visible){z.time=-2;continue}
      const elapsed=hunt.t-z.time;
      velocity.subVectors(group.position,z.saved);
      const phaseDelta=b.phase-z.phase;
      z.saved.copy(group.position);z.phase=b.phase;z.time=hunt.t;
      if(ultra){
        const r=z.rotation.copy(group.rotation),prev=z.lastRotation;
        turn.set(r.x-prev.x,Math.atan2(Math.sin(r.y-prev.y),Math.cos(r.y-prev.y)),r.z-prev.z);
        prev.copy(r);
        for(const k of moving){
          const value=a.state[k]??0;
          delta[k]=value-(z.previous[k]??value);
          z.previous[k]=value;
        }
      }
      if(!use||elapsed<(ultra?.0001:.002)||elapsed>.094||Math.abs(phaseDelta)>4||velocity.lengthSq()>1.0)continue;
      const p=coords.copy(group.position).project(camera);
      const pixelsPerM=H*camera.projectionMatrix.elements[5]*.5/a.capsules[0][2].depth;
      let exposure=(high?.00472:.00404)*Math.sqrt(rate)*Math.min(1,590/Math.max(498,pixelsPerM));
      let move=pixelsPerM*(Math.abs(phaseDelta)*.49*group.scale.x*(1-b.glide)*(1-b.fall)+velocity.length())*exposure/elapsed;
      if((!ultra&&move<1.14)||Math.abs(p.x)>1+pixelsPerM/W||Math.abs(p.y)>1+pixelsPerM/H)continue;
      // Crop to the three live body paths in image space. A square
      // surrounding the entire possible wingspan would downsample the
      // eyes and bill even on a tightly framed gliding bird.
      let x1=W,y1=H,x2=0,y2=0;
      for(const line of a.capsules)for(const point of line){
        const x=point.x*W/hunt.aspect,y=(1-point.y)*H,r=point.r*H;
        x1=Math.min(x1,x-r);y1=Math.min(y1,y-r);
        x2=Math.max(x2,x+r);y2=Math.max(y2,y+r);
      }
      const pad=Math.ceil(12+pixelsPerM*.092+(ultra?11:move*.53));
      x1=Math.max(-12,Math.floor(x1-pad));x2=Math.min(W+12,Math.ceil(x2+pad));
      y1=Math.max(-12,Math.floor(y1-pad));y2=Math.min(H+12,Math.ceil(y2+pad));
      if(x2<=x1||y2<=y1)continue;
      const coverX=x2-x1,coverY=y2-y1;
      const tileX=Math.min(limit,coverX),tileY=Math.min(limit,coverY);
      // The four quadrants only need to hold the projected rectangle of
      // THIS bird. Grow in coarse steps and reuse the capacity between
      // waves. Do not reserve three full-screen atlases for a small flock.
      let strideX=limit,strideY=limit;
      if(!ultra){
        const padded=n=>Math.min(limit,Math.max(384,Math.ceil(n*1.24/128)*128));
        const oldX=z.target?.width/2||0,oldY=z.target?.height/2||0;
        strideX=oldX>=tileX?oldX:padded(tileX);
        strideY=oldY>=tileY?oldY:padded(tileY);
        if(!z.target){
          z.target=new T.WebGLRenderTarget(strideX*2,strideY*2,{
            colorSpace:dims.displayHDR?T.LinearSRGBColorSpace:T.SRGBColorSpace,
            type:dims.displayHDR?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true,generateMipmaps:false,
            minFilter:T.LinearFilter,magFilter:T.LinearFilter
          });
          z.u.tiles.value=z.target.texture;
        }else if(strideX!==oldX||strideY!==oldY){
          z.target.setSize(2*strideX,2*strideY);
        }
      }
      const sizeX=coverX/W,sizeY=coverY/H;
      const centerX=(x1+x2)/W-1,centerY=(y1+y2)/H-1;
      z.u.bounds.value.set(centerX,centerY,sizeX,sizeY);
      z.u.depth.value=p.z;
      z.pose.copy(group.position);
      z.panel.position.copy(z.pose);
      cam.copy(camera);
      renderer.setClearColor(0,0);
      renderer.autoClear=false;
      Object.assign(state,a.state);
      const pack=tileX<=768&&tileY<=768?4:1;
      if(ultra){
        resolve??=integrate();
        const side=pack===4?2:1;
        scratch=fit(scratch,tileX*side,tileY*side,dims.hdr,true);
        resolve.material.uniforms.pitch.value.set(tileX,tileY);
        z.target=fit(z.target,tileX,tileY,dims.hdr,false);
        z.u.tiles.value=z.target.texture;
        z.u.fill.value.set(tileX/z.target.width,tileY/z.target.height);
        resolve.material.uniforms.photo.value=scratch.texture;
        sight(a,eye);
        exposure=.0048*Math.sqrt(rate);
        move=travel(a,z,exposure,elapsed,phaseDelta,W,H);
        // Choose the shutter rate in displayed pixels, after spatial
        // supersampling. A gliding far bird needs fewer time samples.
        const travelPx=move/display;
        // The same shutter interval is integrated on all three paths.
        // Change only the quadrature order, with hysteresis on reversals.
        z.fast=travelPx>(z.fast?6.45:7.55);
        z.brisk=travelPx>(z.brisk?3.24:4.24);
        // Keep the intervals between moving primaries small even at 6x zoom.
        const span=Math.min(15,Math.max(9,13*display));
        exposure*=Math.min(1,span/Math.max(.001,move));
      }else{
        z.u.fill.value.set(tileX/strideX,tileY/strideY);
        renderer.setRenderTarget(z.target);
        renderer.setScissorTest(true);
      }
      const offsets=ultra?(z.fast?fine:z.brisk?middle:jitter):jitter,count=offsets.length;
      samples=Math.max(samples,count);passes+=count;
      for(let i=0;i<count;i++){
        const seconds=((i+.5)/count-.5)*exposure;
        let cx=centerX,cy=centerY;
        if(ultra){
          pose(a,z,seconds,elapsed,phaseDelta);
          const dx=now.x-eye.x,dy=now.y-eye.y;
          const track=1-Math.min(.18,.75/Math.max(.001,Math.hypot(dx*W,dy*H)));
          cx+=track*dx;cy+=track*dy;
          const tile=i%pack;
          if(tile===0){
            renderer.setRenderTarget(scratch);
            renderer.clear();
          }
          renderer.setViewport((tile&1)*tileX,(tile>>1)*tileY,tileX,tileY);
        }else{
          const fraction=seconds/elapsed;
          group.position.copy(z.pose).addScaledVector(velocity,fraction);
          state.phase=b.phase+phaseDelta*fraction;
          a.update(hunt.t+seconds,0,state,false);
          const x=(i%2)*strideX,y=(i>>1)*strideY;
          renderer.setViewport(x,y,tileX,tileY);
          renderer.setScissor(x,y,Math.min(tileX+1,strideX),Math.min(tileY+1,strideY));
        }
        adjust.set(1/sizeX,0,0,-cx/sizeX+2*offsets[i][0]/tileX,
          0,1/sizeY,0,-cy/sizeY+2*offsets[i][1]/tileY,
          0,0,1,0, 0,0,0,1);
        cam.projectionMatrix.multiplyMatrices(adjust,camera.projectionMatrix);
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        if(!ultra)renderer.clear();
        renderer.render(group,cam);
        if(ultra&&((i+1)%pack===0||i===count-1)){
          renderer.setRenderTarget(z.target);
          if(i<pack)renderer.clear(true,false,false);
          const j=i-i%pack,w=weights[count];
          resolve.material.uniforms.weight.value.set(w[j],j<i?w[j+1]:0,j+2<=i?w[j+2]:0,j+3<=i?w[j+3]:0).multiplyScalar(1/256);
          renderer.render(resolve,cam);
        }
      }
      group.position.copy(z.pose);
      if(ultra){
        group.rotation.copy(z.rotation);
        group.updateMatrixWorld(true);
      }
      a.update(hunt.t,0,a.state);
      group.visible=false;
      z.panel.visible=true;
    }
    if(passes){
      renderer.setScissorTest(false);
      renderer.setRenderTarget(null);
      renderer.setViewport(0,0,dims.outW||W,dims.outH||H);
      renderer.setClearColor(prior,alpha);
      renderer.autoClear=auto;
    }
  }
  function end(){
    for(let i=0;i<zones.length;i++){
      if(zones[i].panel.visible){
        flight.birds[i].group.visible=true;
        zones[i].panel.visible=false;
      }
    }
  }
  function bytes(rt){
    return rt?rt.width*rt.height*((rt.texture.type===T.HalfFloatType?8:4)+(rt.depthBuffer?4:0)):0;
  }
  return {begin,end,setEnabled:v=>enabled=v,get samples(){return samples},get passes(){return passes},
    get bytes(){return zones.reduce((sum,z)=>sum+bytes(z.target),bytes(scratch))}};
}
