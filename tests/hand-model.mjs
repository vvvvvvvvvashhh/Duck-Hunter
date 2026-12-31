// A jointed hand in metres, seen by a camera, in the MediaPipe layout.
// f runs along the pointing finger, u towards the raised thumb, s sideways.
const lerp=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
const UP=[[.045,.05,0],[.06,.078,0],[.07,.107,0]],DOWN=[[.047,.046,0],[.078,.052,.004],[.106,.043,.006]];
const KNUCKLES=[[.09,.03],[.092,.01],[.088,-.01],[.08,-.03]];

export function hand({x=.5,y=.5,thumb=1,yaw=0,tilt=0,roll=0,open=false,span=.84,aspect=16/9,noise=()=>0}={}){
  const joints=[[0,0,0],[.02,.025,0],...UP.map((p,i)=>lerp(DOWN[i],p,thumb))];
  KNUCKLES.forEach(([f,u],i)=>{
    joints.push([f,u,0]);
    if(i===0||open)joints.push([f+.042,u,0],[f+.066,u,0],[f+.086,u,0]);
    else joints.push([f+.034,u,.016],[f+.02,u,.04],[f-.01,u,.036]);
  });
  const [cy,sy,ct,st,cr,sr]=[yaw,tilt,roll].flatMap(a=>[Math.cos(a),Math.sin(a)]);
  // With yaw 0 the finger points into the lens, along -z.
  const world=joints.map(([f,u0,s0])=>{
    const u=u0*cr-s0*sr,s=u0*sr+s0*cr;
    const a=s*cy+f*sy,z=s*sy-f*cy;
    return {x:a*ct-u*st+noise()*.002,y:-(a*st+u*ct)+noise()*.002,z:z+noise()*.004};
  });
  // Place the index knuckle at x,y as the player sees it in a mirror.
  const at=world[5];
  const image=world.map(p=>({x:1-x+(p.x-at.x)/span+noise()*.0012,
    y:y+(p.y-at.y)/span*aspect+noise()*.0012*aspect,z:p.z}));
  return {image,world};
}
export function gaussian(random){
  return ()=>Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
}
