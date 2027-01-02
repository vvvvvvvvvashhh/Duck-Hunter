// Exercise the exact bytes extracted from the shipping ZIP, without flags.
import {openBrowser,monitor} from './browser.mjs';
import {unzipSync} from 'fflate';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const root='review/remake/offline/';
await mkdir(root,{recursive:true});
const zip=unzipSync(await readFile('dist/Duck-Hunter-HTML5.zip'));
assert.deepEqual(Object.keys(zip),['index.html']);
const game=Buffer.from(zip['index.html']);
assert.ok(game.equals(await readFile('dist/index.html')));
assert.ok(!/(?:[A-Za-z]:[\\/]+Users[\\/]+|file:\/\/\/|[A-Za-z]:[\\/]+codex[\\/]+)/i.test(game.toString('utf8')));
assert.ok(game.includes('N1n3VASthR33H'));
await writeFile(root+'index.html',game);
const browser=await openBrowser();
try{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:810},offline:true});
  const errors=monitor(p),net=[];
  p.on('request',r=>{if(/^https?:/i.test(r.url()))net.push(r.url())});
  const start=Date.now();
  await p.goto(pathToFileURL(resolve(root+'index.html')).href);
  await p.locator('#range[data-ready=true]').waitFor({timeout:45000});
  const ready=Date.now()-start;
  await p.locator('#boot').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>('__reed' in window)),false);
  assert.ok(await p.locator('#gauge').isVisible());
  await p.screenshot({path:root+'opening.jpg',quality:96});
  await p.keyboard.press('w');
  await p.waitForTimeout(1230);
  await p.screenshot({path:root+'call.jpg',quality:94});
  await p.mouse.click(856,185);
  await p.waitForTimeout(420);
  await p.keyboard.press('p');
  await p.locator('#menu:not([hidden])').waitFor();
  await p.waitForTimeout(450);
  await p.screenshot({path:root+'pause.jpg',quality:93});
  await p.locator('#replay').click();
  await p.locator('#menu').waitFor({state:'hidden'});
  await p.waitForTimeout(1890);
  await p.screenshot({path:root+'restart.jpg',quality:94});
  assert.equal(await p.evaluate(()=>navigator.onLine),false);
  assert.deepEqual(errors,[]);
  assert.deepEqual(net,[]);
  console.log({ready,bytes:game.length,language:await p.evaluate(()=>document.documentElement.lang),requests:net.length,errors:errors.length});
}finally{await browser.close()}
