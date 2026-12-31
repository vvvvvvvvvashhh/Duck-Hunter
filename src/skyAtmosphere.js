import {atmosphere,rainBands} from './skyWeather.js';

export const weatherSky=/*glsl*/`
${atmosphere}
${rainBands}
uniform sampler2D storm,forks,spectrum;
uniform vec2 emitter;
uniform vec4 strike,leaderChannel;
uniform vec3 antiSolar;

float aura(vec2 p,vec2 center,vec2 ellipse){
  vec2 q=(p-center)/ellipse;
  return exp(-dot(q,q));
}

// Low-angle illumination uses the fourth volume integral. It reaches the
// west-facing sides of the same towers that caught the midday light.
vec3 dusk(vec2 p,float height,vec4 fair,float mist,float aureole){
  // A longer optical path through the boundary layer extinguishes blue
  // first. The brightest air follows the sun even while it is off camera.
  vec3 ray=normalize(vec3(p,-1.));
  float mu=max(0.,dot(ray,-antiSolar));
  float west=mu*mu;
  float horizon=exp(-21.4*height);
  float amber=exp(-pow(height/(.194+.065*west),1.73));
  float slant=exp(-4.73*height);
  vec3 upper=vec3(.092,.246,.419)+vec3(.113,.138,.169)*slant;
  vec3 dust=mix(vec3(.915,.454,.273),vec3(.979,.569,.314),west);
  vec3 color=mix(upper,dust,amber);
  color+=vec3(.221,.248,.159)*horizon;
  color+=vec3(.366,.245,.132)*west*slant;
  color+=vec3(.163,.089,.026)*smoothstep(.052,.27,slant)*sqrt(slant);
  color=mix(color,vec3(1.034,.643,.327),mist*.29);
  // The extinguished skylight in the shaded wall remains blue-gray. Warm
  // bounce reaches the underside as the grazing ray lights exposed faces.
  float grazing=1.-smoothstep(.137,.487,-antiSolar.y);
  vec3 shade=mix(vec3(.236,.203,.254),vec3(.496,.258,.158),slant*(.5+.5*mu));
  vec3 cloud=shade*fair.g+vec3(.271,.204,.157)*fair.b;
  cloud+=vec3(.236,.119,.063)*fair.r;
  float light=clamp(fair.a-.18*(1.-grazing)*fair.r,0.,1.);
  cloud+=vec3(.736,.482,.213)*light*(.797+.203*grazing+.183*west);
  color+=(.43+.535*smoothstep(.019,.123,p.y))*(cloud-color*fair.g);
  color+=vec3(.237,.155,.052)*aureole*(.48+.37*grazing+.51*west);
  return color;
}
// The camera may zoom, tilt or recoil. The angle subtended by each family
// of droplets is defined by the shared sun vector in world coordinates.
vec3 bow(vec3 c,vec3 ray,float droplets,float veil){
  float cosine=dot(ray,antiSolar);
  if(cosine<.51)return c;
  vec4 tint=texture2D(spectrum,vec2((cosine-.495)/.34,.5));
  float white=min(tint.r,min(tint.g,tint.b));
  // Drops in a receding shower are clustered. A fragment crossing a
  // darker rain shaft stands out more than one in the pale gap next to it.
  float strength=wxLight.y*(.118+.623*droplets)*smoothstep(-.006,.035,ray.y);
  strength*=smoothstep(.51,.573,cosine)*(1.-.47*veil);
  // The gap between the two orders receives little reflected light.
  vec3 energy=c*c*(1.-.269*tint.a*strength);
  float outer=1.32-.32*smoothstep(.661,.699,cosine);
  vec3 scatter=(tint.rgb-.963*white)*vec3(.327,.269,.309)*outer;
  scatter+=vec3(.032,.029,.024)*smoothstep(.734,.789,cosine);
  return sqrt(max(vec3(0.),energy+scatter*strength));
}

vec3 illuminate(vec3 c,vec2 p,vec4 cell,float rain){
  // The leader starts in the nearby shelf and reaches ground beyond
  // the next hill. Camera motion changes the two directions unequally.
  float depth=mix(128.,71.,smoothstep(.006,.211,p.y));
  p+=(cameraPosition.xy-vec2(0.,1.12)+p*cameraPosition.z)/depth;
  float side=wxThunder.y,age=wxFront.w;
  vec2 root=emitter;
  vec2 upper=root+vec2(-.069*side,.058);
  float core=aura(p,root,vec2(.086,.074));
  float brood=aura(p,upper,vec2(.219,.161));
  float column=aura(p,vec2(wxFront.z,.091),vec2(.129,.149));
  float flank=aura(p,root+vec2(.103*side,.029),vec2(.094,.047));
  float through=.139+.164*cell.g+.42*cell.r+.188*cell.b+.74*cell.a;
  float pulse=wxThunder.x;
  float glow=(.526*core+.448*brood+.35*flank)*through;
  glow+=.196*column*(.37+.77*rain)*(1.-.78*leaderChannel.b)+.059*brood;
  c+=pulse*vec3(.543,.617,.957)*glow;
  vec2 bolt=(p-strike.xy)/strike.zw+vec2(.5,0.);
  if(bolt.x>0.&&bolt.x<1.&&bolt.y>0.&&bolt.y<1.){
    float leader=dot(texture2D(forks,bolt),leaderChannel);
    float vapor=dot(textureLod(forks,bolt,2.94),leaderChannel);
    float scatter=dot(textureLod(forks,bolt,5.13),leaderChannel);
    float front=1.-smoothstep(.002,.041,age);
    float path=mix(bolt.y,1.-1.98*abs(bolt.x-.5),leaderChannel.b);
    float flash=smoothstep(.124,.74,pulse)*smoothstep(front-.09,front+.02,path);
    float inside=smoothstep(.119,.228,p.y);
    float edge=smoothstep(.0,.157,min(bolt.x,1.-bolt.x))*smoothstep(.0,.121,1.-bolt.y);
    edge*=mix(1.,smoothstep(.0,.127,bolt.y),leaderChannel.b);
    float veil=mix(1.,.139+.43*cell.a+.296*cell.b,inside*cell.g);
    veil*=edge;
    c+=vec3(.85,.892,.998)*(.921*leader+.553*vapor)*flash*veil;
    c+=vec3(.551,.638,.914)*scatter*2.38*edge*flash;
  }
  return c;
}

vec3 developSky(vec3 c,vec3 ray,vec2 p,vec4 fair,float haze,float aureole){
  float h=max(ray.y,0.);
  float overcast=wxAir.x,rain=wxAir.y,opening=wxLight.x,prism=wxLight.y;
  if(wxLight.z>.002){
    // The warm edge arrives at the horizon first. The upper sky keeps
    // its blue until a longer grazing path filters out the short waves.
    float west=1.-smoothstep(-.518,.433,p.x);
    float base=1.-smoothstep(.052,.294,h);
    float gold=wxLight.z*(1.-.193*smoothstep(.286,.563,-antiSolar.y));
    float progress=gold+gold*(1.-gold)*(.74*base+.43*west-.528);
    c=mix(c,dusk(p,h,fair,haze,aureole),smoothstep(0.,1.,progress));
  }
  float pressure=max(overcast,.54*rain+.24*prism);
  float strength=smoothstep(.014,.119,max(max(pressure,wxFront.x),prism));
  strength*=1.-smoothstep(.72,.927,wxLight.z)*(1.-smoothstep(.113,.19,overcast+rain+prism));
  if(strength<.001)return c;

  vec3 clearLight=c;
  float clock=wxFront.y;
  // The high bank behind the shelf and the low haze share a valley
  // reference. They must not stand still on screen during a lean.
  vec2 farSlope=valleySlope(p);
  vec2 flow=farSlope-vec2(.0116*clock,0.);
  vec2 warp=turbulence(flow*vec2(6.1,10.31)+clock*vec2(.014,.022));
  vec2 eddy=turbulence(flow*vec2(21.,33.)+clock*vec2(-.056,.064)+.51*warp);
  vec2 fray=turbulence(flow*vec2(82.,93.)+clock*vec2(-.138,.114)+.64*eddy);
  warp+=.41*eddy+.119*fray;
  vec2 uv=vec2(.5+(flow.x+.226)/2.24,farSlope.y/.514)+warp*vec2(.012,.037);
  vec2 live=(p-vec2(cloudLag.y,0.)+.0014*fray)/skyDomain+vec2(.5,0.);
  vec2 old=live-vec2(cloudHistory.y,0.);
  // A high detached roll is still visible on the edge of a wide lens
  // as the last rain evaporates. Dissolve it before suspending the
  // volume pass. Switching to the distant atlas here would pop a cloud
  // back into the cleared part of the sky for a single frame.
  float waterContent=smoothstep(.106,.182,pressure);
  vec4 cell=volumeReady.y>.5?textureLod(shelfMap,live,.509):vec4(0.);
  if(cloudHistory.w<.999)cell=mix(textureLod(shelfPast,old,.509),cell,cloudHistory.w);
  cell*=waterContent;
  vec4 back=texture2D(storm,uv*vec2(.72,.85)+vec2(.423+.00171*clock,.081));
  float noise=.12*(back.r-.26)+.181*warp.g+.14*(cell.b-.416)+.172*(cell.r-.23);
  float front=weatherFront(p,noise);
  float shield=smoothstep(.076,.887,front);
  float seam=4.*shield*(1.-shield)*smoothstep(.038,.344,pressure);
  float shower=prism*smoothstep(-.226,.58,p.x);
  float gorge=aura(p,vec2(-.238,.151),vec2(.364,.228))*opening;
  float air=clamp(max(shield,.737*shower)*(1.-.596*gorge),0.,1.);

  // A slower upper bank sets the colour of the rain. A warm break in
  // the west shines through the cooler, more distant wall of water.
  float horizon=exp(-28.*h);
  float gap=aura(p,vec2(-.181,.064),vec2(.396,.124));
  vec3 gray=mix(vec3(.492,.603,.661),vec3(.156,.246,.324),smoothstep(.013,.394,h));
  gray+=vec3(.212,.202,.189)*back.r-vec3(.141,.134,.106)*back.g;
  gray+=vec3(.11,.123,.116)*back.b+.061*fair.r;
  gray+=vec3(.218,.151,.091)*gap+vec3(.071,.066,.039)*horizon;
  gray+=vec3(.098,.062,.026)*gorge;
  c*=1.-vec3(.229,.184,.132)*fair.g*seam;
  c=mix(c,gray,air);

  // Keep a soft, broken shower over the ridge. At the cloud base
  // the same vapour receives a little light from the bank behind it.
  float water=0.,droplets=.479;
  if(p.y<.337){
    vec4 sheet=rainBandsAt(veils,farSlope,warp,front,droplets);
    water=sheet.a;
    c=mix(c,sheet.rgb,water);
    c+=vec3(.084,.092,.093)*water*back.b*smoothstep(.011,.157,h);
  }

  // Direct light above the shelf, silver transmitted light along its rim
  // and blue fill on the shaded underside are separate volume integrals.
  vec4 smoothCell=volumeReady.y>.5?textureLod(shelfMap,live,3.18):vec4(0.);
  if(cloudHistory.w<.999)smoothCell=mix(textureLod(shelfPast,old,3.18),smoothCell,cloudHistory.w);
  smoothCell*=waterContent;
  float relief=dot(cell-smoothCell,vec4(.63,-.34,.37,.41));
  float edge=4.*cell.g*(1.-cell.g);
  vec3 mass=vec3(.088,.151,.205)*cell.g;
  mass+=vec3(.549,.571,.568)*cell.r+vec3(.233,.281,.293)*cell.b;
  mass+=vec3(.106,.114,.119)*cell.a;
  mass+=vec3(.139,.151,.168)*(back.r-.247*back.g)*cell.g;
  mass+=vec3(.208,.222,.229)*(relief+.106*(eddy.y-.41*warp.x)*cell.g);
  // Skylight bounced off the wet valley is strongest on the rolling
  // underside. Use the depth integral to keep detached scud distinct.
  float underside=(1.-smoothstep(.08,.311,h))*cell.g;
  mass+=vec3(.039,.043,.045)*underside*(.51+.68*cell.a+.42*back.b);
  mass+=vec3(.03,.032,.037)*cell.g*(back.b-.21);
  mass+=vec3(.022,.026,.028)*edge;
  mass+=vec3(.268,.189,.071)*(edge*.42+cell.r+.394*cell.a)*(opening+.65*seam);
  float cover=clamp(max(smoothstep(.213,.726,front),.713*shower)*(1.-.54*gorge),0.,1.);
  cover=mix(cover,1.-.43*gorge,smoothstep(.06,.87,cell.g));
  // Light returning from deep in the shelf traverses precipitating air.
  // The integral's blue channel is the opacity-weighted distance.
  // Subdue the far, backlit rim only where spray crosses the sightline.
  float occluded=smoothstep(.29,.85,cell.b/max(.031,cell.g));
  float rainHaze=clamp(.29+.84*water+.33*warp.x-.21*eddy.y,0.,1.);
  float fade=1.-.58*occluded*rainHaze*(1.-.43*opening);
  c+=cover*fade*(mass-cell.g*c)*smoothstep(.025,.068,h);
  c+=vec3(.142,.113,.062)*seam*(.184+cell.r+.21*back.r);

  c+=vec3(.121,.091,.029)*gorge*(.267+.56*water+.166*cell.r);
  if(wxThunder.x>.001)c=illuminate(c,p,cell,water);
  if(prism>.001)c=bow(c,ray,droplets,cell.g*cover*.56);
  return mix(clearLight,c,strength);
}
`;
