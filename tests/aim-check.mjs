import assert from 'node:assert/strict';
import {session} from './session.mjs';
const {page,close,errors,requests,state,step}=await session({width:1472,height:736,silent:true});
try{
  const cursor=async()=>page.evaluate(()=>({
    native:getComputedStyle(document.querySelector('#stage')).cursor.startsWith('url('),
    svg:!!document.querySelector('#scope').getClientRects().length
  }));
  const native={native:true,svg:false},soft={native:false,svg:true},off={native:false,svg:false};
  async function inspect(dot){
    const info=await page.evaluate(async()=>{
      const css=getComputedStyle(document.querySelector('#stage')).cursor;
      const [,url,a,b]=css.match(/^url\("([^"]+)"\) (\d+) (\d+), crosshair$/);
      const img=new Image();img.src=url;await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
      return {size:c.width,x:+a,y:+b,centre:[...ctx.getImageData(+a,+b,1,1).data]};
    });
    assert.equal(info.size,2*info.x+1);assert.equal(info.y,info.x);
    assert.equal(info.size<32,dot);assert(info.centre[3]===255);assert(dot?info.centre[1]>info.centre[0]:info.centre[0]>info.centre[1]);
    console.log('Hotspot',info);
  }
  await page.mouse.move(235,190);assert.deepEqual(await cursor(),native);await inspect(false);
  await page.keyboard.press('v');await inspect(true);await page.keyboard.press('v');
  await page.keyboard.press('ArrowRight');assert.deepEqual(await cursor(),soft);
  await page.mouse.move(270,201);assert.deepEqual(await cursor(),native);
  await page.keyboard.press('h');assert.deepEqual(await cursor(),off);
  await page.keyboard.press('h');assert.deepEqual(await cursor(),native);
  const stats=await page.evaluate(()=>{
    const el=document.querySelector('#stage'),svg=document.querySelector('#scope');
    const obs=new MutationObserver(()=>{});for(const target of [el,svg])obs.observe(target,{attributes:true});
    for(let i=0;i<500;i++)el.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',isPrimary:true,clientX:130+i%2*1200,clientY:185+i%100,button:-1}));
    const count=obs.takeRecords().length;obs.disconnect();return count;
  });
  assert.equal(stats,0);console.log('500 pointer moves, sight/stage attribute writes',stats);
  await page.mouse.move(888,172);await page.mouse.down({button:'right'});await step(.14);
  assert(!(await page.evaluate(()=>__reed.world.optics.zoom)));
  const b=(await state()).birds[0],x=Math.round(b.x*1472),y=Math.round(b.y*736);
  await page.mouse.move(131,220);await page.mouse.move(x,y);
  await page.mouse.down({button:'left'});await page.mouse.up({button:'left'});
  await page.mouse.up({button:'right'});
  const result=await state();assert.equal(result.hits,1);assert.equal(result.shots,1);
  const ping=await page.evaluate(()=>{const p=document.querySelector('#ping').getBoundingClientRect();return [p.left+p.width/2,p.top+p.height/2]});
  assert.deepEqual(ping,[x,y]);assert.deepEqual(await cursor(),native);
  assert(!(await page.evaluate(()=>__reed.world.optics.zoom)));
  console.log('Right-held flick hit',ping);
  await page.keyboard.press('p');assert.deepEqual(await cursor(),off);
  await page.keyboard.press('p');await page.mouse.move(191,235);assert.deepEqual(await cursor(),native);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
}finally{await close()}
