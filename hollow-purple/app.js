import {icon} from './icons.js?v=2';
import {Casting} from './gesture.mjs?v=2';
import {Effects,demoScene,cycle,gestureTile,embers,warmEffects} from './fx.js?v=2';
import {TipMotion} from './motion.mjs';
import {Soundboard} from './sound.js';
import {loadTracker} from './tracker.js?v=2';
import {elapsed,recordCanvas,supportsRecording} from './recorder.js?v=2';

const $=id=>document.getElementById(id);
const all=selector=>Array.from(document.querySelectorAll(selector));
const canvas=$('output'),ctx=canvas.getContext('2d',{alpha:false});
const video=$('webcam'),stage=$('stage'),studio=$('studio');
const handInput=document.createElement('canvas');
const handCtx=handInput.getContext('2d',{alpha:false});
const fx=new Effects(),casting=new Casting(),sound=new Soundboard(),tips=new TipMotion();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width:700px)');
const values={strength:.8,size:1,gentle:reducedMotion.matches};
let mode='preview',facing='user',format='auto',camera=null,audio=null,tracker=null;
let loading=false,generation=0,trackPromise=null,lastInference=0,lastSample=-1;
let recording=null,counting=false,saving=false,recordAt=0,delayTimer=null,demoAt=0;
let toastTimer,previousKind,lastPaint=0,lastArt=0,nextFrame=0,frameVersion=0;
const fps=()=>+$('fps').value;
const busy=()=>!!(recording||saving||counting);
const halt=stream=>stream?.getTracks().forEach(track=>track.stop());
const setIcon=(id,name)=>icon($(id).querySelector('i'),name);
function label(id,text){
  $(id).title=text;$(id).setAttribute('aria-label',text);
}
function toast(text){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
function dialog(id){
  closeFormats();
  sound.previewing=true;sound.cut();
  if(!$(id).open)$(id).showModal();
}
for(const modal of all('dialog'))modal.addEventListener('close',()=>{
  sound.previewing=!!document.querySelector('dialog[open]');
  if(modal===$('soundPanel'))sound.cut();
});
for(const btn of all('[data-close]'))btn.onclick=()=>btn.closest('dialog').close();
for(const modal of all('dialog'))modal.addEventListener('click',event=>{
  const r=modal.getBoundingClientRect();
  if(event.target===modal && (event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))modal.close();
});
function notify(title,message,offer=false){
  $('noticeTitle').textContent=title;$('noticeMessage').textContent=message;
  $('tryDemo').hidden=!offer;dialog('notice');
}
$('tryDemo').onclick=()=>{$('notice').close();startDemo()};
$('noticeBtn').onclick=()=>$('notice').close();
function renderUI(){
  const live=mode==='live',demo=mode==='demo',preview=mode==='preview';
  studio.classList.toggle('live',live);studio.classList.toggle('demoing',demo);
  studio.classList.toggle('recording',!!recording);studio.classList.toggle('counting',counting);
  $('load').hidden=!loading;
  $('poster').hidden=$('embers').hidden=!preview;
  $('progress').hidden=!demo;
  $('mode').textContent=recording?'Rec':demo?'Demo':live?'Live':'Preview';
  $('timer').hidden=!recording;
  $('demo').hidden=live;
  $('demo').querySelector('span').textContent=demo?'End demo':'Play demo';
  setIcon('demo',demo?'x':'play');
  $('start').querySelector('span').textContent=live?'Stop camera':'Start camera';
  setIcon('start',live?'stop':'video');
  $('record').querySelector('span').textContent=recording?'Stop':counting?'Cancel':saving?'Saving…':'Record';
  $('record').disabled=loading||saving;
  for(const id of ['start','switch','demo','aspect','mic','quality','fps','soundBtn','mirror','delay','library','settingsBtn'])$(id).disabled=loading||busy();
  $('switch').disabled=loading||busy()||demo;
  document.querySelector('[data-action=tutorial]').disabled=loading||busy();
  $('mic').setAttribute('aria-pressed',String(!!audio));
  setIcon('mic',audio?'mic':'micOff');label('mic',audio?'Turn off microphone':'Turn on microphone');
  label('switch',facing==='user'?'Switch to rear camera':'Switch to front camera');
  $('countdown').hidden=!counting;
  if(preview)showPose('none');
}
const stepCards=all('.step');
stepCards.forEach((el,index)=>gestureTile(el.querySelector('canvas'),index));
function showPose(kind){
  const key=mode+kind+$('hints').checked+!!recording;
  if(key===previousKind)return;
  previousKind=key;
  const hints={
    none:'Raise your index finger',idle:'Point with your index finger',
    blue:'Raise your middle finger too',red:'Raise your index finger too',
    dual:'Bring the two fingertips together',fusion:'Hold them together…',
    purple:'Aim and flick to launch',shot:'Hollow Purple!',reset:'Spread your fingers to reset'
  };
  const active=['purple','fusion','shot'].includes(kind)?'purple':kind==='red'?'dual':kind;
  for(const step of stepCards)step.classList.toggle('active',mode!=='preview'&&step.dataset.step===active);
  $('hint').hidden=mode==='preview'||!$('hints').checked||!!recording;
  $('hint').textContent=hints[kind]||'';
}
function ratioName(){return format==='auto'?(mobile.matches?'9:16':'16:10'):format}
function fitFrame(){
  const box=$('frame'),W=stage.clientWidth,H=stage.clientHeight;
  const ratio=canvas.width/canvas.height;
  const fill=mode==='preview'&&format==='auto';
  box.style.width=(fill?W:Math.min(W,H*ratio))+'px';
  box.style.height=(fill?H:Math.min(H,W/ratio))+'px';
  $('embers').width=Math.round(box.clientWidth*1.2);$('embers').height=Math.round(box.clientHeight*1.2);
  lastArt=0;
}
function resizeVideo(){
  if(busy())return;
  const name=ratioName();
  const [x,y]=name.split(':').map(Number);
  const q=+$('quality').value;
  const longSide=q===1080?1920:1280;
  const dims={'16:10':[longSide,longSide*.625],'1:1':[q,q],'9:16':[q,longSide],'16:9':[longSide,q]};
  [canvas.width,canvas.height]=dims[name];
  $('ratioLabel').textContent=name;
  studio.classList.toggle('tall',x<y && (mode!=='preview'||format!=='auto'));
  studio.classList.toggle('wide',x>y && format!=='auto');
  studio.classList.toggle('square',x===y);
  handInput.width=Math.round(640*x/Math.max(x,y));handInput.height=Math.round(640*y/Math.max(x,y));
  for(const btn of all('[data-format]'))btn.classList.toggle('active',format===btn.dataset.format);
  fx.clear();casting.reset();tips.clear();frameVersion++;lastSample=-1;nextFrame=0;
  fitFrame();
}
new ResizeObserver(fitFrame).observe(stage);
mobile.addEventListener('change',resizeVideo);
function closeFormats(){$('formats').hidden=true;$('aspect').setAttribute('aria-expanded','false')}
$('aspect').onclick=()=>{
  $('formats').hidden=!$('formats').hidden;
  $('aspect').setAttribute('aria-expanded',String(!$('formats').hidden));
};
for(const btn of all('[data-format]'))btn.onclick=()=>{format=btn.dataset.format;closeFormats();resizeVideo()};
document.addEventListener('click',e=>{if(!e.target.closest('.aspectWrap'))closeFormats()});
function expand(value){
  studio.classList.toggle('full',value);setIcon('expand',value?'collapse':'expand');
  label('expand',value?'Exit full screen':'Full screen');fitFrame();
}
$('expand').onclick=()=>expand(!studio.classList.contains('full'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')){
    if(!$('formats').hidden)closeFormats();else expand(false);
  }
});
function controls(){
  for(const [id,key] of [['strength','strength'],['size','size']]){
    const slider=$(id);values[key]=slider.value/100;
    $(id+'Out').textContent=slider.value+'%';
    slider.style.setProperty('--fill',100*(slider.value-slider.min)/(slider.max-slider.min)+'%');
  }
  $('poster').style.filter='brightness('+(values.strength*.7+.44)+') saturate('+(values.strength*.75+.4)+')';
  $('poster').style.transform='scale('+(1+Math.max(0,values.size-1)*.55)+')';
  $('poster').style.transformOrigin='50% 36%';
  lastArt=0;
}
$('strength').oninput=$('size').oninput=controls;
$('reset').onclick=()=>{$('strength').value=80;$('size').value=100;controls();toast('Effect controls reset')};
$('settingsBtn').onclick=()=>dialog('settings');
$('gentle').checked=values.gentle;
$('gentle').onchange=()=>values.gentle=$('gentle').checked;
$('mirror').onchange=()=>{fx.clear();casting.reset();tips.clear();frameVersion++};
function cameraSettings(){
  const q=+$('quality').value;
  return {width:{ideal:q===1080?1920:1280},height:{ideal:q},frameRate:{ideal:fps()}};
}
$('fps').onchange=$('quality').onchange=async()=>{
  resizeVideo();
  const track=camera?.getVideoTracks()[0];
  if(!track?.applyConstraints)return;
  try{await track.applyConstraints(cameraSettings())}
  catch{toast('Keeping the current camera settings')}
};
$('hints').onchange=()=>previousKind='';

