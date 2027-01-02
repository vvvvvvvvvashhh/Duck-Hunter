// The reference plane is CSS white (1 linear), not a measured nit value.
// The scene entering this function is linear and has not hit the film
// shoulder. The developed colour keeps the selected print's black and hue.
export const displayLight=/* glsl */`
#ifdef EXTENDED_PRINT
uniform vec2 paper;
uniform vec4 stepsRect;
vec3 toLinear(vec3 x){
  return mix(x/12.92,pow((x+.055)/1.055,vec3(2.4)),step(.04045,x));
}
vec3 projectLight(vec3 image,vec3 scene,float sky,float wet,float spec,float amber){
  float white=paper.x,peak=paper.y;
  if(stepsRect.z>0.){
    vec2 p=(vec2(v.x,1.-v.y)-stepsRect.xy)/stepsRect.zw;
    if(min(p.x,p.y)>=0.&&max(p.x,p.y)<1.){
      float t=floor(p.x*6.)*.2;
      // Reference white followed by five equal exposure intervals.
      return stock(vec3(white*pow(peak/white,t)));
    }
  }
  vec3 c=toLinear(clamp(image,0.,1.));
  vec3 emission=clamp(scene,0.,24.);
  float l=dot(emission,lum);
  float high=max(emission.r,max(emission.g,emission.b));
  float clearBlue=sky*smoothstep(.064,.31,emission.b-emission.r);
  float energy=mix(l,high,.21+.19*amber);
  float excess=max(0.,energy-.718)*smoothstep(.718,1.045,energy);
  float sparkle=clamp(spec,0.,1.)*(.21+.29*wet)*smoothstep(.42,1.16,high);
  // A broad cloud shoulder rolls off sooner than a point reflection.
  float light=(excess*mix(1.67,1.02,sky)+sparkle)*(1.-.963*clearBlue);
  float room=peak-white;
  vec3 chroma=c/max(.0001,max(max(c.r,c.g),c.b));
  if(film<3.5)chroma=mix(chroma,emission/max(high,.0001),.34);
  vec3 radiance=white*c+chroma*(room*light/(room+light));
  return stock(clamp(radiance,0.,peak));
}
#endif
`;
