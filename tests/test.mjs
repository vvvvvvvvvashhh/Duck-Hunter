import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Hunt, BIRDS_PER_ROUND } from '../src/hunt.js';
import { session } from './session.mjs';

async function simulation(){
  for(let code=0;code<12;code++){
    const run=new Hunt({seed:437+code});
    const fn=code%3,frames=[30,60,90,120][code%4];
    run.setAspect([.46,.8,1.01,1.78,2.38][code%5]);
    run.start(!!(code%2));
    const dt=1/frames;
    for(let i=0;i<70*frames;i++){
      run.tick(dt);
      if(run.mode==='end')break;
      const live=run.birds.find(b=>b.state==='fly'&&b.x>.1&&b.x<.94&&b.y<.54);
      if(fn===0&&live)run.fire(live.slot);
      else if(fn===1&&live)run.fire(-1);
      assert.ok(Number.isFinite(run.dog.rise)&&Number.isFinite(run.wind));
      assert.ok(run.ammo>=0&&run.ammo<=3);
    }
    assert.equal(run.mode,'end');
    assert.equal(run.results.filter(x=>x===-1||x===2).length,BIRDS_PER_ROUND);
    assert.equal(run.hitCount,fn?0:12);
    const best=run.best;
    run.start(false,true);
    assert.equal(run.round,2);
    assert.equal(run.best,best);
    assert.equal(run.shots,0);
    assert.equal(run.score,0);
    assert.equal(run.ammo,3);
    run.pause(true);
    const t=run.time;
    run.tick(1/30);
    assert.equal(run.time,t);
    assert.equal(run.fire(-1),false);
  }
  console.log('Simulation passed: 12 rounds, four timesteps and five aspect ratios');
}
async function desktop(){
  const {page,state,step,shot,close,errors,requests}=await session({width:1280,height:800});
  try {
    const start=await state();
    assert.equal(start.mode,'demo');
    // The retired magnification shortcut must leave normal aiming intact.
    await page.mouse.move(916,205);
    await page.keyboard.down('Shift');
    await step(.33);
    assert.ok(await page.evaluate(()=>!__reed.world.optics.zoom&&__reed.world.optics.k<1.1));
    const b=(await state()).birds[0];
    const [x,y]=b.wings[0][3];
    assert.ok(x>0&&x<1&&y>0&&y<.84);
    await page.mouse.click(x*1280,y*800);
    await page.keyboard.up('Shift');
    const first=await state();
    assert.equal(first.hits,1);
    assert.equal(first.ammo,2);
    assert.equal(first.results[0],2);
    await step(.12);
    assert.ok(await page.evaluate(()=>__reed.world.optics.k<1.38));
    await page.keyboard.press('p');
    await page.waitForSelector('#menu:not([hidden])');
    const t=(await state()).time;
    await step(.20);
    assert.equal((await state()).time,t);
    await page.waitForTimeout(360);
    await shot('qa-pause.png');
    await page.locator('#mainAction').click();
    assert.equal((await state()).paused,false);
    await step(.17);
    await page.keyboard.press('r');
    assert.ok((await state()).reload>0);
    await step(.986);
    assert.equal((await state()).ammo,3);
    await page.keyboard.press('m');
    assert.equal(await page.getAttribute('#audioBtn','aria-pressed'),'false');
    await page.keyboard.press('m');
    await page.keyboard.press('h');
    assert.equal(await page.locator('#gauge').isVisible(),false);
    await page.keyboard.press('h');
    assert.equal(await page.locator('#gauge').isVisible(),true);
    // A complete round with real pointer events, including double flights.
    const report=await page.evaluate(async()=>{
      const r=window.__reed, canvas=document.getElementById('stage');
      // Use the same 70 s round budget as the simulation. The dog now
      // runs to both landing sites, returns, turns and walks into cover.
      const h=r.hunt,step=.095;
      const phases=[];
      for(let i=0;i<Math.ceil(70/step)&&h.mode!=='end';i++){
        if(i===490||!phases.length||phases.at(-1).wave!==h.wave){
          phases.push({wave:h.wave,t:+h.time.toFixed(2),hits:h.hitCount,shots:h.shots,dog:h.dog.phase});
        }
        r.step(step);
        const b=r.world.marks().find(f=>f.state==='fly'&&f.y>.15&&f.y<.55&&f.x>.08&&f.x<.88);
        if(b&&!h.reload&&h.cooldown<=0&&h.ammo>0){
          const ev=new PointerEvent('pointerdown',{bubbles:true,clientX:b.x*innerWidth,clientY:b.y*innerHeight,
            button:0,isPrimary:true,pointerType:'mouse'});
          canvas.dispatchEvent(ev);
        }
      }
      return {...r.snapshot(),phases};
    });
    console.log('Full round',report.time,report.shots,report.hits,report.phases);
    assert.equal(report.mode,'end');
    assert.equal(report.hits,12);
    assert.equal(report.shots,12);
    assert.deepEqual(report.results,Array(12).fill(2));
    await page.waitForTimeout(395);
    await shot('qa-end.png');
    await page.locator('#mainAction').click();
    assert.equal(await page.evaluate(()=>__reed.hunt.round),2);
    assert.equal((await state()).mode,'play');
    await step(1.02);
    await page.mouse.click(290,110);
    await step(.26);
    await page.mouse.click(614,568);
    await step(.25);
    await page.mouse.click(1114,402);
    const misses=await state();
    assert.equal(misses.ammo,0);
    assert.equal(misses.shots,3);
    await step(.42);
    assert.ok((await state()).reload>0);
    await step(1.40);
    assert.equal((await state()).ammo,3);
    await page.keyboard.press('q');
    assert.equal((await state()).graphics.quality,1);
    await page.keyboard.press('q');
    assert.equal((await state()).graphics.quality,2);
    await page.keyboard.press('q');
    assert.equal((await state()).graphics.quality,3);
    await page.keyboard.press('q');
    assert.equal((await state()).graphics.quality,0);
    await page.keyboard.press('p');
    await page.locator('#replay').click();
    assert.equal(await page.evaluate(()=>__reed.hunt.round),1);
    assert.equal((await state()).shots,0);
    assert.equal(await page.evaluate(()=>__reed.hunt.best),report.score);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('Desktop passed',JSON.stringify({hits:report.hits,shots:report.shots,score:report.score,
      duration:report.time,requests:requests.length,errors:errors.length}));
  }finally{await close()}
}
async function mobile(){
  const {page,state,step,shot,close,errors,requests}=await session({width:390,height:844,touch:true,scale:2});
  try{
    const first=(await state()).birds[0];
    await shot('qa-phone.png');
    await page.touchscreen.tap(first.x*390,first.y*844);
    assert.equal((await state()).hits,1);
    await step(.6);
    await page.locator('#menuBtn').tap();
    assert.equal((await state()).paused,true);
    await page.waitForTimeout(420);
    await shot('qa-phone-menu.png');
    await page.locator('#mainAction').tap();
    await page.setViewportSize({width:844,height:390});
    await page.waitForFunction(()=>__reed.snapshot().graphics.h===390);
    await step(1.32);
    await shot('qa-phone-landscape.png');
    await page.locator('#menuBtn').tap();
    await page.waitForTimeout(420);
    await shot('qa-phone-landscape-menu.png');
    await page.locator('#replay').tap();
    assert.equal((await state()).ammo,3);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('Touch passed: 390x844 and 844x390, DPR 2');
  }finally{await close()}
}
await fs.access(new URL('../dist/index.html',import.meta.url));
await simulation();
await desktop();
await mobile();
