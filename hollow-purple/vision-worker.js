// A classic worker supports the runtime's WASM loader, which uses importScripts.
let tracker;
self.onmessage=async({data})=>{
  const {bitmap,stamp}=data;
  try{
    if(!tracker){
      const {createVision}=await import('./tracker.js?v=3');
      tracker=await createVision();
    }
    const landmarks=bitmap?tracker.detectForVideo(bitmap,stamp).landmarks:[];
    self.postMessage({landmarks});
  }catch(error){self.postMessage({error:String(error)})}
  finally{bitmap?.close()}
};
