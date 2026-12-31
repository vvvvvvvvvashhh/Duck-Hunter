// Adds the optional hand control to dist/hand. The game itself stays a
// single file and loads this folder only when a player turns Hand on.
import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SHA256='fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const cache='node_modules/.cache/hand_landmarker.task';
const wasm='node_modules/@mediapipe/tasks-vision/wasm/';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const valid=data=>createHash('sha256').update(data).digest('hex')===SHA256;

let model=await readFile(cache).catch(()=>null);
if(!model||!valid(model)){
  console.log('Downloading the hand model (7.8 MB)');
  const reply=await fetch(MODEL);
  if(!reply.ok)throw Error(`Hand model download failed: ${reply.status}`);
  model=Buffer.from(await reply.arrayBuffer());
  if(!valid(model))throw Error('The hand model does not match its checksum');
  await mkdir('node_modules/.cache',{recursive:true});
  await writeFile(cache+'.tmp',model);
  await rename(cache+'.tmp',cache);
}
await mkdir('dist/hand',{recursive:true});
await Promise.all([
  writeFile('dist/hand/hand_landmarker.task',model),
  copyFile('MEDIAPIPE-LICENSE.txt','dist/hand/LICENSE.txt'),
  ...['vision_wasm_internal.js','vision_wasm_internal.wasm'].map(name=>copyFile(wasm+name,'dist/hand/'+name)),
  build({entryPoints:['src/handWorker.js'],outfile:'dist/hand/worker.js',bundle:true,minify:true,
    format:'iife',target:['chrome110','safari17','firefox110'],legalComments:'eof'})
]);
console.log('Built dist/hand');
