import {openBrowser,monitor} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
await mkdir('test-results',{recursive:true});
const browser=await openBrowser();
try{
  for(const [width,height,locale,touch] of [[1536,864,'zh-CN',false],[393,852,'zh-CN',true],[1280,760,'en-US',false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,locale});
    const errors=monitor(page),requests=[];
    page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
    const wait=()=>page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    await page.goto(new URL('../dist/AB.html',import.meta.url).href);
    await wait();
    assert.equal(await page.locator('nav button').count(),9);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'test-results/compare'+width+'.jpg',type:'jpeg',quality:92});
    const bounds=await page.locator('#position').boundingBox();
    const [x,y]=[bounds.x+bounds.width*.23,bounds.y+bounds.height*.49];
    if(touch)await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    assert(Math.abs(+await page.locator('#position').inputValue()-23)<3);
    for(let i=1;i<9;i++){
      await page.locator('nav button').nth(i).click();
      await wait();
    }
    assert.equal(await page.locator('img').count(),12);
    await page.locator('#b').click();
    assert.equal(await page.locator('#position').inputValue(),'0');
    await page.locator('#a').click();
    assert.equal(await page.locator('#position').inputValue(),'100');
    await page.locator('#split').click();
    await page.locator('#detail').click();
    assert(await page.locator('#screen.zoom').count());
    await page.locator('#lang').click();
    assert.equal(await page.locator('html').getAttribute('lang'),locale==='en-US'?'zh-CN':'en');
    for(const mode of ['pairs','trios','']){
      await page.selectOption('#mode',mode);
      for(const label of ['A','B'])assert.equal(await page.locator('#play'+label).getAttribute('href'),'Duck-Hunter-'+label+'.html?matched'+(mode?'&'+mode:''));
    }
    if(width===1536){
      await page.selectOption('#mode','trios');
      await page.click('#playB');
      await page.locator('#range[data-ready=true]').waitFor({timeout:50000});
      assert(page.url().endsWith('Duck-Hunter-B.html?matched&trios'));
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    await page.close();
    console.log('Comparison passed',width,locale);
  }
}finally{await browser.close()}
