// Runs the hand model away from the drawing thread. Built separately as
// dist/hand/worker.js; every file it loads sits in the same folder.
import {HandLandmarker} from '@mediapipe/tasks-vision';

const files={wasmLoaderPath:'vision_wasm_internal.js',wasmBinaryPath:'vision_wasm_internal.wasm'};
const create=delegate=>HandLandmarker.createFromOptions(files,{
  baseOptions:{modelAssetPath:'hand_landmarker.task',delegate},
  runningMode:'VIDEO',numHands:1,
  // A finger that points at the camera hides the hand and scores low.
  minHandDetectionConfidence:.3,minHandPresenceConfidence:.3,minTrackingConfidence:.3
});
const ready=create('GPU').catch(()=>create('CPU'));
ready.then(()=>postMessage({ready:true}),e=>postMessage({error:String(e)}));

onmessage=async({data:{frame,time}})=>{
  try{
    const tracker=await ready,start=performance.now();
    const {landmarks,worldLandmarks}=tracker.detectForVideo(frame,time);
    postMessage({time,image:landmarks[0],world:worldLandmarks[0],cost:performance.now()-start});
  }catch(e){postMessage({error:String(e)})}
  finally{frame.close()}
};
