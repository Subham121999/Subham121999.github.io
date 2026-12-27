// The normal MediaPipe video path uses WebGL even for CPU inference.
// This small alternative only loads on browsers without a usable GL context.
async function softwareTracker(){
  let runner,worker;
  if(typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'){
    try{
      worker=new Worker(new URL('./software.js?v=3',import.meta.url),{type:'module'});
      runner=frame=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Software tracker timeout')),frame?3200:35000);
        worker.onmessage=({data})=>{
          clearTimeout(timer);data.error?reject(new Error(data.error)):resolve(data);
        };
        worker.onerror=e=>{clearTimeout(timer);e.preventDefault();reject(new Error(e.message))};
        worker.postMessage(frame,frame?[frame.data.buffer]:[]);
      });
      await runner(null);
    }catch{
      worker?.terminate();worker=null;runner=null;
    }
  }
  if(!runner){
    const {initSoftware}=await import('./software.js?v=3');
    runner=await initSoftware();
  }
  const input=document.createElement('canvas');
  const c=input.getContext('2d',{willReadFrequently:true});
  return {
    software:true,threaded:!!worker,
    detectForVideo(frame){
      const factor=384/Math.max(frame.width,frame.height);
      const w=Math.round(frame.width*factor),h=Math.round(frame.height*factor);
      if(input.width!==w||input.height!==h){input.width=w;input.height=h}
      if(frame.width===w&&frame.height===h){
        return runner(frame.getContext('2d').getImageData(0,0,w,h));
      }
      c.drawImage(frame,0,0,w,h);
      return runner(c.getImageData(0,0,w,h));
    },
    close(){worker?.terminate()}
  };
}
const local=new URL('./runtime/',import.meta.url).href;
async function create(path,model){
  const [module,modelAssetBuffer]=await Promise.all([
    import(path+'vision_bundle.mjs'),
    fetch(model).then(async res=>{
      if(!res.ok)throw new Error('Model download failed');
      return new Uint8Array(await res.arrayBuffer());
    })
  ]);
  const {HandLandmarker,FilesetResolver}=module;
  const files=await FilesetResolver.forVisionTasks(path+'wasm');
  const params={runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.42,minHandPresenceConfidence:.42,minTrackingConfidence:.45};
  for (const delegate of ['GPU','CPU']){
    let detector;
    try{
      detector=await HandLandmarker.createFromOptions(files,{...params,baseOptions:{modelAssetBuffer:modelAssetBuffer.slice(),delegate}});
      const probe=typeof document==='undefined'?new OffscreenCanvas(128,128):document.createElement('canvas');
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
export const createVision=()=>create(local,local+'hand_landmarker.task');

async function onDevice(){
  try{return await createVision()}catch{return softwareTracker()}
}
// Only one frame is ever in flight. If the worker loses its graphics context,
// retry the current frame on the regular detector instead of breaking a take.
async function backgroundTracker(){
  const worker=new Worker(new URL('./vision-worker.js?v=3',import.meta.url));
  let fallback=null,closed=false;
  const submit=(bitmap,stamp)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Hand detector timeout')),bitmap?2800:30000);
    worker.onmessage=({data})=>{
      clearTimeout(timer);
      data.error?reject(new Error(data.error)):resolve(data);
    };
    worker.onerror=event=>{event.preventDefault();clearTimeout(timer);reject(new Error(event.message))};
    try{worker.postMessage({bitmap,stamp},bitmap?[bitmap]:[])}
    catch(e){bitmap?.close();clearTimeout(timer);reject(e)}
  });
  try{await submit(null,0)}
  catch(e){worker.terminate();throw e}
  return {
    get threaded(){return !fallback||!!fallback.threaded},
    get software(){return !!fallback?.software},
    async detectForVideo(frame,stamp){
      if(!fallback){
        try{
          const bitmap=typeof frame.transferToImageBitmap==='function'
            ?frame.transferToImageBitmap():await createImageBitmap(frame);
          if(closed){bitmap.close();throw Error('Tracker closed')}
          return await submit(bitmap,stamp);
        }catch(error){
          if(closed)throw error;
          worker.terminate();
          fallback=await onDevice();
          if(closed){fallback.close();throw Error('Tracker closed')}
        }
      }
      return fallback.detectForVideo(frame,stamp);
    },
    close(){closed=true;worker.terminate();fallback?.close()}
  };
}

export async function loadTracker(){
  const probe=document.createElement('canvas');
  const gl=probe.getContext('webgl2')||probe.getContext('webgl');
  if(!gl)return softwareTracker();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if(window.Worker&&window.OffscreenCanvas&&window.createImageBitmap){
    try{return await backgroundTracker()}catch{/* Worker GL unavailable on this device. */}
  }
  return onDevice();
}
