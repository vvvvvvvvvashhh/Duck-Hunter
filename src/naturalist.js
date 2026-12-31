import * as T from 'three';
import {ramp,mix,damp,clamp,fovSpan} from './math.js';
import {location} from './fall.js';

// The inserts between flights use the same scene, shutter, focus and
// interaction as the player. Frame a real moving point in world space.
// Track it in the uncropped frame to avoid feedback from camera.view.
export function createNaturalist(hunt,camera,optics,subjects){
  const {flowers,bug,wildlife,starlings}=subjects;
  const o=optics;
  const xyz=new T.Vector3(),hand=new T.Vector3();
  let kind='',lastBuzz=-2,handPat=-3;
  let filmX=.5,filmY=.5,depth=4,factor=1,weight=0;
  let startleAt=-8,placeX=.5,placeY=.5;
  const api={update,respond,bring,fire,portraits,impact,descend,depth:0,weight:0,target:'',sniff:0,snoutDepth:3.62,
    dropFocus:0,dropDepth:4.5,bug};
  let trail=null,flightStart=0,scale=1,release=0;
  // Follow only a finished single shot, never a pair of active targets.
  // Use its ballistic curve for the rack of focus and the pan, then
  // blend into the dog's line as the reeds close over the landing.
  function impact(b){
    trail=null;
    if(!o.follow||o.zoom||o.k>1.65||hunt.active()||hunt.retrievals.length!==1||!b.solo)return;
    trail=b.path;flightStart=b.hitAt;
    scale=b.index===0?.526:b.index===2?.597:b.index===5?.421:.328;
    scale+=.155*ramp(.743,1.74,hunt.aspect);
    release=1;
  }
  function descend(dt){
    api.dropFocus=0;
    if(!trail)return;
    const age=hunt.time-flightStart,land=trail.time;
    if(age<0||age>land+.336||hunt.mode!=='play'||hunt.active()){trail=null;return}
    if(!o.follow||o.zoom||release<.999)release=damp(release,0,19,dt);
    if(release<.001){trail=null;return}
    const weight=ramp(.032,Math.min(land*.64,.396),age)*ramp(land+.32,land-.181,age);
    if(weight<=0)return;
    location(trail,clamp(age+.032,0,land),xyz);
    xyz.applyMatrix4(camera.matrixWorldInverse);
    const z=-xyz.z;
    if(z<.3)return;
    const px=.5+xyz.x/(z*fovSpan*hunt.aspect),py=.5-xyz.y/(z*fovSpan);
    const u=ramp(.02,land,age);
    const ax=clamp(px+.075*(px-.5)+.051*trail.vx);
    const gain=(o.k-1)*(1-weight),reach=scale*weight;
    // Anticipate the highest wing across the whole tumble, allowing
    // for a wing half-span and the toolbar. Lead the landing vertically
    // only once the bird has enough room to descend in the shot.
    const margin=.078+.505*(1+reach)/(z*fovSpan);
    const ay=clamp(Math.min(py+.052-.126*u,py+(py-margin)/Math.max(.004,reach)));
    o.k=1+gain+reach;
    o.x=(gain*o.x+reach*ax)/(gain+reach);
    o.y=(gain*o.y+reach*ay)/(gain+reach);
    api.dropFocus=weight;api.dropDepth=z;
    o.nature=Math.max(o.nature,.412*weight);
  }
  let beak=0,tipX=.5,tipY=.727;
  // A telephoto shot needs room ahead of the beak. The dog instead
  // looks into the lens. Track the tip of the moving nose with a lag,
  // letting the face tilt independently of the framing and focus.
  function portraits(dt){
    const {aspect:a,t,weather:w}=hunt,b=hunt.birds[0];
    const call=t-hunt.whistleAt;
    const active=hunt.mode==='demo'&&o.follow&&!o.zoom;
    const reach=active?ramp(.254,1.02,call)*ramp(2.321,1.38,call):0;
    const see=active&&b.state==='fly'&&hunt.introCycle===1&&o.cine<.135&&call>2.713;
    const p=see?b.age/b.duration:0;
    const fly=see?ramp(.268,.492,p)*ramp(.808,.604,p)*ramp(9.1,8.15,w.clock):0;
    api.sniff=damp(api.sniff,reach,o.zoom?29:14.63,dt);
    beak=damp(beak,fly,o.zoom?29:13.42,dt);
    if(api.sniff<.0002)api.sniff=0;
    if(beak<.0002)beak=0;
    if(!(api.sniff||beak))return;
    let dst=1,px=.5,py=.5,h=.5,v=.5,blend;
    if(api.sniff>.0002){
      subjects.nose.getWorldPosition(xyz).applyMatrix4(camera.matrixWorldInverse);
      const z=-xyz.z;
      if(z<.2)return;
      const fx=.5+xyz.x/(z*fovSpan*a),fy=.5-xyz.y/(z*fovSpan);
      const target=api.sniff<.022?56:8.2;
      tipX=damp(tipX,fx,target,dt);
      tipY=damp(tipY,fy,target,dt);
      api.snoutDepth=z+.079*ramp(1.074,1.532,call);
      dst=Math.min(2.29+1.56*ramp(.443,1.15,a),3.75*a+1.16);
      px=tipX;py=tipY;h=.5;v=.548-.047*ramp(.76,1.441,call);
      blend=api.sniff;
    }else{
      dst=1.538+.412*ramp(.52,1.56,a);
      px=b.x;py=b.y;
      h=.5-b.dir*(.043+.041*ramp(.6,1.63,a));v=.441;
      blend=beak*o.track;
    }
    const x=clamp((px*dst-h)/(dst-1)),y=clamp((py*dst-v)/(dst-1));
    const gain=(dst-1)*blend,rest=(o.k-1)*(1-blend);
    if(gain+rest<.00001)return;
    o.x=(o.x*rest+x*gain)/(gain+rest);
    o.y=(o.y*rest+y*gain)/(gain+rest);
    o.k=1+gain+rest;
    o.nature=Math.max(o.nature,blend*(api.sniff>.0002?.84:.71));
  }
  function hitPoint(p,x,y,r){
    if(!p)return false;
    hand.copy(p).project(camera);
    if(hand.z>1||hand.z<-.99)return false;
    const dx=(.5+.5*hand.x-x)*hunt.aspect,dy=.5-.5*hand.y-y;
    return dx*dx+dy*dy<r*r;
  }
  function buzz(){
    const t=hunt.t;
    if(t-lastBuzz<1.45)return;
    lastBuzz=t;
    hunt.emit('buzz',{pan:clamp((filmX-.5)*1.41,-1,1),power:.845});
  }
  function fire(){
    if(bug?.visible)bug.startle(hunt.t);
  }
  function respond(x,y,press){
    if(hunt.mode!=='demo'||hunt.paused)return false;
    const t=hunt.t;
    const radius=.029+.016*o.k;
    if(bug?.visible&&hitPoint(bug.position,x,y,radius*.814)){
      if(press){fire();buzz();startleAt=t}
      return true;
    }
    if(wildlife.butterflyVisible&&hitPoint(wildlife.butterfly,x,y,radius*.762)){
      if(press&&t-handPat>.417){
        wildlife.startle?.(t,hunt.aspect,false);
        handPat=t;
        hunt.emit('butterfly',{pan:x*2-1,power:.34});
      }
      return true;
    }
    if(hitPoint(flowers.crown,x,y,radius*.862)){
      if(press)hunt.sweep();
      return true;
    }
    return false;
  }
  function bring(x,y,fallback){
    for(const p of [bug?.visible&&bug.position,flowers.crown,flowers.poppy,wildlife.butterflyVisible&&wildlife.butterfly,wildlife.flowerTip]){
      if(!p)continue;
      xyz.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const z=-xyz.z;
      const sx=.5+xyz.x/(fovSpan*z*hunt.aspect),sy=.5-xyz.y/(fovSpan*z);
      if(Math.hypot((sx-x)*hunt.aspect,sy-y)<.067)return z;
    }
    return fallback;
  }
  function update(dt){
    const {t,weather:w,aspect:a}=hunt;
    const cycle=w.clock,age=t-hunt.gustAt;
    const demo=hunt.mode==='demo'&&o.follow&&!o.zoom&&t-hunt.whistleAt>2.21;
    const b=hunt.birds[0];
    const silent=b.state!=='fly'||(b.dir>0?b.x>=.986||b.x<-.024:b.x<.025||b.x>1.042);
    const vacant=demo&&silent&&o.cine<.144;
    const continuing=id=>vacant||demo&&o.cine<.19&&kind===id&&weight>.002;
    let want='',p=null,fov=1,k=0,cx=.478,cy=.447;
    if(demo&&age>=0&&age<2.04&&flowers.crown){
      want='dandelion';p=flowers.crown;
      k=ramp(.025,.592,age)*ramp(1.99,1.326,age);
      fov=3.948-.279*ramp(.73,1.73,age);
      cx=.410-.137*ramp(.571,1.48,age);
      cy=.484+.178*ramp(.58,1.58,age);
    }else if(continuing('ladybird')&&cycle>9.14&&cycle<12.131&&bug?.visible&&w.rain<.15){
      want='ladybird';p=bug.position;
      k=ramp(9.14,9.903,cycle)*ramp(12.116,11.311,cycle);
      if(t-startleAt<2.77)k*=ramp(.764,.209,t-startleAt);
      fov=3.49+.837*ramp(9.362,10.875,cycle);
      cx=.581-.135*ramp(11.08,11.713,cycle);
      cy=.524-.183*ramp(11.17,11.73,cycle);
      if(cycle>=11.327&&cycle<11.49&&t-startleAt>2.77)buzz();
    }else if(continuing('evening')&&cycle>39.12&&cycle<42.234&&starlings.density>.169){
      want='evening';p=starlings.center;
      k=ramp(39.16,40.082,cycle)*ramp(42.167,41.086,cycle);
      fov=1.86+.576*ramp(.74,1.92,a);
      cx=.527;cy=.397;
    }else if(continuing('luciole')&&cycle>49.52&&cycle<52.343&&w.gold>.61&&wildlife.flowerTip){
      want='luciole';p=wildlife.flowerTip;
      k=ramp(49.539,50.463,cycle)*ramp(52.316,51.281,cycle);
      fov=3.531;cx=.539;cy=.482;
    }
    if(want&&kind&&want!==kind&&weight>.016){
      k=0;p=null;
    }
    if(p){
      xyz.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const z=-xyz.z;
      const px=.5+xyz.x/(fovSpan*z*a),py=.5-xyz.y/(fovSpan*z);
      if(!Number.isFinite(px+py)||z<=.05||px<.012||px>.978||py<.024||py>.967)k=0;
      else{
        if(want!==kind||weight<.009){filmX=px;filmY=py;depth=z;factor=fov}
        const speed=want==='ladybird'?18.6:want==='evening'?3.87:7.6;
        filmX=damp(filmX,px,speed,dt);
        filmY=damp(filmY,py,speed*.81,dt);
        depth=damp(depth,z,21.82,dt);
        factor=damp(factor,fov,12.37,dt);
        placeX=cx;placeY=cy;kind=want;
      }
    }
    const rate=k>weight?11.18:o.zoom?23.2:13.41;
    weight=damp(weight,k,rate,dt);
    if(weight<.00049)weight=0;
    api.weight=weight;
    api.depth=depth;
    api.target=weight>0?kind:'';
    if(!weight)return;
    const u=weight*(1-(o.cine*.81));
    // Interpolate field angle logarithmically. The naturalist shot has
    // no cuts and can yield to the player at any point in the move.
    const dst=Math.exp(mix(Math.log(o.k),Math.log(factor),u));
    const left=clamp((filmX*factor-placeX)/(factor-1));
    const top=clamp((filmY*factor-placeY)/(factor-1));
    const extra=Math.max(.0,dst-1-(o.k-1)*(1-u));
    const power=(o.k-1)*(1-u)+extra;
    if(power>.00001){
      o.x=(o.x*(o.k-1)*(1-u)+left*extra)/power;
      o.y=(o.y*(o.k-1)*(1-u)+top*extra)/power;
      o.k=dst;
    }
    o.nature=Math.max(o.nature,u*(kind==='evening'?.36:1));
  }
  return api;
}
