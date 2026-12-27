export const elapsed=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');
export function supportsRecording(){
  return !!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream);
}
// Prefer an MP4 compatible with mobile galleries. Fall back to browser-native WebM.
export function recordCanvas(canvas,mic,quality,onComplete,onFailure){
  const tracks=mic?.getAudioTracks().filter(t=>t.readyState==='live')||[];
  const stream=canvas.captureStream(30);
  for(const track of tracks)stream.addTrack(track.clone());
  const codecs=tracks.length?[
    'video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'
  ]:[
    'video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8','video/webm'
  ];
  let rec;
  const stopTracks=()=>stream.getTracks().forEach(t=>t.stop());
  const chunks=[];
  let failed=false;
  for(const type of [...codecs,'']){
    if(type && !MediaRecorder.isTypeSupported(type))continue;
    try{
      const options=type?{mimeType:type,videoBitsPerSecond:quality===1080?8000000:4800000}:{};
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
        onComplete({blob,ext,name,url:URL.createObjectURL(blob),audio:!!tracks.length});
      };
      rec.start(1000);
      return {stop(){if(rec.state!=='inactive')rec.stop()}};
    }catch{if(rec){rec.onerror=rec.onstop=null}}
  }
  stopTracks();
  throw new Error('No working recorder format');
}
