import {createAimer} from './handGesture.js';
import {mix} from './math.js';

const LINKS=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[0,17]];

// Owns the camera, the tracking worker and the preview. Nothing here runs,
// and nothing is downloaded, until the player turns the hand control on.
export function createHandControl({panel,shoot,changed}){
  const video=panel.querySelector('video'),canvas=panel.querySelector('canvas');
  const caption=panel.querySelector('p'),ctx=canvas.getContext('2d');
  const aimer=createAimer(),clock=()=>performance.now()/1000;
  let state='off',session=0,stream=null,worker=null,busy=false,flash=0,hideTimer;
  const stats={results:0,cost:0,delay:0};
  const sight={x:0,y:0,at:-1};

  function show(next,note=next){
    state=next;
    panel.dataset.state=note;
    changed(state,note);
    caption.textContent=control.text[note]??'';
  }
  function release(){
    session++;
    stream?.getTracks().forEach(track=>track.stop());
    worker?.terminate();
    stream=worker=video.srcObject=null;
    busy=false;aimer.reset();
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  function stop(){
    release();
    clearTimeout(hideTimer);
    panel.hidden=true;
    show('off');
  }
  function fail(note){
    release();
    show('off',note);
    hideTimer=setTimeout(()=>{panel.hidden=true},6500);
  }
  async function start(){
    release();
    clearTimeout(hideTimer);
    const id=session;
    panel.hidden=false;
    show('loading');
    try{
      if(!navigator.mediaDevices?.getUserMedia||location.protocol==='file:')throw Error('unserved');
      const source=await navigator.mediaDevices.getUserMedia({audio:false,
        video:{facingMode:'user',width:{ideal:640},height:{ideal:360},frameRate:{ideal:60}}});
      if(id!==session){source.getTracks().forEach(track=>track.stop());return}
      stream=source;
      source.getVideoTracks()[0].addEventListener('ended',()=>{if(id===session)fail('blocked')});
      video.srcObject=source;
      await video.play();
      if(id!==session)return;
      canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      panel.style.setProperty('--ratio',video.videoWidth/video.videoHeight);
      worker=new Worker(new URL('hand/worker.js',document.baseURI));
      worker.onmessage=({data})=>{if(id===session)receive(data)};
      worker.onerror=e=>{e.preventDefault();if(id===session)fail('missing')};
    }catch(e){
      if(id!==session)return;
      fail(e.message==='unserved'?'missing':'blocked');
    }
  }
  function receive(data){
    if(data.error){console.warn('Hand tracking:',data.error);fail('missing');return}
    if(data.ready){show('on','search');nextFrame(session);return}
    busy=false;
    result(data.image,data.world,data.time/1000);
    stats.results++;stats.cost=data.cost;stats.delay=performance.now()-data.time;
  }
  // Shared with the lab tests, which supply landmarks without a camera.
  function result(image,world,time){
    if(!image){
      if(!aimer.seen(clock())&&panel.dataset.state!=='search')show('on','search');
      draw(null);
      return;
    }
    const shot=aimer.sample(image,world,time,canvas.width/canvas.height);
    const note=aimer.gun?'aim':'pose';
    if(panel.dataset.state!==note)show('on',note);
    if(shot)flash=clock();
    draw(image);
    if(shot)shoot(shot.x,shot.y);
  }
  // Send only the newest frame, and only when the worker is free.
  function nextFrame(id){
    const frame=async()=>{
      if(id!==session)return;
      nextFrame(id);
      if(busy||document.hidden||video.readyState<2)return;
      busy=true;
      const time=performance.now();
      try{
        const image=await createImageBitmap(video);
        if(id===session)worker.postMessage({frame:image,time},[image]);
        else image.close();
      }catch{busy=false}
    };
    if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(frame);
    else requestAnimationFrame(frame);
  }
  function draw(points){
    const {width:w,height:h}=canvas;
    ctx.clearRect(0,0,w,h);
    if(!points)return;
    const hot=clock()-flash<.18;
    ctx.lineWidth=w/110;ctx.lineCap=ctx.lineJoin='round';
    ctx.strokeStyle=hot?'#ff7422':aimer.gun?'#f6d18b':'#fff7e180';
    ctx.beginPath();
    for(const chain of LINKS)chain.forEach((i,n)=>
      ctx[n?'lineTo':'moveTo'](points[i].x*w,points[i].y*h));
    ctx.stroke();
    ctx.fillStyle=hot?'#ff7422':'#fffef0';
    ctx.beginPath();ctx.arc(points[5].x*w,points[5].y*h,w/48,0,Math.PI*2);ctx.fill();
  }
  const control={
    text:{},stats,stop,result,
    get state(){return state},
    toggle(){state==='off'?start():stop()},
    translate(text){control.text=text;caption.textContent=text[panel.dataset.state]??''},
    // Where to draw the sight, or null while no hand is in view. Easing
    // joins the camera's 30 steps a second into even motion.
    aim(){
      const now=clock();
      if(state!=='on'||!aimer.seen(now))return null;
      const goal=aimer.place(now),gap=now-sight.at;
      const k=gap>.25?1:1-Math.exp(-42*gap);
      sight.x=mix(sight.x,goal.x,k);sight.y=mix(sight.y,goal.y,k);sight.at=now;
      return sight;
    }
  };
  return control;
}
