export const elapsed=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');
export function supportsRecording(){
  return !!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream);
}

export function encoding(width,height,quality,fps,audio){
  // Constrain the requested AVC level using 16×16 macroblocks, including
  // the otherwise easy-to-miss 16:10 and portrait 60 fps cases.
  const blocks=Math.ceil(width/16)*Math.ceil(height/16),rate=blocks*fps;
  const level=blocks<=3600&&rate<=108000?'1F':blocks<=8192&&rate<=245760?'28':
    blocks<=8704&&rate<=522240?'2A':'32';
  const avc='video/mp4;codecs=avc1.42E0'+level;
  const bits=({540:3100000,720:6000000,1080:10400000}[quality]||6000000)*(fps>30?1.5:1);
  const codecs=[avc+(audio?',mp4a.40.2':''),'video/mp4',
    'video/webm;codecs=vp8'+(audio?',opus':''),'video/webm',''];
  return {codecs,bits};
}

// Deliver the finished canvas directly to the video track where available.
// With a busy compositor, captureStream may merge successive completed frames.
// Bound the write queue so the recording cannot build up a growing delay.
let preferCanvas=false;
function makeVideoTrack(canvas){
  if(preferCanvas||typeof window.MediaStreamTrackGenerator!=='function'||typeof window.VideoFrame!=='function')return null;
  let track,writer;
  try{
    new VideoFrame(canvas,{timestamp:0,alpha:'discard'}).close();
    track=new MediaStreamTrackGenerator({kind:'video'});
    writer=track.writable.getWriter();
  }catch{
    track?.stop();return null;
  }
  let stopped=false,pending=0,previous=-1;
  return {
    track,
    close(){
      if(stopped)return;
      stopped=true;
      writer.close().catch(()=>{});
    },
    send(fail){
      if(stopped||pending>=2)return;
      let frame;
      const error=()=>{
        if(stopped)return;
        preferCanvas=true;
        fail();
      };
      try{
        const timestamp=Math.max(previous+1,Math.round(performance.now()*1000));
        frame=new VideoFrame(canvas,{timestamp,alpha:'discard'});
        previous=timestamp;pending++;
        writer.write(frame).catch(error).finally(()=>{frame.close();pending--});
      }catch{frame?.close();error()}
    }
  };
}

// Only copies of live audio tracks belong to the encoder. The studio mix
// must stay alive for a second take and the mic must never reach speakers.
export function recordCanvas(canvas,mix,quality,onComplete,onFailure,fps=30){
  const audio=mix?.getAudioTracks().filter(t=>t.readyState==='live')||[];
  const {width,height}=canvas;
  const {codecs,bits}=encoding(width,height,quality,fps,audio.length>0);
  let stream,video,manual=false;
  const direct=makeVideoTrack(canvas);
  const release=()=>{
    direct?.close();
    stream?.getTracks().forEach(t=>t.stop());
  };
  try{
    if(direct){
      video=direct.track;stream=new MediaStream([video]);
    }else if(typeof window.CanvasCaptureMediaStreamTrack?.prototype?.requestFrame==='function'){
      try{
        // Let the browser capture repaints too. Some implementations merge
        // manual-only frame requests when the compositor is under load.
        stream=canvas.captureStream();video=stream.getVideoTracks()[0];
        manual=typeof video?.requestFrame==='function';
      }catch{}
    }
    if(!direct&&!manual){release();stream=canvas.captureStream(fps);video=stream.getVideoTracks()[0]}
    if(!video)throw Error('No canvas track');
    try{video.contentHint='motion'}catch{}
    for(const track of audio){
      const copy=track.clone();
      try{stream.addTrack(copy)}catch(error){copy.stop();throw error}
    }
  }catch(error){
    release();
    if(direct){direct.track.stop();preferCanvas=true;return recordCanvas(canvas,mix,quality,onComplete,onFailure,fps)}
    throw error;
  }
  for(const type of codecs){
    let rec,timer,settled=false;
    const chunks=[];
    // MediaRecorder can send both error and stop for one failure.
    const finish=success=>{
      if(settled)return;
      settled=true;clearTimeout(timer);
      release();
      if(!success||!chunks.length){if(direct)preferCanvas=true;onFailure();return}
      const mime=(chunks[0].type||rec.mimeType||type||'video/webm').split(';')[0];
      const blob=new Blob(chunks,{type:mime});
      const ext=mime.includes('mp4')?'mp4':'webm';
      const name='Hollow-Purple-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext;
      onComplete({blob,ext,name,fps,width,height,url:URL.createObjectURL(blob),audio:!!audio.length});
    };
    try{
      if(type&&MediaRecorder.isTypeSupported&&!MediaRecorder.isTypeSupported(type))continue;
      const options=type?{mimeType:type,videoBitsPerSecond:bits,audioBitsPerSecond:160000}:{};
      rec=new MediaRecorder(stream,options);
      rec.ondataavailable=e=>{if(!settled&&e.data?.size)chunks.push(e.data)};
      rec.onerror=()=>finish(false);
      rec.onstop=()=>finish(true);
      rec.start(1000);
      return {
        frame(){
          if(rec.state!=='recording')return;
          if(direct){direct.send(()=>finish(false));return}
          if(manual){
            try{video.requestFrame()}catch{finish(false)}
          }
        },
        stop(){
          if(settled||timer)return;
          timer=setTimeout(()=>finish(false),10000);
          try{if(rec.state!=='inactive')rec.stop()}catch{finish(false)}
        }
      };
    }catch{
      if(rec)rec.ondataavailable=rec.onerror=rec.onstop=null;
    }
  }
  release();
  if(direct){preferCanvas=true;return recordCanvas(canvas,mix,quality,onComplete,onFailure,fps)}
  throw Error('No working recorder format');
}
