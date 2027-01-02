export const PI = Math.PI, TAU = Math.PI*2;
export const clamp = (x,l=0,h=1)=>Math.max(l, Math.min(h,x));
export const mix = (a,b,k)=>a+(b-a)*k;
export const ease = x => (x=clamp(x),x*x*(3-2*x));
export const ramp = (a,b,x) => ease((x-a)/(b-a));
export const bell = (x,at,w) => Math.exp(-(((x-at)/w)**2));
export const damp = (x,to,k,dt) => mix(x,to,1-Math.exp(-k*dt));
export function random(seed=1){
  return function(){
    seed = seed+0x6D2B79F5|0;
    let x = Math.imul(seed ^ seed>>>15, seed|1);
    x ^= x+Math.imul(x ^ x>>>7, x|61);
    return ((x ^ x>>>14)>>>0)/4294967296;
  }
}
export const windAt = t => {
  const a=Math.sin(t*.85-.2)+.73*Math.sin(t*1.271+1.5)+.46*Math.sin(t*2.44+1.2);
  const pulse=bell((t+1.44)%10.7,3.48,.77)+.53*bell((t+.40)%15.9,8.6,1.12);
  return clamp(.254+.321*(.5+.5*Math.sin(t*.49))+.786*ramp(.31,2.05,a)+.061*Math.sin(t*4.6-.17)+.54*pulse,.16,1.62);
};
export const fovSpan=2*Math.tan(Math.PI/9);
export const pitch=.081;
export function pointAtUV(x,y,depth,aspect,out) {
  const h=fovSpan*(.5-y), scale=depth/(Math.cos(pitch)-h*Math.sin(pitch));
  return out.set((x-.5)*fovSpan*aspect*scale,1.12+(Math.sin(pitch)+h*Math.cos(pitch))*scale,-depth);
}
