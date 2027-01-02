// An opaque game image crosses a single GPU copy from WebGL to WebGPU.
// No frame images cross into JS. The 8-byte probe runs only on promotion.
export function hdrOutput(world,stage,view,refresh,notify){
  const gl=world.renderer.getContext(),output=world.display;
  const media=matchMedia('(dynamic-range: high)');
  let preference='auto',reason='checking',generation=0,link=null;
  let floating=false,opening=false,watchdog,modeAtLastCheck=false;

  function resizeBuffer(){
    if(view.width!==stage.width)view.width=stage.width;
    if(view.height!==stage.height)view.height=stage.height;
  }
  function storage(hdr){
    if(floating===hdr)return;
    gl.drawingBufferStorage(hdr?gl.RGBA16F:gl.RGBA8,stage.width,stage.height);
    floating=hdr;
    if(hdr&&gl.getParameter(gl.RED_BITS)!==16)throw Error('precision');
  }
  function report(next){
    reason=next;
    notify();
  }
  function close(next){
    generation++;
    clearTimeout(watchdog);
    opening=false;
    const prev=link,changed=floating||output.active;
    link=null;
    output.active=false;
    output.present=null;
    view.hidden=true;
    stage.classList.remove('transferring');
    if(prev){
      try{prev.context?.unconfigure()}catch{}
      prev.device.destroy();
    }
    if(!gl.isContextLost()&&changed){
      try{storage(false)}catch{floating=false}
      refresh();
    }
    report(next);
  }
  function copy(){
    resizeBuffer();
    const texture=link.context.getCurrentTexture();
    link.device.queue.copyExternalImageToTexture({source:stage},
      {texture,colorSpace:'srgb',premultipliedAlpha:true},[stage.width,stage.height]);
    return texture;
  }
  function present(){
    try{copy()}
    catch{
      const token=generation;
      queueMicrotask(()=>{if(token===generation)close('lost')});
    }
  }
  async function verify(device,token){
    // Chrome can support the texture format while clamping the external
    // copy. Check the actual surface before making it visible.
    const check=device.createBuffer({size:8,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    try{
      storage(true);
      world.renderer.setRenderTarget(null);
      gl.clearBufferfv(gl.COLOR,0,new Float32Array([.25,1.25,1.75,1]));
      const frame=copy(),enc=device.createCommandEncoder();
      enc.copyTextureToBuffer({texture:frame},{buffer:check},[1,1]);
      device.queue.submit([enc.finish()]);
      // Replace the calibration sample in the same task, before compositing.
      world.setFilm(world.optics.film,true);
      await check.mapAsync(GPUMapMode.READ);
      if(token!==generation)return;
      const v=new Uint16Array(check.getMappedRange());
      if(Math.abs(v[0]-0x3400)>3||Math.abs(v[1]-0x3d00)>3||Math.abs(v[2]-0x3f00)>3)throw Error('precision');
    }finally{check.destroy()}
  }
  async function select(mode=preference,retry=false){
    preference=mode;
    modeAtLastCheck=media.matches;
    if(mode==='off')return close('off');
    if(window.top!==window.self)return close('frame');
    if(!media.matches)return close('system');
    if(!isSecureContext||!navigator.gpu||!output.canHDR||!gl.drawingBufferStorage||
       !gl.getContextAttributes()?.alpha)return close('unsupported');
    if(output.active||opening){notify();return}
    if(!retry&&['lost','unsupported','precision'].includes(reason)){notify();return}
    const token=++generation;
    opening=true;
    report('checking');
    const fail=why=>{if(token===generation)close(why)};
    watchdog=setTimeout(()=>fail('lost'),10000);
    try{
      const adapter=await navigator.gpu.requestAdapter();
      if(token!==generation)return;
      if(!adapter||adapter.info?.isFallbackAdapter)return fail('unsupported');
      const device=await adapter.requestDevice();
      if(token!==generation){device.destroy();return}
      link={device,context:null};
      device.lost.then(()=>fail('lost'));
      device.addEventListener('uncapturederror',()=>fail('lost'));
      const context=link.context=view.getContext('webgpu');
      if(!context?.getConfiguration)return fail('unsupported');
      resizeBuffer();
      const usage=GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC;
      device.pushErrorScope('validation');
      context.configure({device,format:'rgba16float',alphaMode:'opaque',colorSpace:'srgb',
        usage,toneMapping:{mode:'extended'}});
      const config=context.getConfiguration();
      if(config?.format!=='rgba16float'||config?.toneMapping?.mode!=='extended')return fail('unsupported');
      await verify(device,token);
      if(token!==generation)return;
      const invalid=await device.popErrorScope();
      if(token!==generation)return;
      if(invalid)return fail('precision');
      clearTimeout(watchdog);
      opening=false;
      output.present=present;
      output.active=true;
      refresh();
      view.hidden=false;
      stage.classList.add('transferring');
      report('active');
    }catch(e){fail(e.message==='precision'?'precision':'unsupported')}
  }
  function recheck(){
    if(!document.hidden&&media.matches!==modeAtLastCheck)select(preference,true);
  }
  if(media.addEventListener)media.addEventListener('change',recheck);
  else media.addListener?.(recheck);
  document.addEventListener('visibilitychange',recheck);
  addEventListener('pageshow',recheck);
  document.addEventListener('fullscreenchange',recheck);
  stage.addEventListener('webglcontextlost',()=>close('lost'));
  return {select,status:()=>({mode:preference,reason,active:output.active,high:media.matches,
    white:output.paper.x,peak:output.paper.y})};
}
