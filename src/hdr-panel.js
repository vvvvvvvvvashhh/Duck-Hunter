import {hdrOutput} from './hdr-output.js';
import {displayWords} from './hdr-words.js';

const $=id=>document.getElementById(id);
const multiple=n=>Number(n.toFixed(2))+'×';
export function hdrPanel(world,lang,read,save,refresh){
  const menu=$('menu'),panel=$('hdrPanel'),entry=$('hdrOption'),scale=$('hdrScale');
  const white=$('hdrWhite'),peak=$('hdrPeak'),pattern=$('hdrPattern');
  const modes=[...panel.querySelectorAll('[data-hdr]')];
  const output=world.display;
  const link=hdrOutput(world,$('stage'),$('hdrView'),refresh,update);
  let chart=false;
  const get=(k,fallback,min,max)=>{
    const value=Number(read(k,fallback));
    return Number.isFinite(value)&&value>=min&&value<=max?value:fallback;
  };
  white.value=get('hdrWhite',100,65,150);
  peak.value=get('hdrPeak',4,2,12);
  const steps=Array.from({length:6},()=>document.createElement('span'));
  $('hdrLabels').append(...steps);

  function place(){
    const r=output.steps;
    if(!scale.hidden&&!panel.hidden&&output.active){
      const b=$('hdrSteps').getBoundingClientRect();
      r.set(b.left/innerWidth,b.top/innerHeight,b.width/innerWidth,b.height/innerHeight);
    }else r.set(0,0,0,0);
  }
  function redraw(){
    place();
    if(output.active)world.setFilm(world.optics.film,true);
  }
  function values(){
    const w=+white.value/100,p=+peak.value;
    output.paper.set(w,p);
    $('whiteValue').textContent=white.value+'%';
    $('peakValue').textContent=multiple(p);
    steps.forEach((el,i)=>{el.textContent=multiple(w*Math.pow(p/w,i/5))});
  }
  function update(){
    const {active,mode,reason}=link.status(),strings=displayWords(lang.locale);
    const why={checking:6,system:7,frame:8,unsupported:9,precision:10,lost:11};
    const label=active?'HDR · 16F':reason==='off'?'SDR · '+lang.t.toggle[0]:'SDR · '+strings[why[reason]];
    entry.dataset.lit=+active;
    entry.title='HDR · '+strings[0]+' — '+label;
    entry.setAttribute('aria-label',entry.title);
    $('hdrStatus').textContent=label;
    $('hdrStatus').classList.toggle('lit',active);
    for(const el of modes)el.setAttribute('aria-pressed',el.dataset.hdr===mode);
    white.disabled=peak.disabled=pattern.disabled=!active;
    if(!active)chart=false;
    pattern.setAttribute('aria-pressed',chart);
    scale.hidden=!chart;
    values();place();
  }
  function translate(){
    const text=displayWords(lang.locale);
    $('hdrTitle').textContent='HDR · '+text[0];
    $('hdrBack').textContent='‹ '+lang.t.back;
    modes[0].textContent=lang.t.auto;
    modes[1].textContent=lang.t.toggle[1];
    modes[2].textContent=lang.t.toggle[0];
    white.labels[0].firstElementChild.textContent=text[1];
    peak.labels[0].firstElementChild.textContent=text[2];
    $('hdrDefaults').textContent=text[3];
    pattern.textContent=text[4];
    $('hdrNote').textContent=text[5];
    update();
  }
  function show(open){
    if(open===!panel.hidden)return;
    panel.hidden=!open;
    entry.setAttribute('aria-expanded',open);
    menu.classList.toggle('calibrating',open);
    menu.scrollTop=0;
    chart=false;
    update();
    if(!open)redraw();
    if(!menu.hidden)(open?$('hdrBack'):entry).focus({preventScroll:true});
  }
  function pick(mode){
    save('hdr',mode);
    return link.select(mode,true);
  }
  function tune(){
    values();
    save('hdrWhite',white.value);save('hdrPeak',peak.value);
    redraw();
  }
  entry.onclick=()=>show(true);
  $('hdrBack').onclick=()=>show(false);
  for(const b of modes)b.onclick=()=>pick(b.dataset.hdr);
  white.oninput=peak.oninput=tune;
  pattern.onclick=()=>{chart=!chart;update();redraw()};
  $('hdrDefaults').onclick=()=>{
    white.value=100;peak.value=4;chart=false;
    tune();pick('auto');update();redraw();
  };
  function keydown(e){
    if(panel.hidden)return false;
    if(e.code==='Escape'){e.preventDefault();show(false);return true}
    if(e.code==='Tab'||e.code==='KeyP'||e.code==='KeyF')return false;
    return e.target.tagName==='INPUT'||e.code==='Space'||e.code==='Enter';
  }
  function start(){
    const pref=read('hdr','auto');
    translate();
    return link.select(['auto','off','on'].includes(pref)?pref:'auto',true);
  }
  return {start,translate,place,show,keydown,status:link.status};
}
