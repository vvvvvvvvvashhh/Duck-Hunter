// The stock and its shadow use a single windshaft transform. Projecting
// from the wheat towards the sun also handles the light reversing at dusk.
export const hub=4.57,yaw=-.29,millScale=.716;
export const millShadow=/*glsl*/`
uniform vec2 millAngle;
vec2 millLocal(vec2 xz){
  return mat2(${Math.cos(yaw)},${Math.sin(yaw)},${-Math.sin(yaw)},${Math.cos(yaw)})*xz;
}
float sailShade(vec3 d){
  vec2 light=millLocal(fieldSun.xz);
  if(abs(light.y)<.044)return 0.;
  vec2 q=millLocal(d.xz);
  float l=(1.877-q.y)/light.y;
  if(l<.01)return 0.;
  vec2 point=vec2(q.x+l*light.x,d.y+l*fieldSun.y-${hub});
  vec2 blade=mat2(millAngle.x,-millAngle.y,millAngle.y,millAngle.x)*point;
  float along=max(abs(blade.x),abs(blade.y));
  if(along>4.4)return 0.;
  float across=abs(blade.x)>abs(blade.y)?-sign(blade.x)*blade.y:sign(blade.y)*blade.x;
  float penumbra=.105+l*.008;
  float canvas=smoothstep(.89,1.06,along)*(.154+.036*along);
  float w=1.-smoothstep(-penumbra,penumbra,abs(across-canvas)-.074-canvas);
  return w*(1.-smoothstep(3.55-penumbra,3.55+penumbra,along));
}
float farmShade(vec3 world,float cover){
  vec3 d=(world-hamlet)/${millScale};
  if(abs(d.x)>68.||abs(d.z)>55.)return 1.;
  vec2 yard=(d.xz-vec2(1.83,-.334))*vec2(.113,.323);
  float contact=.277*exp(-dot(yard,yard))+.239*exp(-dot(d.xz,d.xz)*.42);
  // A tapering tower intercepts the same ray. Shadows stretch across
  // the hillside and break against its relief when the sun is low.
  vec2 sun=fieldSun.xz;
  float reach=clamp(-dot(d.xz,sun)/max(.04,dot(sun,sun)),0.,max(0.,5.18-d.y)/max(.087,fieldSun.y));
  float h=d.y+reach*fieldSun.y;
  float edge=length(d.xz+reach*sun)-1.65+.151*h;
  float tower=1.-smoothstep(-.12-.009*reach,.26+.016*reach,edge);
  float occlusion=max(tower,.89*sailShade(d));
  float direct=wxLight.w*smoothstep(.7,1.21,cover);
  return (1.-contact)*(1.-direct*.481*occlusion);
}
`;