function fillSlider(el){
  el.style.setProperty('--fill',100*(el.value-el.min)/Math.max(.01,el.max-el.min)+'%');
}
function setVolume(){
  const volume=$('volume'),on=$('useSound').checked;
  sound.setVolume(volume.value/100,on);
  $('volumeOut').textContent=volume.value+'%';
  fillSlider(volume);
  setIcon('soundBtn',on&&sound.level?'volume':'mute');
  $('testAudio').disabled=!on||sound.level===0;
}
function selectVoice(){
  sound.cut();sound.language=$('language').value;
  const name={ja:'Kyoshiki Murasaki · Japanese',en:'Hollow Purple · English',hi:'Kaal Shakti Purple · Hindi',off:'Voice off',custom:sound.custom?.name};
  $('voiceTrim').hidden=sound.language!=='custom';
  $('voiceName').textContent=name[sound.language];
}
function soundOn(){
  if(!sound.unlock()&&sound.enabled)toast('Sound is unavailable in this browser');
}
$('soundBtn').onclick=()=>{soundOn();selectVoice();dialog('soundPanel')};
$('useSound').onchange=$('volume').oninput=setVolume;
$('language').onchange=selectVoice;
$('chooseVoice').onclick=()=>{soundOn();$('voiceFile').click()};
$('testAudio').onclick=async()=>{
  if(!sound.unlock()){$('voiceName').textContent='This browser could not start audio.';return}
  const loaded=await sound.ready;
  if(!$('soundPanel').open)return;
  selectVoice();
  if(!loaded&&(!sound.buffers.cast||!sound.buffers.fuse||(!sound.voice&&sound.language!=='off'))){
    $('voiceName').textContent='Some sounds did not load. Check your connection and reload.';
  }
  sound.fuse();sound.play('cast',.92,Math.max(2.5,(sound.voice?.duration||0)+.15),.24);
};
function voiceTrim(){
  const clip=sound.custom;if(!clip)return;
  sound.cut();
  clip.start=+$('voiceStart').value;
  $('voiceLength').max=Math.min(8,clip.buffer.duration-clip.start);
  clip.duration=Math.min(+$('voiceLength').value,clip.buffer.duration-clip.start);
  $('voiceStartOut').textContent=clip.start.toFixed(2)+'s';
  $('voiceLengthOut').textContent=clip.duration.toFixed(2)+'s';
  fillSlider($('voiceStart'));fillSlider($('voiceLength'));
}
$('voiceStart').oninput=$('voiceLength').oninput=voiceTrim;
$('voiceFile').onchange=async()=>{
  const file=$('voiceFile').files[0];if(!file)return;
  sound.cut();$('voiceName').textContent='Reading clip…';$('chooseVoice').disabled=true;
  try{
    await sound.loadClip(file);
    $('voiceStart').max=Math.max(0,sound.custom.buffer.duration-.15);
    $('voiceStart').value=0;$('voiceLength').max=8;$('voiceLength').value=sound.custom.duration;
    $('customOption').hidden=false;$('language').value='custom';
    selectVoice();voiceTrim();
  }catch(e){
    $('voiceName').textContent=e.name==='Error'?e.message:'This clip could not be read. Try an MP3 or WAV file.';
  }finally{$('chooseVoice').disabled=false;$('voiceFile').value=''}
};
$('removeVoice').onclick=()=>{
  sound.custom=null;$('customOption').hidden=true;$('language').value='ja';selectVoice();
};
setVolume();selectVoice();

