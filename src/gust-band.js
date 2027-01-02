// Position is a point on the ground (metres); time is shared between
// all plants. A gust traverses the entire margin in 2-3 s. The pressure
// overshoots, then the displaced stalk springs a little past its rest.
export const gustBand=/*glsl*/`
float gustBand(vec2 root,float t){
  float arc=.161*root.x+.052*root.y+.31*sin(.28*root.y+.057*root.x);
  float phi=arc-.918*t+.29*sin(.123*root.x-.31*t)+1.16;
  float wave=sin(phi)+.19*sin(1.77*arc-2.01*t-.11*root.y);
  float load=smoothstep(.43,1.23,wave);
  float release=smoothstep(.635,1.,sin(phi+1.13));
  float beat=.66+.27*sin(.168*root.y-.04*root.x-.514*t)+.12*sin(.93*root.y);
  return (load-.285*release)*beat;
}
`;
