import {format} from './locale.js';
const byId=id=>document.getElementById(id);
const set=(key,str)=>{byId(key).textContent=str};
const label=(el,name)=>el.setAttribute('aria-label',name);
const pressed=(el,v)=>el.setAttribute('aria-pressed',String(v));

export function createFieldGuide(lang,touch){
  const overlay=byId('menu'),help=byId('help'),manual=byId('manual');
  const fronts=Array.from(overlay.querySelectorAll('[data-front]'));
  const toolbar=Array.from(byId('keys').querySelectorAll('button'));
  const swatches=Array.from(overlay.querySelectorAll('[data-film]'));
  function key(k){return touch?'':'  ·  '+k}
  function helpLabel(){
    const {t}=lang,caption=manual.hidden?t.controls:t.back;
    label(help,caption);
    help.lastElementChild.textContent=caption;
    help.setAttribute('aria-expanded',String(!manual.hidden));
  }
  function showGuide(show){
    overlay.classList.remove('proof');
    manual.hidden=!show;
    overlay.classList.toggle('reading',show);
    helpLabel();
    overlay.scrollTop=0;
  }
  function translate(){
    const {t}=lang;
    label(byId('range'),t.game);
    label(byId('stage'),t.intro[+touch]);
    label(byId('keys'),t.toolbar);
    label(byId('closeMenu'),t.close);
    byId('closeMenu').title=t.close+key('Esc');
    label(overlay.querySelector('.fronts'),t.weather);
    fronts.forEach((el,i)=>{
      el.lastElementChild.textContent=t.fronts[i];
      el.title=t.fronts[i]+key(i);
    });
    toolbar.forEach((el,i)=>{
      label(el,t.tools[i]);
      el.dataset.tip=t.tools[i]+key('WTSMFP'[i]);
    });
    label(byId('swatches'),t.filter);
    swatches.forEach((btn,i)=>{
      btn.title=t.films[i];label(btn,t.films[i]);
    });
    byId('preview').title=t.preview;
    label(byId('preview'),t.preview);
    helpLabel();
    const guide=byId('guide');
    guide.replaceChildren();
    for(const pair of (touch?t.touch:t.guide)){
      const li=document.createElement('li');
      for(const str of pair){
        const span=document.createElement('span');
        span.textContent=str;li.append(span);
      }
      guide.append(li);
    }
    set('rule',t.rule);
    set('l1',t.stats[0]);set('l2',t.stats[1]);
  }
  function options(hunt,follow,quality,mute,film,aim,hand){
    const {t}=lang;
    const mode=hunt.weather.mode;
    fronts.forEach((el,i)=>pressed(el,i===mode));
    byId('weatherBtn').dataset.tip=t.fronts[mode]+'  ·  '+t.tools[1]+key('T');
    function setting(id,term,value,shortcut,title=term){
      const el=byId(id);
      el.firstElementChild.textContent=term;
      if(el.lastElementChild.textContent!==value){
        const changed=!!el.lastElementChild.textContent;
        el.lastElementChild.textContent=value;
        if(changed&&!overlay.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
          el.lastElementChild.animate([{opacity:0,transform:'translateY(.52em)'},{transform:'translateY(-.08em)',offset:.76},{opacity:1,transform:'none'}],{duration:228,easing:'ease-out'});
        }
      }
      label(el,term+' · '+value);
      el.title=title+' · '+value+key(shortcut);
    }
    setting('sndOption',t.sound,t.toggle[+!mute],'M');
    setting('qualityOption',t.quality,t.levels[quality],'Q');
    setting('cameraOption',t.camera,t.toggle[+follow],'C',t.follow);
    setting('aimOption',t.aim,t.aims[aim],'V');
    setting('handOption',t.hand.name,hand==='loading'?'…':t.toggle[+(hand==='on')],'G');
    setting('filmOption',t.filter,t.films[film],'L');
    swatches.forEach((btn,i)=>pressed(btn,i===film));
    byId('qualityOption').classList.toggle('ultra',quality===3);
    byId('qualityOption').title+=touch?'':'  ·  U '+t.levels[3];
    pressed(byId('cameraOption'),follow);
    pressed(byId('sndOption'),!mute);
    pressed(byId('handOption'),hand==='on');
    byId('handOption').hidden=touch;
    const full=!!document.fullscreenElement,caption=t.view[+full];
    byId('wideOption').lastElementChild.textContent=caption;
    label(byId('wideOption'),caption);
    byId('wideOption').title=byId('fullBtn').dataset.tip=caption+key('F');
    label(byId('fullBtn'),caption);
    byId('keys').classList.toggle('quiet',mute);
    pressed(byId('audioBtn'),!mute);
    for(const id of ['fullBtn','wideOption'])byId(id).hidden=!document.fullscreenEnabled;
  }
  function populate(hunt){
    const {t,number}=lang,end=hunt.mode==='end',demo=hunt.mode==='demo';
    overlay.classList.toggle('result',end);
    byId('closeMenu').hidden=end;
    set('heading',end?t.titles[+(hunt.hitCount>=8)+(hunt.hitCount===12)]:t.title);
    set('folio',lang.round(hunt.round));
    set('modeName',end?t.end:t.pause);
    set('n1',number(hunt.score));set('n2',hunt.hitCount+' / 12');
    set('n3',number(end?hunt.longest:hunt.best));
    set('l3',t.stats[end?3:2]);
    byId('mainAction').firstElementChild.textContent=t.actions[end?2:demo?0:1];
    set('replay',t.actions[end?5:demo?3:4]);
    byId('message').hidden=!end;
    if(end)set('message',format(t.summary,{shots:number(hunt.shots),rate:lang.percent(hunt.hitCount/(hunt.shots||1)),best:number(hunt.best)}));
  }
  function keydown(e){
    if(overlay.hidden)return false;
    if(e.code==='Tab'){
      const items=Array.from(overlay.querySelectorAll('button,select')).filter(el=>el.getClientRects().length);
      const start=e.shiftKey?0:items.length-1;
      if(document.activeElement===items[start]){
        e.preventDefault();
        items[items.length-1-start].focus();
      }
      return true;
    }
    if(e.target===byId('language')&&e.code!=='KeyP'&&e.code!=='Escape')return true;
    if(e.code==='Escape'&&!manual.hidden){showGuide(false);help.focus();return true}
    return false;
  }
  const preview=byId('preview');
  function stopPreview(){overlay.classList.remove('proof')}
  preview.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    preview.setPointerCapture(e.pointerId);
    overlay.classList.add('proof');
  });
  preview.addEventListener('keydown',e=>{
    if(e.code==='Space'||e.code==='Enter'){
      e.preventDefault();overlay.classList.add('proof');
    }
  });
  for(const type of ['lostpointercapture','pointerup','pointercancel','keyup','blur'])preview.addEventListener(type,stopPreview);
  addEventListener('blur',stopPreview);
  help.addEventListener('click',()=>showGuide(manual.hidden));
  translate();
  return {showGuide,populate,options,keydown,translate};
}
