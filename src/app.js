import {engrave} from './engraving.js';
import {translator} from './locale.js';
import {createFieldGuide} from './fieldGuide.js';
import {Hunt} from './hunt.js';
import {createWorld} from './world.js';
import {createHUD} from './hud.js';
import {createSound} from './sound.js';
import {clamp} from './math.js';
import {cadence} from './cadence.js';
import {mouseSights} from './sights.js';
import {createHandControl} from './hand.js';

const $=id=>document.getElementById(id);
const text=(id,s)=>{$(id).textContent=s};

const params=new URLSearchParams(location.search);
const fixed=params.has('lab');
const profile=params.has('profile')||fixed;
const touchUI=matchMedia('(pointer:coarse)').matches;
const read=(k,v)=>{try{return localStorage.getItem('wild-reed/'+k)??v}catch{return v}};
const save=(k,v)=>{try{localStorage.setItem('wild-reed/'+k,''+v)}catch{}};
const frame=()=>new Promise(r=>requestAnimationFrame(r));

engrave();
const lang=translator(read,save);
text('loadStatus',lang.t.boot[0]);
async function boot(){
  // Give the small title screen a paint before the CPU builds the grove.
  await frame();
  await frame();
  const wrap=$('range'),stage=$('stage'),gauge=$('gauge'),reticle=$('scope'),toolbar=$('keys');
  let mute=read('mute',0)==1;
  let quality=clamp(parseInt(read('quality',0))||0,0,3);
  if(params.has('q'))quality=clamp(+params.get('q')|0,0,3);
  let ordinary=quality===3?0:quality;
  let film=clamp(parseInt(read('film',1))|0,0,4);
  // Keep legacy dot users on their preferred sight. The former animated
  // sight and the old ring both map to the larger, shaded classic one.
  let aim=Number(read('sight',0))===2?1:0;
  reticle.dataset.aim=aim;
  let width=innerWidth,height=innerHeight,lastFrame=0;
  let slow=false,rate=1;
  const pacing=cadence();
  let scale=1;
  let cursorX=.5,cursorY=.39,zooming=false,hidden=false;
  const sight=mouseSights($('classic'));
  let mouseAim=false,cursorStyle='',mouseCursor=sight(aim,height);
  let hideButtons,hideScope,flashTimer,reshape;
  const sound=createSound();
  sound.mute(mute);
  const hunt=new Hunt({best:Math.max(0,parseInt(read('best',0))||0),emit:handle,
    seed:profile?3719:Math.floor(Math.random()*2**31)});
  if(params.has('weather'))hunt.setWeather(Number(params.get('weather')),true);
  if(!mute&&!params.has('silent'))sound.prepareDevice?.();
  const world=createWorld(stage,hunt);
  world.setFilm(film);
  world.optics.follow=profile||read('director',1)==1;
  const hud=createHUD(gauge,lang),book=createFieldGuide(lang,touchUI);
  const hand=createHandControl({panel:$('hand'),shoot:handShot,changed:()=>setOptions()});
  hand.translate(lang.t.hand);
  let handAiming=false;
  let dirty=true;
  text('loadStatus',lang.t.boot[1]);
  world.resize(width,height,devicePixelRatio||1,quality,scale);
  const primed=world.prime();
  const stats={ms:[],start:performance.now(),frames:0};
  const cues=[];
  let gesture=false,waitingReload=false,previewLeft=0;
  function unlock(){
    if(!mute&&!params.has('silent')){sound.unlock();gesture=true}
  }
  function effect(name,pan=0,gain=1){
    if(fixed)cues.push({time:hunt.t,name,pan,gain});
    if(gesture&&!mute)sound.play(name,pan,gain);
  }
  function inform(str,life=1900){
    clearTimeout(flashTimer);
    text('hint',str);$('hint').classList.add('show');
    flashTimer=setTimeout(()=>$('hint').classList.remove('show'),life);
  }
  function wake(){
    toolbar.classList.add('awake');
    clearTimeout(hideButtons);
    hideButtons=setTimeout(()=>toolbar.classList.remove('awake'),1700);
  }
  function setCursor(style){
    if(cursorStyle===style)return;
    cursorStyle=style;stage.style.cursor=style;
  }
  function hideSight(style=''){
    clearTimeout(hideScope);
    reticle.hidden=true;
    setCursor(style);
  }
  function scopePosition(){
    return 'translate3d('+Math.round(cursorX*width)+'px,'+Math.round(cursorY*height)+'px,0)';
  }
  function moveScope(x,y,keep=0,mouse=false){
    cursorX=clamp(x);cursorY=clamp(y);
    mouseAim=mouse;
    if(hunt.paused||hunt.mode==='end'||hidden){hideSight();return}
    setCursor(mouse?mouseCursor:'');
    if(!mouse)reticle.style.transform=scopePosition();
    if(reticle.hidden!==mouse)reticle.hidden=mouse;
    clearTimeout(hideScope);
    if(!keep&&hunt.mode==='demo')keep=1650;
    if(keep)hideScope=setTimeout(()=>{if(!zooming)hideSight()},keep);
  }
  function setOptions(){
    book.options(hunt,world.optics.follow,quality,mute,film,aim,hand.state);
  }
  lang.change=()=>{
    book.translate();hand.translate(lang.t.hand);setOptions();dirty=true;
    if(hunt.paused||hunt.mode==='end')book.populate(hunt);
    $('hint').classList.remove('show');
    if(!wrap.dataset.ready)text('loadStatus',lang.t.boot[1]);
  };
  function menu(){
    const display=hunt.mode==='end'||hunt.paused;
    const closing=!display&&!$('menu').hidden;
    $('menu').hidden=!display;
    wrap.classList.toggle('opened',display);
    wrap.classList.toggle('hunting',hunt.mode==='play');
    toolbar.hidden=display;
    if(display)hud.inspect(-1);
    dirty=true;
    if(!display){
      previewLeft=0;
      if(closing&&!hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        gauge.animate([{transform:'translateY(24%)',opacity:.15},{transform:'none',opacity:1}],
          {duration:256,easing:'cubic-bezier(.15,.71,.24,1)'});
        toolbar.animate([{transform:'translateY(-9px)',opacity:0},{transform:'none',opacity:1}],
          {duration:262,easing:'ease-out'});
      }
      wrap.focus({preventScroll:true});
      if(!touchUI&&!hidden)moveScope(cursorX,cursorY,0,mouseAim);
      return;
    }
    hideSight();
    $('hint').classList.remove('show');
    zoom(false);
    book.showGuide(false);book.populate(hunt);setOptions();
    $('mainAction').focus({preventScroll:true});
  }
  function handle(type,value){
    switch(type){
      case 'start':
        sound.pause(false);
        $('hint').classList.remove('show');
        waitingReload=false;
        reticle.classList.remove('empty');
        wrap.classList.toggle('naked',hidden);
        menu();
        break;
      case 'pause':
        world.optics.lean=0;sound.pause(value);menu();break;
      case 'flightMark':dirty=true;break;
      case 'shot':
        dirty=true;
        world.kick(cursorX,cursorY);
        effect('shot',cursorX*2-1,.94);
        reticle.classList.add('firing');
        break;
      case 'hit':{
        world.hit(value);effect('hit',value.pan,.95);
        if(!hunt.active()&&world.optics.follow)zoom(false);
        dirty=true;
        if(!hidden)hud.hit(hunt,cursorX,cursorY);
        const ping=$('ping');ping.hidden=true;
        ping.style.transform=scopePosition();
        ping.hidden=false;

        if(!profile)save('best',hunt.best);
        break;
      }
      case 'miss':{
        const material=world.miss(cursorX,cursorY);
        if(material!=='air')effect('rustle',cursorX*2-1,.69);
        break;
      }
      case 'flush':world.launch(value);effect('rustle',value.pan,.66);break;
      case 'land':world.landing(value);effect('rustle',value.pan,.78);break;
      case 'quack':effect('quack',value.pan,.7);break;
      case 'flutter':effect('flutter',value.pan,.84*clamp(5.5/value.z,.4,1.15));break;
      case 'emerge':
        world.dogCue(type,value);effect('rustle',value.pan,.54);break;
      case 'runstep':case 'take':case 'present':case 'shake':
        world.dogCue(type,value);effect(type,value.pan,value.power??1);break;
      case 'gust':
        world.breeze.begin();effect(type,value.pan,value.power);break;
      case 'whistle':case 'thunder':case 'wetShake':case 'buzz':case 'butterfly':
        effect(type,value.pan,value.power);break;
      case 'grassBrush':effect('grass',value.pan,value.gain);break;
      case 'covey':effect(type,value.pan);break;
      case 'happy':effect('bark',value.x,1.49);break;
      case 'sniff':effect(value.joy>.28?'pant':'sniff',value.x,.67);break;
      case 'snort':effect('sniff',value.pan,value.power);break;
      case 'open': case 'close': case 'shell':
        dirty=true;
        effect(type,.045,.91);
        break;
      case 'end':
        slowMotion(false);
        if(!profile)save('best',hunt.best);
        menu();break;
    }
  }
  function refresh(){
    const retreat=world.optics.cine;
    if(retreat>0)reticle.style.opacity=String(1-clamp(retreat*2.1));
    else if(reticle.style.opacity)reticle.style.removeProperty('opacity');
    if(!hidden&&!hunt.paused&&hunt.mode!=='end'){
      hud.update(hunt,dirty);dirty=false;
    }
    const shotAge=hunt.time-hunt.lastShot, hitAge=hunt.time-hunt.lastHit;
    if(shotAge<.29)reticle.style.setProperty('--phase',-shotAge+'s');
    else if(reticle.classList.contains('firing'))reticle.classList.remove('firing');
    const ping=$('ping'),bonus=$('bonus');
    if(!ping.hidden){
      if(hitAge>=.37||hunt.paused)ping.hidden=true;
      else ping.style.setProperty('--phase',-hitAge+'s');
    }
    if(!bonus.hidden){
      if(hitAge>=.74||hunt.paused)bonus.hidden=true;
      else bonus.style.setProperty('--phase',-hitAge+'s');
    }
    if((hunt.reload>0)!==waitingReload){
      waitingReload=hunt.reload>0;
      reticle.classList.toggle('empty',waitingReload);
    }
  }
  function fitGauge(){
    const fraction=clamp(.082+Math.max(0,width/height-.8)*.028,.082,.106);
    const h=Math.max(30,Math.round(Math.min(height*fraction,width*.139)));
    wrap.style.setProperty('--frame',h+'px');
    // Ensure the engraved strokes survive even a 1x small desktop window.
    const ratio=Math.max(Math.min(devicePixelRatio||1,2.8),Math.min(1.48,126/h));
    hud.resize(width,h,Math.min(ratio,Math.max(1,8192/width)));
  }
  function resize(){
    width=Math.max(1,innerWidth);height=Math.max(1,innerHeight);
    mouseCursor=sight(aim,height);
    if(mouseAim&&cursorStyle&&cursorStyle!=='grab')setCursor(mouseCursor);
    fitGauge();
    world.resize(width,height,devicePixelRatio||1,quality,scale);
    if(!reticle.hidden)moveScope(cursorX,cursorY);
    world.tick(0);world.draw();refresh();
    lastFrame=performance.now();
  }
  function zoom(value){
    if(zooming===value)return;
    zooming=value;
    world.focus(value,cursorX,cursorY);
  }
  function slowMotion(value){
    if(value&&(hunt.paused||hunt.mode==='end'))return;
    slow=value;
    $('slowBtn').setAttribute('aria-pressed',String(value));
    wrap.classList.toggle('slow',value);
  }
  function pause(){
    slowMotion(false);
    if(hunt.mode==='end')return;
    if(hunt.paused)unlock();
    hunt.pause(!hunt.paused);
    lastFrame=performance.now();refresh();
  }
  function resume(){
    unlock();
    if(hunt.mode!=='play')hunt.start(false,hunt.mode==='end');
    else if(hunt.paused)hunt.pause(false);
    lastFrame=performance.now();refresh();
  }
  function reload(){
    unlock();
    if(hunt.mode==='demo')resume();
    else if(!hunt.paused&&hunt.mode==='play')hunt.requestReload();
    refresh();
  }
  function fire(x,y,touch=false,mouse=mouseAim&&!touch,assist=touch){
    if(hunt.paused||hunt.mode==='end')return;
    unlock();
    moveScope(x,y,touch?320:0,mouse);
    if(world.stroke(x,y,true)){
      if(world.hand.nature){hideSight(mouse?'grab':'');return}
      const d=hunt.dog;
      if(hunt.t-(d.patAt??-1)>.58){
        d.patAt=hunt.t;
        effect(d.carry>.01?'present':'pant',d.pan,.79);
      }
      hideSight(mouse?'grab':'');
      return;
    }
    if(hunt.mode==='play'&&(hunt.reload||hunt.cooldown>0||!hunt.active()))return;
    const target=world.test(x,y,assist);
    if(hunt.mode==='demo'&&!hunt.start(true)){
      if(touch)hideSight();
      return;
    }
    clearTimeout(hideScope);
    if(touch)hideScope=setTimeout(()=>hideSight(),300);
    hunt.fire(target);
    refresh();
  }
  function handToggle(){
    unlock();
    hand.toggle();
  }
  function handShot(x,y){
    // Leave the results on screen long enough to be read.
    if(hunt.mode==='end'){if(hunt.time-hunt.finishedAt>1.6)resume();return}
    fire(x,y,false,false,true);
  }
  function followHand(){
    const at=hand.aim();
    if(at&&!hunt.paused&&hunt.mode!=='end'){
      moveScope(at.x,at.y);
      if(!world.stroke(at.x,at.y))world.comb(at.x,at.y);
    }else if(handAiming)hideSight();
    handAiming=!!at;
  }
  function soundToggle(){
    mute=!mute;
    sound.mute(mute);if(!mute)unlock();
    if(!profile)save('mute',+mute);
    setOptions();
    if(!hunt.paused&&hunt.mode!=='end')inform(lang.t.sound+' · '+lang.t.toggle[+!mute],1150);
  }
  function pickWeather(id=(hunt.weather.mode+1)%lang.t.fronts.length){
    const instant=matchMedia('(prefers-reduced-motion: reduce)').matches;
    hunt.setWeather(id,instant);
    previewLeft=hunt.paused&&!instant?5.84:0;
    setOptions();
    if(hunt.paused||hunt.mode==='end'){world.tick(0);world.draw();refresh()}
    else inform(lang.t.fronts[id],1180);
  }
  function whistle(){
    if(hunt.paused||hunt.mode==='end')return;
    unlock();
    hunt.whistle();
  }
  function sweep(){
    if(hunt.paused||hunt.mode==='end')return;
    unlock();
    hunt.sweep();
  }
  function cameraToggle(){
    world.optics.follow=!world.optics.follow;
    if(!profile)save('director',+world.optics.follow);
    setOptions();
    if(!hunt.paused&&hunt.mode!=='end')inform(lang.t.camera+' · '+lang.t.toggle[+world.optics.follow],1250);
  }
  function pickFilm(i=(film+1)%lang.t.films.length){
    film=clamp(i|0,0,lang.t.films.length-1);
    world.setFilm(film,hunt.paused||hunt.mode==='end');
    if(!profile)save('film',film);
    setOptions();
    if(!hunt.paused&&hunt.mode!=='end')inform(lang.t.filter+' · '+lang.t.films[film],1150);
  }
  function pickAim(){
    aim=(aim+1)%lang.t.aims.length;
    if(!profile)save('sight',aim?2:0);
    reticle.dataset.aim=aim;
    mouseCursor=sight(aim,height);
    if(mouseAim&&cursorStyle!=='grab')moveScope(cursorX,cursorY,0,true);
    setOptions();
    if(!hunt.paused&&hunt.mode!=='end')inform(lang.t.aim+' · '+lang.t.aims[aim],1120);
  }
  function setQuality(next){
    quality=next;
    if(quality!==3)ordinary=quality;
    scale=pacing.reset();
    resize();setOptions();if(!profile)save('quality',quality);
    if(!hunt.paused&&hunt.mode!=='end')inform(lang.t.quality+' · '+lang.t.levels[quality],1200);
    lastFrame=performance.now();
  }
  function cycle(){setQuality((quality+1)%lang.t.levels.length)}
  async function full(){
    try{
      if(!document.fullscreenElement)await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    }catch{inform(lang.t.denied)}
    setOptions();
  }
  function hide(){
    hidden=!hidden;
    wrap.classList.toggle('naked',hidden);
    if(hidden){hideSight();hud.inspect(-1)}
    else {if(!touchUI)moveScope(cursorX,cursorY,0,mouseAim);refresh()}
  }
  function onKey(e){
    if(e.ctrlKey||e.metaKey||e.altKey||book.keydown(e))return;
    const code=e.code;
    if(e.repeat&&!code.startsWith('Arrow'))return;
    if(['Enter','Space'].includes(code)&&e.target===gauge){e.preventDefault();reload();wrap.focus({preventScroll:true});return}
    if(['Enter','Space'].includes(code)&&e.target.tagName==='BUTTON')return;
    if(code==='KeyS')slowMotion(true);
    else if(code==='KeyM')soundToggle();
    else if(code==='KeyP'||code==='Escape')pause();
    else if(code==='KeyQ')cycle();
    else if(code==='KeyU')setQuality(quality===3?ordinary:3);
    else if(code==='KeyL')pickFilm();
    else if(code==='KeyV')pickAim();
    else if(code==='KeyG'&&!touchUI)handToggle();
    else if(code==='KeyC')cameraToggle();
    else if(code==='KeyW')whistle();
    else if(code==='KeyT')pickWeather();
    else if(/^(Digit|Numpad)[0-4]$/.test(code))pickWeather(Number(code.slice(-1)));
    else if(code==='KeyF')full();
    else if(code==='Enter')resume();
    else if(hunt.paused||hunt.mode==='end')return;
    else if(code==='KeyA'||code==='KeyD')world.optics.lean=code==='KeyA'?-1:1;
    else if(code==='KeyR')reload();
    else if(code==='KeyH')hide();
    else if(code==='Space')fire(cursorX,cursorY);
    else if(code.startsWith('Arrow')){
      const delta=e.shiftKey?.006:.023;
      moveScope(cursorX+delta*((code==='ArrowRight')-(code==='ArrowLeft'))*height/width,
        cursorY+delta*((code==='ArrowDown')-(code==='ArrowUp')));
    }else return;
    e.preventDefault();
  }
  stage.addEventListener('pointermove',e=>{
    if(hunt.paused||hunt.mode==='end'||!e.isPrimary)return;
    const touch=e.pointerType==='touch';
    const x=e.clientX/width,y=e.clientY/height;
    // A resting mouse still reports small moves. Let the hand keep the sight.
    if(handAiming&&e.pointerType==='mouse'&&e.button===-1){
      if(e.clientY<height*.142)wake();
      return;
    }
    // In a mouse chord, only the first button produces pointerdown.
    // Further button transitions arrive as pointermove, with button!=-1.
    if(!touch&&e.button===0&&(e.buttons&3)===3){
      fire(x,y,false,e.pointerType==='mouse');
      return;
    }
    const pet=world.stroke(x,y);
    if(pet){
      if(!touch){cursorX=x;cursorY=y;mouseAim=e.pointerType==='mouse'}
      hideSight(touch||hidden?'':'grab');
    }else{
      if(!touch)moveScope(x,y,0,e.pointerType==='mouse');
      world.comb(x,y,touch||(e.buttons&1)!==0);
    }
    if(touch)return;
    if(e.clientY<height*.142||hunt.mode==='demo')wake();
  });
  stage.addEventListener('pointerleave',e=>{
    hideSight();
    if(e.pointerType!=='touch')world.stroke(-1,-1);
  });
  stage.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||hunt.paused||hunt.mode==='end')return;
    e.preventDefault();
    wrap.focus({preventScroll:true});
    const x=e.clientX/width,y=e.clientY/height;
    if(e.button===0){
      const touch=e.pointerType==='touch';
      if(touch&&hunt.mode==='demo'&&y>.644&&world.comb(x,y,true)){
        unlock();
        if(world.stroke(x,y,true)&&!world.hand.nature)effect('pant',hunt.dog.pan,.77);
        return;
      }
      fire(x,y,touch,e.pointerType==='mouse');
    }
  });
  addEventListener('blur',()=>{world.optics.lean=0;slowMotion(false);zoom(false);if(hunt.mode==='play'&&!hunt.paused&&!fixed)pause()});
  addEventListener('contextmenu',e=>e.preventDefault());
  gauge.addEventListener('click',()=>{reload();wrap.focus({preventScroll:true})});
  addEventListener('keydown',onKey);
  const slowBtn=$('slowBtn');
  slowBtn.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();slowBtn.setPointerCapture(e.pointerId);unlock();slowMotion(true);
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])slowBtn.addEventListener(ev,()=>slowMotion(false));
  slowBtn.addEventListener('click',ev=>{if(!ev.detail)slowMotion(!slow)});
  addEventListener('keyup',e=>{
    if((e.code==='KeyA'&&world.optics.lean<0)||(e.code==='KeyD'&&world.optics.lean>0))world.optics.lean=0;
    if(e.code==='KeyS')slowMotion(false)});
  addEventListener('resize',()=>{
    cancelAnimationFrame(reshape);
    reshape=requestAnimationFrame(resize);
  });
  document.addEventListener('fullscreenchange',setOptions);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      sound.pause(true);
      if(hunt.mode==='play'&&!hunt.paused)pause();
    }else{
      if(!hunt.paused)sound.pause(false);
      lastFrame=performance.now();
    }
  });
  stage.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    $('boot').hidden=false;
    $('boot').classList.remove('ready');
    text('loadStatus',lang.t.boot[2]);
  });
  stage.addEventListener('webglcontextrestored',()=>location.reload());
  for(const el of document.querySelectorAll('[data-film]'))el.addEventListener('click',()=>pickFilm(+el.dataset.film));
  for(const el of document.querySelectorAll('[data-front]')){
    el.addEventListener('click',()=>pickWeather(Number(el.dataset.front)));
  }
  for(const [id,fn] of Object.entries({whistleBtn:whistle,weatherBtn:()=>pickWeather(),audioBtn:soundToggle,sndOption:soundToggle,fullBtn:full,
    wideOption:full,closeMenu:pause,menuBtn:pause,mainAction:resume,replay:()=>{unlock();if(hunt.mode==='demo')hunt.pause(false);else hunt.start();refresh()},
    filmOption:()=>pickFilm(),aimOption:pickAim,handOption:handToggle,qualityOption:cycle,cameraOption:cameraToggle})){
    $(id).addEventListener('click',e=>{
      e.stopPropagation();fn();
      if(!hunt.paused&&hunt.mode!=='end')wrap.focus({preventScroll:true});
    });
  }

  function simulate(seconds){
    if(hunt.paused&&previewLeft>0){
      const change=Math.min(previewLeft,seconds*1.52);
      hunt.wind=hunt.climate.update(hunt.t,change).wind;
      previewLeft-=change;
      world.tick(0);world.draw();
    }else if(!hunt.paused){
      const goal=slow?.25:1;
      if(rate!==goal){
        rate+=(goal-rate)*(1-Math.exp(-seconds*(slow?18.14:11.76)));
        if(Math.abs(rate-goal)<.0001)rate=goal;
      }
      world.optics.rate=rate;
      seconds*=rate;
      let dt=seconds;
      while(dt>1e-8){
        const step=Math.min(1/120,dt);
        hunt.tick(step);dt-=step;
      }
      sound.update(hunt.t,seconds,hunt.wind,hunt.weather,rate);
      world.tick(seconds);world.draw();refresh();
    }
  }
  function frameLoop(now){
    const interval=Math.max(0,(now-lastFrame)*.001);
    lastFrame=now;
    followHand();
    if(!document.hidden&&(!hunt.paused||previewLeft>0)){
      const dt=clamp(interval,0,.069);
      simulate(dt);
      if(profile){
        stats.frames++;
        if(stats.ms.length>=500)stats.ms.shift();
        stats.ms.push(interval*1000);
      }
      if(!hunt.paused&&!quality&&now-stats.start>1150){
        const next=pacing.sample(interval);
        if(next){scale=next;resize()}
      }
    }
    requestAnimationFrame(frameLoop);
  }

  fitGauge();
  refresh();
  await primed;
  setOptions();
  resize();
  // Do not expose a still-busy GPU queue as a frozen first frame.
  // Let the browser keep painting the loading screen while it drains.
  if(!fixed){
    const gl=world.renderer.getContext();
    const ready=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(ready){
      gl.flush();
      const limit=performance.now()+2800;
      while(performance.now()<limit&&gl.clientWaitSync(ready,0,0)===gl.TIMEOUT_EXPIRED)await frame();
      gl.deleteSync(ready);
    }
  }
  if(profile){
    window.__reed={
      hunt,world,stats,hud,lang,pickFilm,pickAim,pickWeather,whistle,sweep,slowMotion,
      snapshot:()=>({rate,ms:stats.ms.slice(-90),mode:hunt.mode,paused:hunt.paused,time:hunt.time,t:hunt.t,
        dog:hunt.dog,weather:hunt.weather,birds:world.marks(),ammo:hunt.ammo,reload:hunt.reload,hits:hunt.hitCount,score:hunt.score,shots:hunt.shots,
        waves:hunt.wave,results:[...hunt.results],graphics:world.stats()}),
      step:seconds=>{
        while(seconds>.033334){simulate(1/30);seconds-=1/30}
        if(seconds>1e-7)simulate(seconds);
      },
      render:()=>{world.tick(0);world.draw();refresh()},
      fire,hide,cycle,resize,zoom,cues,moveScope,hand,followHand,
      replay:()=>hunt.start()
    };
  }
  const intro=$('boot');
  intro.classList.add('ready');
  if(fixed)intro.hidden=true;
  else setTimeout(()=>{intro.hidden=true},410);
  wrap.focus({preventScroll:true});
  lastFrame=performance.now();
  stats.start=lastFrame;
  wrap.dataset.ready='true';
  if(!fixed)requestAnimationFrame(frameLoop);
  if(!profile)setTimeout(()=>{
    if(hunt.mode==='demo'&&!hunt.paused&&!hidden){
      wake();
      inform(lang.t.intro[+touchUI],3850);
    }
  },4610);
}
boot().catch(e=>{
  console.error(e);
  $('boot').classList.add('failed');
  text('loadStatus',lang.t.boot[3]);
});
