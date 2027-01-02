import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

export async function encode(g,base,{frames,fps,cues,pre}){
  if(fps>=24){
    const tab=await g.browser.newPage();
    const src=await readFile('src/sound.js','utf8');
    const wav=await tab.evaluate(async({src,cues,frames,fps,start})=>{
      const C=new OfflineAudioContext(2,Math.ceil(48000*frames.length/fps),48000);
      window.AudioContext=function(){return C};
      const {createSound}=await import(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));
      const mixer=createSound();
      mixer.unlock();
      let j=0;
      const stops=frames.map((frame,i)=>C.suspend(i/fps).then(()=>{
        while(j<cues.length&&cues[j].time<=frame.t){
          const c=cues[j++];mixer.play(c.name,c.pan,c.gain,c.rate);
        }
        mixer.update(frame.t,1/fps,frame.wind,frame.weather,1);
        C.resume();
      }));
      const audio=await C.startRendering();
      await Promise.all(stops);
      const samples=new Int16Array(audio.length*2);
      for(let k=0;k<2;k++){
        const data=audio.getChannelData(k);
        for(let i=0;i<data.length;i++)samples[2*i+k]=Math.round(32767*data[i]*Math.min(1,i/1350,(data.length-i)/2100));
      }
      let encoded='';
      const bytes=new Uint8Array(samples.buffer);
      for(let i=0;i<bytes.length;i+=16384)encoded+=String.fromCharCode(...bytes.subarray(i,i+16384));
      return btoa(encoded);
    },{src,cues,frames,fps,start:pre.t});
    await writeFile(base+'/mix.pcm',Buffer.from(wav,'base64'));
    const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-i',base+'/%04d.jpg','-f','s16le','-ar','48000','-ac','2','-i',base+'/mix.pcm','-frames:v',String(frames.length),'-c:v','libx264','-preset','fast','-crf','15','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',base+'.mp4'],{windowsHide:true});
    assert.equal(result.status,0,result.stderr.toString());
  }
}
