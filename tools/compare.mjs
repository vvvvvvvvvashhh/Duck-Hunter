import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {zipSync,unzipSync} from 'fflate';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const labels=['A','B'];
const manifest=await Promise.all(labels.map(async id=>JSON.parse(await readFile('review/'+id+'/shots.json','utf8'))));
assert.deepEqual(manifest[0],manifest[1],'A and B must share the same shot, bird and dog state');
const m=manifest[0];
assert.equal(m.proud.dog[2],2);
assert.equal(m.trio.birds.filter(b=>b[2]>0).length,3);
const ids=['flight','trio','single','proud','squall','storm','shower','sunset',...Array.from({length:6},(_,i)=>'plate'+i)];
const data={},files={};
for(const id of labels){
  const name='Duck-Hunter-'+id+'.html';
  files[name]=await readFile('dist/'+name);
  data[id]={};
  for(const key of ids){
    const buffer=await readFile('review/'+id+'/'+key+'.jpg');
    assert.equal(buffer.readUInt16BE(),0xffd8);
    data[id][key]='data:image/jpeg;base64,'+buffer.toString('base64');
  }
}
assert(!files['Duck-Hunter-A.html'].equals(files['Duck-Hunter-B.html']));
assert((await readFile('dist/index.html')).equals(files['Duck-Hunter-B.html']));
const template=await readFile('tools/compare.html','utf8');
const license=await readFile('LICENSE','utf8');
const html=template.replace('/* photographs */',()=>JSON.stringify(data)).replace('<!-- license -->',()=>'<!--\n'+license+'\n-->');
files['AB.html']=Buffer.from(html);
const zip=zipSync(files,{level:6,mtime:new Date(2026,0,1)});
const extracted=unzipSync(zip);
for(const [name,data] of Object.entries(files))assert(data.equals(extracted[name]));
await writeFile('dist/AB.html',files['AB.html']);
await writeFile('dist/Duck-Hunter-AB.zip',zip);
console.log('Matched '+ids.length+' frame pairs. Archive contains '+Object.keys(files).join(', '));
