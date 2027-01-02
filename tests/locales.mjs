// Exercise the shipping HTML in a browser as well as the locale resolver.
import {detect,lexicon,format} from '../src/locale.js';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {session} from './session.mjs';

const samples=[
 ['zh-Hans-HK','zh-CN'],['zh-Hant-SG','zh-TW'],['zh_TW','zh-TW'],['zh-MO','zh-TW'],['yue-HK','zh-TW'],
 ['zh-SG','zh-CN'],['zh','zh-CN'],['zh-HK','zh-TW'],['en-NZ','en'],['pt-PT','pt-BR'],['fr-CA','fr'],['es-419','es'],
 ['in-ID','id'],['ja-JP','ja'],['ko-KR','ko'],['de-CH','de'],['xx','en'],['garbage_234_x','en']
];
for(const [input,output] of samples)assert.equal(detect([input]),output);
assert.equal(detect(['und','xx','ja-JP','en-US']),'ja');
const shape=s=>Array.isArray(s)?s.map(shape):typeof s==='object'?Object.fromEntries(Object.entries(s).map(([k,v])=>[k,shape(v)])):typeof s;
for(const [k,row] of Object.entries(lexicon)){
  assert.deepEqual(shape(row),shape(lexicon.en),k);
  assert.equal(detect([k]),k);
  assert.ok(format(row.round,{n:99}).includes('99'));
  for(const key of ['shots','rate','best'])assert.ok(row.summary.includes('{'+key+'}'));
}
await mkdir('test-results',{recursive:true});
const audit=[];
for(const touch of [false,true]){
  const g=await session({locale:touch?'zh-HK':'fr-CA',width:touch?390:1440,height:touch?844:900,quality:1,touch,silent:true});
  const p=g.page;
  try{
    const lang=()=>p.locator('html').getAttribute('lang');
    assert.equal(await lang(),touch?'zh-TW':'fr');
    const idle=await p.evaluate(async()=>{
      __reed.pickWeather(1);__reed.step(.05);const h=__reed.hud.updates,b=__reed.hud.baked,c=__reed.hud.composites;
      let writes=0;
      const o=new MutationObserver(changes=>writes+=changes.length);
      for(const id of ['gauge','mast'])o.observe(document.getElementById(id),{subtree:true,characterData:true,attributes:true,childList:true});
      for(let i=0;i<120;i++)__reed.step(1/60);
      await Promise.resolve();o.disconnect();
      return [__reed.hud.updates-h,writes,__reed.hud.baked-b,__reed.hud.composites-c];
    });
    assert.deepEqual(idle,[0,0,0,0]);
    await p.locator('#menuBtn').click();
    await p.waitForTimeout(320);
    const baseTime=(await g.state()).time;
    const screens=touch?[[390,844],[320,568],[844,390],[568,320]]:[[1440,900],[1280,720],[1024,768],[768,1024],[600,600],[1920,1080]];
    for(const [width,height] of screens){
      await p.setViewportSize({width,height});
      await p.waitForFunction(w=>__reed.world.stats().w===w,width);
      const sizes=await p.evaluate(()=>{
        const q=id=>document.getElementById(id);
        const bounds=el=>el.getBoundingClientRect();
        const menu=q('menu'),select=q('language');
        const measures=[];
        for(const {value} of select.options){
          if(value==='auto')continue;
          select.value=value;select.dispatchEvent(new Event('change'));
          if(value!==document.documentElement.lang)throw Error(value);
          const check=()=>{
            const stacked=[];
            for(const el of menu.querySelectorAll('button:not([hidden]),h1, #numbers small,.options b,.fronts span,#guide li')){
              const b=bounds(el);if(!b.width)continue;
              if(el.scrollWidth>el.clientWidth+1||b.left<-1||b.right>innerWidth+1)stacked.push(el.textContent);
            }
            return [menu.scrollWidth-menu.clientWidth,menu.scrollHeight-menu.clientHeight,stacked];
          };
          const pause=check();q('help').click();const controls=check();q('help').click();
          q('hdrOption').click();
          const display=check();
          q('hdrBack').click();
          measures.push({value,pause,controls,display});
        }
        return measures;
      });
      audit.push({touch,width,height,sizes,idle});
    }
    assert.equal((await g.state()).time,baseTime);
    await p.selectOption('#language','de');
    await p.evaluate(()=>{Object.defineProperty(navigator,'languages',{value:['es-AR','de-DE'],configurable:true});dispatchEvent(new Event('languagechange'))});
    assert.equal(await lang(),'de');
    await p.selectOption('#language','auto');assert.equal(await lang(),'es');
    await p.evaluate(()=>{Object.defineProperty(navigator,'languages',{value:['ja-JP'],configurable:true});dispatchEvent(new Event('languagechange'))});
    assert.equal(await lang(),'ja');
    await p.selectOption('#language','pt-BR');
    await p.locator('#mainAction').click();
    assert.equal((await g.state()).mode,'play');
    await p.reload();
    await p.waitForSelector('#range[data-ready=true]');
    assert.equal(await lang(),'pt-BR');
    assert.deepEqual(g.errors,[]);assert.deepEqual(g.requests,[]);
  }finally{await g.close()}
}
const rows=audit.flatMap(({width,height,sizes})=>sizes.map(s=>({width,height,...s})));
const wide=rows.filter(s=>s.display[0]||s.display[2].length||s.pause[0]||s.controls[0]||s.pause[2].length||s.controls[2].length);
const tall=rows.filter(s=>s.pause[1]||s.controls[1]);
await writeFile('test-results/locales.json',JSON.stringify(audit,null,2));
console.log('Locale/viewports',rows.length,'overflows',wide.length,wide.slice(0,3),'scroll',tall.length,tall.slice(0,2),'idle',audit[0].idle);
assert.equal(wide.length,0);
assert.equal(tall.length,0);
