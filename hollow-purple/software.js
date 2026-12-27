// The hand detector and the skeleton model run on the device, with no face or body inference.
export async function initSoftware(){
  const root=new URL('./software/',import.meta.url).href;
  const {Human}=await import(root+'human.esm.js');
  const engine=new Human({
    backend:'wasm',wasmPath:root,modelBasePath:root,wasmPlatformFetch:true,debug:false,
    cacheModels:false,cacheSensitivity:0,warmup:'none',
    filter:{enabled:false},gesture:{enabled:false},face:{enabled:false},
    body:{enabled:false},object:{enabled:false},segmentation:{enabled:false},
    hand:{enabled:true,detector:{modelPath:'handdetect.json'},skeleton:{modelPath:'handskeleton.json'},landmarks:true,minConfidence:.34,maxDetected:1,skipFrames:4,skipTime:340}
  });
  await engine.load();
  return async frame=>{
    const result=await engine.detect(frame);
    if(result.error)throw new Error(result.error);
    const hand=result.hand?.[0];
    // Reuse the tracked palm box between detections, never a stale set of
    // keypoints. Search the whole frame immediately after losing the hand.
    engine.config.cacheSensitivity=hand?.keypoints?.length===21?3.5:0;
    const points=hand?.keypoints;
    if(points?.length!==21)return {landmarks:[]};
    return {landmarks:[points.map(([x,y,z])=>({x:x/frame.width,y:y/frame.height,z:z/frame.width}))]};
  };
}
if(typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope){
  const init=initSoftware();
  self.onmessage=async({data})=>{
    try{
      const detect=await init;
      self.postMessage(data ? await detect(data) : {ready:true});
    }catch(error){self.postMessage({error:String(error)})}
  };
}
