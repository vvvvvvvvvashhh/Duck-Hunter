// Runs the shipping build with a simulated camera, the real worker and the
// real model. The simulated picture has no hand, so the test supplies one.
import assert from 'node:assert/strict';
import {session} from './session.mjs';
import {serve} from '../tools/serve.mjs';
import {hand} from './hand-model.mjs';

const {server,url}=await serve();
const camera='--use-fake-device-for-media-stream',allow='--use-fake-ui-for-media-stream';
const view=page=>page.evaluate(()=>{
  const panel=document.querySelector('#hand');
  return {state:__reed.hand.state,note:panel.dataset.state,shown:!panel.hidden,
    caption:panel.querySelector('p').textContent,live:!!panel.querySelector('video').srcObject};
});
const reaches=(page,note,timeout=40000)=>page.waitForFunction(n=>document.querySelector('#hand').dataset.state===n,note,{timeout});

async function plays(){
  const {page,close,errors,requests,state,step,shot}=await session({locale:'en-US',width:1472,height:828,silent:true,url,args:[camera,allow]});
  try{
    assert.equal(requests.some(r=>r.includes('/hand/')),false);
    await page.keyboard.press('p');
    await page.locator('#handOption').click();
    await reaches(page,'search');
    await page.waitForFunction(()=>__reed.hand.stats.results>20,null,{timeout:20000});
    await shot('qa-hand-menu.png');
    assert.equal(await page.getAttribute('#handOption','aria-pressed'),'true');
    console.log('Tracking',await page.evaluate(()=>__reed.hand.stats));
    await page.keyboard.press('p');
    // Settle, then swing the sight onto the duck and drop the thumb.
    const aimAt=async({x,y},from,thumbs)=>{
      const frames=thumbs.map((thumb,i)=>{
        const k=Math.min(1,i/8);
        return hand({x:from.x+(x-.5)*.36*k,y:from.y+(y-.42)*.38*k,thumb,yaw:.3});
      });
      return page.evaluate(async frames=>{
        for(const f of frames){
          __reed.hand.result(f.image,f.world,performance.now()/1000);
          await new Promise(r=>setTimeout(r,33));
          __reed.followHand();
        }
        const sight=document.querySelector('#scope');
        return {hidden:sight.hidden,transform:sight.style.transform};
      },frames);
    };
    const rest={x:.5,y:.5};
    const still=await aimAt({x:.5,y:.42},rest,Array(18).fill(1));
    assert.equal(still.hidden,false);
    assert.equal((await view(page)).note,'aim');
    assert.equal((await state()).shots,0);
    await step(.5);
    const bird=(await state()).birds[0];
    assert.equal(bird.state,'fly');
    const [dx,dy]=[bird.x,bird.y];
    await aimAt({x:dx,y:dy},rest,[...Array(20).fill(1),.6,.2,0,0,0]);
    const after=await state();
    assert.deepEqual([after.mode,after.shots,after.hits],['play',1,1]);
    await page.evaluate(()=>__reed.render());
    await shot('qa-hand-play.png');
    // The mouse takes over as soon as the hand is gone.
    await page.waitForTimeout(500);
    await page.evaluate(()=>__reed.followHand());
    assert.equal(await page.evaluate(()=>document.querySelector('#scope').hidden),true);
    await page.mouse.move(300,300);
    assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('#stage')).cursor.startsWith('url(')));
    const track=await page.evaluateHandle(()=>document.querySelector('#hand video').srcObject.getTracks()[0]);
    await page.keyboard.press('g');
    assert.equal(await track.evaluate(t=>t.readyState),'ended');
    const off=await view(page);
    assert.deepEqual([off.state,off.shown,off.live],['off',false,false]);
    assert.ok(requests.some(r=>r.endsWith('/hand/hand_landmarker.task')));
    assert.deepEqual(requests.filter(r=>new URL(r).origin!==new URL(url).origin),[]);
    assert.deepEqual(errors,[]);
    console.log('Hand play passed',{hits:after.hits,shots:after.shots,requests:requests.length});
  }finally{await close()}
}
async function refuses(options,note){
  const {page,close,errors,requests}=await session({locale:'en-US',silent:true,...options});
  try{
    await page.keyboard.press('g');
    await reaches(page,note,8000);
    const v=await view(page);
    assert.deepEqual([v.state,v.shown,v.live],['off',true,false]);
    assert.ok(v.caption.length>5);
    assert.equal(requests.some(r=>r.includes('/hand/')),false);
    await page.mouse.move(400,300);await page.mouse.down();await page.mouse.up();
    assert.equal((await page.evaluate(()=>__reed.snapshot())).mode,'play');
    assert.deepEqual(errors,[]);
    console.log('Hand refused politely:',v.caption);
  }finally{await close()}
}
const runs=await Promise.allSettled([
  plays(),
  refuses({url,args:[camera]},'blocked'),
  refuses({args:[camera,allow]},'missing')
]);
server.close();
for(const run of runs)if(run.status==='rejected')throw run.reason;
