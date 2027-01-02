export const weatherSky=/*glsl*/`
uniform vec4 wxAir,wxLight,wxFront;
uniform vec2 wxThunder;
uniform sampler2D forks,spectrum;
uniform vec2 emitter;
uniform vec4 strike,leaderChannel;
uniform vec3 antiSolar;

float aura(vec2 p,vec2 center,vec2 ellipse){
  vec2 q=(p-center)/ellipse;
  return exp(-dot(q,q));
}

// Low-angle illumination uses the fourth volume integral. It reaches the
// west-facing sides of the same towers that caught the midday light.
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
    veil*=edge*(1.-.54*smoothstep(.076,.186,p.y)*cell.g);
    c+=vec3(.85,.892,.998)*(.786*leader+.46*vapor)*flash*veil;
    c+=vec3(.551,.638,.914)*scatter*2.38*edge*flash;
  }
  return c;
}

`;
