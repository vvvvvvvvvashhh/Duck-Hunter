import {openBrowser,monitor} from './browser.mjs';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
export async function session({locale='zh-CN',width=1280,height=800,fixed=true,quality=0,file='dist/index.html',touch=false,scale=1,silent=false,exercise=''}={}){
  await mkdir('test-results',{recursive:true});
  const browser=await openBrowser();
  const page=await browser.newPage({locale,viewport:{width,height},deviceScaleFactor:scale,hasTouch:touch,isMobile:touch});
  const errors=monitor(page);
  const requests=[];
  page.on('request',req=>{if(/^https?:/i.test(req.url()))requests.push(req.url())});
  try{
    const t=Date.now();
    await page.goto(pathToFileURL(path.resolve(file)).href+'?'+(fixed?'lab':'profile')+'&q='+quality+(silent?'&silent':'')+(exercise?'&'+exercise:''));
    await page.locator('#range[data-ready=true]').waitFor({timeout:42000});
    console.log('Ready', Date.now()-t,'ms');
    const state=()=>page.evaluate(()=>window.__reed.snapshot());
    const shot=async name=>{ await page.screenshot({path:'test-results/'+name,timeout:50000}) };
    const step=dt=>page.evaluate(dt=>window.__reed.step(dt),dt);
    return {browser,page,errors,requests,state,shot,step,close:()=>browser.close()};
  }catch(e){await browser.close();throw e}
}