function stopMic(){
  sound.detach();
  halt(audio);audio=null;renderUI();
}
let micPending=false;
$('mic').onclick=async()=>{
  if(audio){stopMic();toast('Microphone off');return}
  if(micPending)return;
  micPending=true;
  try{
    const mic=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(busy()||document.hidden){halt(mic);return}
    audio=mic;
    mic.getAudioTracks()[0].onended=()=>{if(audio===mic)stopMic()};
    toast('Microphone on for your next recording');
  }catch{notify('Microphone unavailable','Allow microphone access to record your own voice. Effect sounds can still be included.')}
  finally{micPending=false;renderUI()}
};
function stopSource(stopSound=true){
  generation++;loading=false;mode='preview';sound.reset();
  halt(camera);camera=null;video.srcObject=null;
  if(stopSound)stopMic();
  casting.reset();fx.clear();resizeVideo();renderUI();
}
function startDemo(){
  if(busy())return;
  soundOn();stopSource(false);mode='demo';demoAt=performance.now();resizeVideo();renderUI();
}
$('demo').onclick=()=>mode==='demo'?stopSource():startDemo();
function cameraError(error){
  if(!window.isSecureContext)return 'Open the HTTPS link directly in Chrome or Safari to start the camera.';
  if(!navigator.mediaDevices?.getUserMedia)return 'This browser has no camera access. Open the site in a regular browser, or play the demo.';
  if(['NotAllowedError','SecurityError'].includes(error.name))return 'Open the site in Chrome or Safari, allow camera access in site settings and try again. Some in-app browsers block the camera.';
  if(['NotFoundError','DevicesNotFoundError','OverconstrainedError'].includes(error.name))return 'No camera was found. Connect a camera, or try the demo to practise and record the effect.';
  if(error.name==='NotReadableError')return 'The camera is busy. Close other camera apps and try again.';
  return 'Could not open this camera. Try a different browser or check your device permissions.';
}
async function startCamera(thenRecord=false,switching=false){
  if(loading||busy())return;
  soundOn();closeFormats();stopSource(false);
  const id=++generation;loading=true;renderUI();
  $('loadMessage').textContent=switching?'Switching camera…':'Opening camera…';
  let tracking=false;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:switching?{exact:facing}:{ideal:facing},...cameraSettings()},audio:false
    });
    if(id!==generation){halt(stream);return}
    camera=stream;video.srcObject=stream;
    const track=stream.getVideoTracks()[0];
    facing=track.getSettings?.().facingMode||facing;
    track.onended=()=>{if(camera===stream){finishRecording();stopSource();toast('Camera disconnected')}};
    await video.play();
    if(id!==generation)return;
    if(!tracker){
      tracking=true;$('loadMessage').textContent='Loading hand tracking…';
      trackPromise??=loadTracker().catch(error=>{trackPromise=null;throw error});
      tracker=await trackPromise;
      if(id!==generation)return;
    }
    casting.grace=tracker.software?380:210;lag=0;
    mode='live';loading=false;resizeVideo();renderUI();
    if(thenRecord)beginCountdown();
  }catch(error){
    if(id!==generation)return;
    if(tracking)console.warn('Could not start tracker',error);
    stopSource(false);
    if(switching && !tracking && ['OverconstrainedError','NotFoundError','NotReadableError'].includes(error.name)){
      facing=facing==='user'?'environment':'user';toast('No other camera available');return startCamera();
    }
    if(tracking)notify('Hand tracking unavailable','Check your connection and reload the page to load the hand model. The demo works without the tracker.',true);
    else notify('Camera unavailable',cameraError(error),true);
  }
}
$('start').onclick=()=>mode==='live'?stopSource():startCamera();
$('cancel').onclick=()=>stopSource();
$('switch').onclick=()=>{
  facing=facing==='user'?'environment':'user';
  if(mode==='live')startCamera(false,true);
  else{renderUI();toast(facing==='user'?'Front camera selected':'Rear camera selected')}
};
let inferring=false,lag=0;
async function infer(now,w,h,mirror,id,version,ref){
  inferring=true;
  try{
    const results=await tracker.detectForVideo(handInput,now);
    if(generation===id&&version===frameVersion){
      const done=performance.now();
      lag=lag?lag*.72+(done-now)*.28:done-now;
      casting.grace=Math.max(210,Math.min(490,lag*1.9+75));
      casting.feed(results.landmarks[0],done,w,h,mirror,now);
      if(casting.lastSeen===done)tips.anchor(ref,results.landmarks[0],mirror,casting.pose,done);
    }
  }catch(error){
    if(id!==generation)return;
    console.warn('Hand tracking stopped',error);
    finishRecording();stopSource();
    try{tracker.close()}catch{}
    tracker=null;trackPromise=null;
    notify('Tracking stopped','Restart the camera to reload the hand tracker, or try the demo.',true);
  }finally{inferring=false}
}
function drawCamera(now){
  const vw=video.videoWidth,vh=video.videoHeight,w=canvas.width,h=canvas.height;
  if(!vw||!vh||video.readyState<2)return;
  const factor=Math.max(w/vw,h/vh),sw=w/factor,sh=h/factor;
  const crop=[(vw-sw)/2,(vh-sh)/2,sw,sh];
  const mirror=facing==='user'&&$('mirror').checked;
  ctx.save();
  if(mirror)ctx.setTransform(-1,0,0,1,w,0);
  ctx.drawImage(video,...crop,0,0,w,h);
  ctx.restore();
  const ref=tracker?.software||lag>53?tips.sample(video,crop,w,h):null;
  if(!inferring&&tracker&&now-lastInference>=23&&(video.currentTime!==lastSample||now-lastInference>100)){
    lastSample=video.currentTime;lastInference=now;
    handCtx.drawImage(video,...crop,0,0,handInput.width,handInput.height);
    infer(now,w,h,mirror,generation,frameVersion,ref);
  }
  const offsets=ref&&!casting.fired?tips.follow(now,w,h,casting.pose):null;
  const state=casting.state(now,offsets);
  showPose(state.kind);
  if(!state.pending)sound.cue(state.kind,now,state.aim?.x);
  fx.draw(ctx,state,now,values);
}

