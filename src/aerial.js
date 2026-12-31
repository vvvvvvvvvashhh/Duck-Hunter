// Close-range grounding, distant shimmer and a low stratum of mist use
// the original view rays, even when the viewfinder shows a shifted crop.
export const airy=/*glsl*/`
uniform sampler2D cloud;
uniform float fidelity;
vec2 grainAt(vec2 p){
  return textureLod(cloud,(p+.5)/256.,0.).rg;
}
vec2 turbulence(vec2 p){
  vec2 f=fract(p);
  return grainAt(floor(p)+f*f*(3.-2.*f));
}
vec2 mirage(vec2 c,vec2 uv,float invD){
  float up=c.y-.4251;
  if(fidelity<.5||abs(up)>.061||invD>.038||skyLight.x>.45)return uv;
  // Advection in several layers of rising warm air, at the horizon.
  float h=1.-smoothstep(.013,.061,abs(up));
  float sun=(1.-2.*skyLight.x)*(1.-.614*skyLight.z)*(1.-.73*skyLight.y);
  vec2 g=vec2(c.x*aspect*62.0,up*213.);
  vec2 dir=vec2(-1.741,-2.436)*time;
  vec2 warm=turbulence(g+dir)+.56*turbulence(g*.62+vec2(dir.y*.26,dir.y))-.78;
  vec2 slip=warm*(sun*h/vec2(aspect,1.))*vec2(.000429,.000921)/frame.zw;
  return uv+slip;
}
float val(float z,vec2 uv){
  float v=texture2D(zMap,uv).r;
  // View-space separation of the two surfaces, biasing away from
  // sub-pixel noise at silhouettes. Use a finite reach in metres.
  float dz=(z-v)*19.996875;
  return dz;
}
float cup(float z,vec2 p,vec2 d,float k,float bias){
  float a=val(z,p+d)*k,b=val(z,p-d)*k;
  vec2 h=vec2(a,b);
  vec2 w=smoothstep(vec2(bias),vec2(bias*3.3),h)*
    (1.-smoothstep(vec2(.067),vec2(.248),h));
  float weight=clamp((a+b-.26*bias)/(abs(a)+abs(b)+.0001),.0,1.);
  return mix(.27,1.,weight)*(w.x+w.y);
}
float contacts(float z,float invD,vec2 uv,float defocus){
  if(fidelity<.5||invD<.066||defocus>2.164)return 0.;
  float k=1./(invD*invD);
  float bias=.0165+.005*defocus;
  float px=.72794*frame.w/size.y/invD;
  vec2 stepUv=clamp(.0068/px,1.49,8.)/size;
  float ao=cup(z,uv,stepUv*vec2(.638,.847),k,bias);
  ao+=cup(z,uv,stepUv*vec2(-.853,.591),k,bias);
  ao+=.78*cup(z,uv,stepUv*vec2(1.687,-.065),k,bias*1.904);
  ao+=.78*cup(z,uv,stepUv*vec2(.2,1.902),k,bias*1.904);
  if(fidelity>2.5){
    // An interleaved, wider set of opposing pairs softens the contact
    // between crossing grass blades, between feathers and under the chin.
    ao+=.82*cup(z,uv,stepUv*vec2(.134,.842),k,bias*.89);
    ao+=.82*cup(z,uv,stepUv*vec2(-.924,.18),k,bias*.89);
    ao+=.56*cup(z,uv,stepUv*vec2(1.583,1.881),k,bias*2.42);
    ao+=.56*cup(z,uv,stepUv*vec2(-1.962,1.564),k,bias*2.42);
    ao*=.663;
  }
  return min(.212,ao*.0671)*(1.-smoothstep(.718,2.164,defocus));
}
// Tiny diffraction lobes form around specular highlights in focus. Gate
// the more expensive samples to local reflections, never open sky.
float diffraction(vec2 p,vec2 px,float invD,float lum0){
  if(fidelity<.5||invD<.057||lum0<.427)return 0.;
  const vec3 Y=vec3(.236,.662,.102);
  vec2 r=px*vec2(.616,1.38);
  vec2 u=px*vec2(1.38,-.616);
  vec3 a=texture2D(negative,p-r).rgb+texture2D(negative,p+r).rgb;
  vec3 b=texture2D(negative,p-u).rgb+texture2D(negative,p+u).rgb;
  float halo=dot(Y,a+b);
  return smoothstep(.48,.932,lum0)*(1.-smoothstep(.68,2.4,halo));
}`;
