export const elapsed=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');
export function supportsRecording(){
  return !!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream);
}
// Prefer an MP4 compatible with mobile galleries. Fall back to browser-native WebM.
export function recordCanvas(canvas,mix,quality,onComplete,onFailure,fps=30){
  const tracks=mix?.getAudioTracks().filter(t=>t.readyState==='live')||[];
  // Keep sampling in lockstep with the renderer. An independent 30 Hz timer
  // can skip a finished frame, even when the canvas paints 30 times a second.
  const manual=typeof window.CanvasCaptureMediaStreamTrack?.prototype?.requestFrame==='function';
  const stream=canvas.captureStream(manual?0:fps);
  const video=stream.getVideoTracks()[0];
  if(video && 'contentHint' in video)video.contentHint='motion';
  const pixels=canvas.width*canvas.height;
  const level=pixels>1920*1080||fps>30&&pixels>1280*720?'2A':fps>30||pixels>1280*720?'28':'1F';
  const avc='video/mp4;codecs=avc1.42E0'+level;
  const bits=(quality===1080?10400000:6000000)*(fps>30?1.5:1);
  for(const track of tracks)stream.addTrack(track.clone());
  const codecs=tracks.length?[
    avc+',mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'
  ]:[
    avc,'video/mp4','video/webm;codecs=vp8','video/webm'
  ];
  let rec;
  const stopTracks=()=>stream.getTracks().forEach(t=>t.stop());
  const chunks=[];
  let failed=false;
  for(const type of [...codecs,'']){
    if(type && !MediaRecorder.isTypeSupported(type))continue;
    try{
      const options=type?{mimeType:type,videoBitsPerSecond:bits,audioBitsPerSecond:160000}:{};
      rec=new MediaRecorder(stream,options);
      rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
      rec.onerror=()=>{failed=true;stopTracks();onFailure()};
      rec.onstop=()=>{
        stopTracks();
        if(failed)return;
        if(!chunks.length){onFailure();return}
        const mime=(chunks[0].type||rec.mimeType||'video/webm').split(';')[0];
        const blob=new Blob(chunks,{type:mime});
        const ext=mime.includes('mp4')?'mp4':'webm';
        const name='Hollow-Purple-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext;
        onComplete({blob,ext,name,fps,width:canvas.width,height:canvas.height,url:URL.createObjectURL(blob),audio:!!tracks.length});
      };
      rec.start(1000);
      return {
        frame(){if(manual&&rec.state==='recording')video.requestFrame()},
        stop(){if(rec.state!=='inactive')rec.stop()}
      };
    }catch{if(rec){rec.onerror=rec.onstop=null}}
  }
  stopTracks();
  throw new Error('No working recorder format');
}