const takes=[];
let selected=0,serial=0,confirmDelete=false,stoppedAt=0;
function displayClips(index=0){
  const take=takes[index];selected=index;confirmDelete=false;
  $('clipCount').textContent=takes.length;$('clipCount').hidden=!takes.length;
  $('empty').hidden=!!take;$('saved').hidden=!take;
  $('player').pause();
  $('remove').style.color='';label('remove','Delete clip');
  if(!take){
    $('player').removeAttribute('src');$('player').load();$('save').removeAttribute('href');
    dialog('clips');return;
  }
  $('player').src=take.url;$('player').load();
  const updateInfo=()=>$('takeInfo').textContent='Take '+take.number+' · '+elapsed(take.seconds)+' · '+take.ext.toUpperCase()+' · '+(take.blob.size/1048576).toFixed(1)+' MB'+(take.audio?' · With audio':' · Silent');
  updateInfo();
  $('player').onloadedmetadata=()=>{
    const duration=$('player').duration;
    if(Number.isFinite(duration)&&duration>0){
      take.seconds=duration;updateInfo();
    }
  };
  $('save').href=take.url;$('save').download=take.name;
  const file=new File([take.blob],take.name,{type:take.blob.type});
  $('share').hidden=!navigator.canShare?.({files:[file]});
  $('share').onclick=async()=>{
    try{await navigator.share({files:[file]})}
    catch(e){if(e.name!=='AbortError')$('takeInfo').textContent='Sharing unavailable. Download the clip instead.'}
  };
  $('takeList').replaceChildren();
  if(takes.length>1)takes.forEach((item,i)=>{
    const button=document.createElement('button');
    button.innerHTML='<span>Take '+item.number+'</span><span>'+elapsed(item.seconds)+'</span>';
    button.classList.toggle('active',i===index);
    button.onclick=()=>displayClips(i);
    $('takeList').append(button);
  });
  dialog('clips');
}
$('remove').onclick=()=>{
  if(!confirmDelete){
    confirmDelete=true;$('remove').style.color='#ff6c8c';label('remove','Confirm deletion');
    $('takeInfo').textContent='Tap the bin again to delete this take.';return;
  }
  const [old]=takes.splice(selected,1);
  URL.revokeObjectURL(old.url);displayClips();
};
$('library').onclick=()=>displayClips(0);
$('clips').onclose=()=>$('player').pause();
function recordingError(){
  cancelCount();recording=null;saving=false;stopMic();renderUI();
  notify('Recording unavailable','This browser could not save the clip. Try standard quality or open the site in a current version of Chrome or Safari.');
}
function startRecording(){
  counting=false;$('countdown').hidden=true;recordAt=performance.now();stoppedAt=0;
  if(mode==='demo'){sound.reset();demoAt=recordAt;fx.clear();demoScene(ctx,fx,0,recordAt,values)}
  try{
    $('timer').textContent='00:00';
    recording=recordCanvas(canvas,sound.stream(audio),+$('quality').value,take=>{
      take.seconds=Math.max(1,Math.floor(((stoppedAt||performance.now())-recordAt)/1000));
      take.number=++serial;takes.unshift(take);
      recording=null;saving=false;
      stopMic();renderUI();displayClips();
    },recordingError,fps());
    recording.frame();nextFrame=recordAt+1000/fps();renderUI();
  }catch{recordingError()}
}
function cancelCount(){
  clearInterval(delayTimer);counting=false;renderUI();
}
function beginCountdown(){
  closeFormats();
  let seconds=+$('delay').value;
  if(!seconds){startRecording();return}
  $('countdown').textContent=seconds;counting=true;renderUI();
  delayTimer=setInterval(()=>{
    seconds--;
    if(seconds<1){clearInterval(delayTimer);startRecording()}
    else $('countdown').textContent=seconds;
  },1000);
}
function finishRecording(){
  if(counting)cancelCount();
  if(!recording||saving)return;
  const rec=recording;stoppedAt=performance.now();
  saving=true;recording=null;renderUI();rec.stop();
}
$('record').onclick=()=>{
  if(busy()){finishRecording();return}
  if(!supportsRecording()){recordingError();return}
  soundOn();
  if(mode==='preview')startCamera(true);
  else beginCountdown();
};

