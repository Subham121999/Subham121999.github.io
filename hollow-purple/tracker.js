// The normal MediaPipe video path uses WebGL even for CPU inference.
// This small alternative only loads on browsers without a usable GL context.
async function softwareTracker(){
  let runner,worker;
  if(typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'){
    try{
      worker=new Worker(new URL('./software.js',import.meta.url),{type:'module'});
      runner=frame=>new Promise((resolve,reject)=>{
        worker.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data);
        worker.onerror=reject;
        worker.postMessage(frame,frame?[frame.data.buffer]:[]);
      });
      await runner(null);
    }catch{
      worker?.terminate();worker=null;runner=null;
    }
  }
  if(!runner){
    const {initSoftware}=await import('./software.js');
    runner=await initSoftware();
  }
  const input=document.createElement('canvas');
  const c=input.getContext('2d',{willReadFrequently:true});
  return {
    software:true,
    detectForVideo(frame){
      const factor=384/Math.max(frame.width,frame.height);
      const w=Math.round(frame.width*factor),h=Math.round(frame.height*factor);
      if(input.width!==w||input.height!==h){input.width=w;input.height=h}
      c.drawImage(frame,0,0,w,h);
      return runner(c.getImageData(0,0,w,h));
    },
    close(){worker?.terminate()}
  };
}
const local=new URL('./runtime/',import.meta.url).href;
async function create(path,model){
  const {HandLandmarker,FilesetResolver}=await import(path+'vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(path+'wasm');
  const params={runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.42,minHandPresenceConfidence:.42,minTrackingConfidence:.45};
  const data=await fetch(model);
  if(!data.ok)throw new Error('Model download failed');
  const modelAssetBuffer=new Uint8Array(await data.arrayBuffer());
  for (const delegate of ['GPU','CPU']){
    let detector;
    try{
      detector=await HandLandmarker.createFromOptions(files,{...params,baseOptions:{modelAssetBuffer:modelAssetBuffer.slice(),delegate}});
      const probe=document.createElement('canvas');
      probe.width=probe.height=128;
      probe.getContext('2d').fillRect(0,0,128,128);
      detector.detectForVideo(probe,0);
      return detector;
    }catch(error){
      try{detector?.close()}catch{}
      if(delegate==='CPU')throw error;
    }
  }
}
export async function loadTracker(){
  const probe=document.createElement('canvas');
  const gl=probe.getContext('webgl2')||probe.getContext('webgl');
  if(!gl)return softwareTracker();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  try{return await create(local,local+'hand_landmarker.task')}
  catch{return softwareTracker()}
}
