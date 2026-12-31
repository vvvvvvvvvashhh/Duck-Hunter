// Bake three scales of suspended water at the valley's angular aspect
// ratio. One field is advected twice at different wind speeds in the sky.
export const rainSheet=/*glsl*/`
  float tiled(vec2 p,vec2 rate,vec2 shift){
    // Both axes must close. Individual descending filaments can then
    // cross the whole height of the sheet without a moving horizontal seam.
    vec2 u=p*rate;
    vec2 a=floor(u),f=fract(u);
    f=f*f*(3.-2.*f);
    vec2 lo=(mod(a,rate)+shift+.5)/256.;
    vec2 hi=(mod(a+1.,rate)+shift+.5)/256.;
    float left=mix(texture2D(noiseMap,lo).r,texture2D(noiseMap,vec2(lo.x,hi.y)).r,f.y);
    float right=mix(texture2D(noiseMap,vec2(hi.x,lo.y)).r,texture2D(noiseMap,hi).r,f.y);
    return mix(left,right,f.x);
  }
  vec3 precipitation(vec2 p){
    // The sheet spans 2.24 x 0.35 radians. A 64 x 10 lattice is
    // approximately isotropic there. Keep the envelope soft, and
    // distort small eddies inside it instead of extruding noise in y.
    float bank=tiled(p,vec2(11.,2.),vec2(31.,21.));
    float gust=tiled(p,vec2(17.,4.),vec2(4.,17.));
    p+=vec2(.029*gust+.019*bank,.091*bank-.064*gust);
    float fold=tiled(p,vec2(33.,6.),vec2(61.,15.));
    float shear=tiled(p,vec2(49.,11.),vec2(43.,19.));
    p+=vec2(.0071*shear-.0042*fold,.036*fold+.029*shear);
    float curl=tiled(p,vec2(91.,18.),vec2(67.,39.));
    float wisp=tiled(p,vec2(155.,23.),vec2(0.,92.));
    float fleck=tiled(p,vec2(302.,48.),vec2(15.,72.));
    float drop=tiled(p,vec2(577.,79.),vec2(63.,17.));
    return vec3(.57*bank+.24*gust+.19*fold,.42*fold+.29*shear+.19*curl+.10*wisp,
                .35*curl+.31*wisp+.21*fleck+.13*drop);
  }
`;

// A rolling, undercut lip and a raised anvil occupy different depths. A
// second, more distant wall returns diffuse light through the gap. The bank
// is periodic only in x; its upper surface continues above the field of view.
export const stormVolume=/*glsl*/`
  const float turn=6.2831853;
  // Below local saturation the turbulent underside evaporates into
  // rain. Height in metres above the observer's datum, in both passes.
  float condensation(float altitude,vec2 air,vec2 eddy){
    float base=7.36+2.6*air.y+1.53*eddy.x;
    return smoothstep(base-1.71,base+3.15,altitude);
  }
  vec2 loft(vec3 p){
    float a=turn*(p.x-.5);
    float lift=.244+.028*sin(1.19-2.*a)+.021*sin(3.*a+.43)+.014*sin(5.*a-.991);
    lift+=.011*sin(7.*a+p.z*6.)+.005*cos(14.*a+p.z*4.);
    float crest=sin(4.*a+.67);
    float shelf=.073+.009*crest-length(vec2(.96*(p.y-lift),.64*(p.z+.154)));
    float lip=.046-length(vec2(1.12*(p.y-lift+.044),.93*(p.z+.078)));
    float base=lift+.049+.034*cos(2.*a+.431);
    float anvil=min((p.y-base)*.91,.191-abs(p.z+.029));
    // The back wall has a lower, shallower base. Overlapping lobes
    // at different depths interrupt the roll before it can form a
    // continuous bright arch above the valley.
    float apron=.198+.017*sin(2.*a+1.27)+.013*cos(5.*a+.36);
    apron+=.010*sin(11.*a+.71+4.2*p.z)+.019*cos(17.3*p.z+3.*a);
    float wall=min(.196-abs(p.z-.281),.78*(p.y-apron));
    // Short-lived condensations under the gust front at about 53 m.
    // Some detach from the lip, leaving a strip of rain visible above.
    float scud=.011+.018*crest+.008*sin(11.*a+7.1*p.z)
               -length(vec2(1.04*(p.y-lift+.079),.72*(p.z+.243)));
    float drift=.027+.011*cos(4.*a+1.37)+.008*sin(10.*a+1.4)
                -length(vec2(.94*(p.y-lift+.088-.026*cos(3.*a-1.12)),.54*(p.z-.042)));
    return vec2(max(max(scud,drift),max(max(shelf,lip),max(anvil,wall))),lift);
  }
  vec3 distortion(vec3 p){
    vec3 air=texture(volume,p*vec3(1.,.396,.421)+vec3(4.,.431,.27)).gba;
    return (air-.5)*vec3(.026,.037,.052);
  }
  float shadow(vec3 p){
    vec3 q=p+distortion(p);
    float large=texture(volume,q*vec3(1.,.944,.781)).r;
    return smoothstep(-.013,.034,loft(q).x+.103*(large-.77));
  }
  vec2 bank(vec3 p){
    vec3 q=p+distortion(p);
    vec2 signedShape=loft(q);
    vec4 large=texture(volume,q*vec3(1.,.944,.781));
    vec4 folds=texture(volume,(p+q)*vec3(1.5,1.069,.887)+.737);
    float fade=.72+.28*smoothstep(-.17,.01,p.z);
    float d=signedShape.x+fade*(.109*(large.r-.773)+.019*(large.b-.518)+.057*(folds.r-.753));
    if(d<-.037)return vec2(0.);
    float edge=texture(volume,p*vec3(8.,5.47,4.94)+.43).r;
    float grit=texture(volume,p*vec3(21.,14.3,13.1)+.16).r;
    float fine=texture(volume,p*vec3(56.,37.7,26.7)+.71).r;
    d+=.031*(edge-.75)+.018*(grit-.75)+.011*(fine-.73);
    return vec2(smoothstep(-.011,.018,d),signedShape.y);
  }
`;