const lessons=[
  ['Find your frame','Tap Start camera and allow access. Keep one hand and your wrist in view, with light on your palm. Use 9:16 for vertical videos.',0,1700],
  ['Index finger → blue','Curl your other fingers in. Raise your index finger and move it slowly. The blue orb follows its tip.',250,1660],
  ['Middle finger → red','Keep your index finger up and raise your middle finger next to it. Make a V so you can see the red and blue orbs separately.',1750,3800],
  ['Join the two fingertips','Close the V and hold for a second. The colours merge into a single purple orb. Keep your ring and little fingers curled.',3670,6290],
  ['Aim and launch','Point both joined fingers where you want the shot to go on screen. Flick them in that direction or hold for automatic release. Spread them to reset.',4750,8530],
  ['Record your take','Use the speaker to choose a voice. Tap Record, wait for the countdown, then cast. Tap Stop and Download before leaving. Only turn on the mic to add your own audio.',0,8800]
];
let lesson=0,lessonAt=0;
const lessonFx=new Effects(),lessonCtx=$('lesson').getContext('2d');
lessons.forEach((item,i)=>{
  const btn=document.createElement('button');btn.ariaLabel='Tutorial step '+(i+1);
  btn.onclick=()=>showLesson(i);$('dots').append(btn);
});
function showLesson(index){
  lesson=index;lessonAt=performance.now();lessonFx.clear();
  $('lessonTitle').textContent=lessons[index][0];$('lessonText').textContent=lessons[index][1];
  $('back').disabled=index===0;
  $('next').textContent=index===lessons.length-1?'Done':'Next';
  all('#dots button').forEach((btn,i)=>btn.classList.toggle('active',i===index));
}
$('back').onclick=()=>showLesson(lesson-1);
$('next').onclick=()=>lesson===lessons.length-1?$('guideModal').close():showLesson(lesson+1);
document.querySelector('[data-action=tutorial]').onclick=()=>{showLesson(0);dialog('guideModal')};
const artCtx=$('embers').getContext('2d');
function draw(now){
  if(document.hidden||now<nextFrame-1.75)return;
  const interval=1000/fps();
  nextFrame=(now-nextFrame>=interval?now:nextFrame)+interval;
  lastPaint=now;
  if($('guideModal').open){
    const [, ,a,b]=lessons[lesson];
    demoScene(lessonCtx,lessonFx,a+((now-lessonAt)%(b-a)),now,{size:1,strength:.85,gentle:values.gentle});
  }
  if(recording){
    const s=Math.max(0,(now-recordAt)/1000);
    const time=elapsed(s);if(time!==$('timer').textContent)$('timer').textContent=time;
    if(s>=120)finishRecording();
  }
  if($('clips').open && mode==='demo')return;
  if(mode==='demo'){
    const age=Math.max(0,now-demoAt);
    const kind=demoScene(ctx,fx,age,now,values);
    sound.cue(kind,now,.48);showPose(kind);$('progress').style.width=(100*(age%cycle)/cycle)+'%';
  }else if(mode==='live')drawCamera(now);
  else if(lastArt===0||(!reducedMotion.matches&&now-lastArt>50)){
    embers(artCtx,now,values.strength);lastArt=now;
  }
  recording?.frame();
}
function pauseInputs(){
  sound.reset();
  if(mode==='live'||loading||audio||busy()){
    finishRecording();stopSource();
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseInputs()});
window.addEventListener('pagehide',pauseInputs);
// Canvas capture needs a steady clock even when embedded views slow down requestAnimationFrame.
function animate(){draw(performance.now());requestAnimationFrame(animate)}
setInterval(()=>{
  const now=performance.now();
  if((mode!=='preview'||$('guideModal').open)&&now-lastPaint>=1000/fps())draw(now);
},10);
if(window.requestIdleCallback)requestIdleCallback(warmEffects,{timeout:1800});
else setTimeout(warmEffects,300);
controls();resizeVideo();renderUI();requestAnimationFrame(animate);
