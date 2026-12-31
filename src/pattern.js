import * as T from 'three';

// The shoulder/elbow capsules are a cheap broad phase. Only on a trigger
// pull, render a tiny patch of the actual deformed mesh with the same
// projection and test the circular shot pattern against its silhouette.
// This keeps holes under arched wings open, including in a zoomed view.
export function shotPattern(renderer,camera){
  const size=32;
  const target=new T.WebGLRenderTarget(size,size,{depthBuffer:false,generateMipmaps:false});
  const pixels=new Uint8Array(size*size*4);
  const crop=new T.Matrix4();
  const local=new T.PerspectiveCamera();
  const background=new T.Color();
  const valid=[];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    if((x-size*.5+.5)**2+(y-size*.5+.5)**2<=(size*.47)**2)valid.push((x+y*size)*4+3);
  }
  function intersects(bird,x,y,aspect,radius){
    if(renderer.getContext().isContextLost())return false;
    const prior=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    renderer.getClearColor(background);
    const sx=.47*aspect/radius,sy=.47/radius;
    crop.set(sx,0,0,(1-2*x)*sx,0,sy,0,(2*y-1)*sy,0,0,1,0,0,0,0,1);
    local.copy(camera);
    local.projectionMatrix.multiplyMatrices(crop,camera.projectionMatrix);
    local.projectionMatrixInverse.copy(local.projectionMatrix).invert();
    try{
      renderer.setClearColor(0,0);
      renderer.setRenderTarget(target);
      bird.silhouette(renderer,local);
      renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
    }finally{
      renderer.setRenderTarget(prior);
      renderer.setClearColor(background,alpha);
    }
    for(let i=0;i<valid.length;i++)if(pixels[valid[i]]>0)return true;
    return false;
  }
  return intersects;
}
