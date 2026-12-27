import {icon} from './icons.js?v=3';
import {FrameClock,FrameLoop,FrameBudget,captureSize,CameraFrames,cropToFill} from './timing.mjs?v=3';
import {Casting,chargeTime} from './gesture.mjs?v=3';
import {Effects,demoScene,cycle,gestureTile,embers,warmEffects} from './fx.js?v=3';
import {TipMotion} from './motion.mjs?v=3';
import {Soundboard} from './sound.js?v=3';
import {loadTracker} from './tracker.js?v=3';
import {elapsed,recordCanvas,supportsRecording} from './recorder.js?v=3';

const $=id=>document.getElementById(id);
const all=selector=>Array.from(document.querySelectorAll(selector));
const canvas=$('output'),ctx=canvas.getContext('2d',{alpha:false});
const video=$('webcam'),stage=$('stage'),studio=$('studio');
let handInput,handCtx;
const frames=new CameraFrames(video),loop=new FrameLoop(draw),budget=new FrameBudget();
const lessonClock=new FrameClock();
const fx=new Effects(),casting=new Casting(),sound=new Soundboard(),tips=new TipMotion();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(orientation:portrait) and (max-width:1100px)');
const values={strength:.8,size:1,gentle:reducedMotion.matches};
let mode='preview',facing='user',format='auto',camera=null,audio=null,tracker=null;
let loading=false,generation=0,trackPromise=null,lastInference=0,lastSample=-1;
let recording=null,counting=false,saving=false,recordAt=0,delayTimer=null,demoAt=0;
let toastTimer,previousKind,lastArt=0,frameVersion=0,pausedAt=null,staleCamera=false;
let lastSerial=-1,lastExposure=-1,prevCrop=null,trackerTimer;
let wantsStats=false,wantsAim=true,hintsEnabled=true,mirrorOn=true;
const profileButtons=all('[name=profile]');
const prefKey='mugen.hollow-purple.controls.3';
const prefFields=['strength','size','gentle','hints','mirror','meter','guideAim','release','delay','quality','fps','useSound','language','volume'];
function readSettings(){
  try{
    const obj=JSON.parse(localStorage.getItem(prefKey));
    if(!obj)return;
    for(const id of prefFields){
      const value=obj[id],field=$(id);
      if(field.type==='checkbox'&&typeof value==='boolean')field.checked=value;
      else if(field.type==='range'&&Number.isFinite(+value)&&value!=='')field.value=value;
      else if(field.tagName==='SELECT'&&value!=='custom'&&Array.from(field.options).some(o=>o.value===value))field.value=value;
    }
    for(const btn of profileButtons)if(btn.value===obj.profile)btn.checked=true;
    if(['auto','1:1','16:9','9:16'].includes(obj.format))format=obj.format;
  }catch{}
}
function preferences(){
  try{
    const obj={format,profile:profileButtons.find(btn=>btn.checked).value};
    for(const id of prefFields){
      const field=$(id);obj[id]=field.type==='checkbox'?field.checked:field.value;
    }
    if(obj.language==='custom')obj.language='ja';
    localStorage.setItem(prefKey,JSON.stringify(obj));
  }catch{}
}
$('gentle').checked=values.gentle;
readSettings();
document.addEventListener('change',e=>{
  if(prefFields.includes(e.target.id)||e.target.name==='profile')preferences();
});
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
  if(!busy()&&pausedAt===null){
    pausedAt=performance.now();frameVersion++;frames.stop();
    if(mode==='live')resetGesture();
  }
  schedule();
}
for(const modal of all('dialog'))modal.addEventListener('close',()=>{
  sound.previewing=!!document.querySelector('dialog[open]');
  if(modal===$('soundPanel'))sound.cut();
  if(!sound.previewing){
    if(pausedAt!==null&&mode==='demo')demoAt+=performance.now()-pausedAt;
    pausedAt=null;
    if(mode==='live'){frames.start();lastExposure=-1;lastSerial=-1}
    if(mode!=='preview')budget.reset();
    schedule();
  }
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
  $('stats').hidden=preview||!wantsStats;
  schedule();
}
const stepCards=all('.step');
stepCards.forEach((el,index)=>gestureTile(el.querySelector('canvas'),index));
function showPose(kind){
  const key=mode+kind+hintsEnabled+!!recording;
  if(key===previousKind)return;
  previousKind=key;
  const hints={
    none:'Raise your index finger',idle:'Point with your index finger',
    blue:'Raise your middle finger too',red:'Raise your index finger too',
    dual:'Bring the two fingertips together',fusion:'Hold them together…',
    purple:casting.autoRelease?'Aim and flick to launch':'Flick to launch',shot:'Hollow Purple!',reset:'Spread your fingers to reset'
  };
  const active=['purple','fusion','shot'].includes(kind)?'purple':kind==='red'?'dual':kind;
  for(const step of stepCards)step.classList.toggle('active',mode!=='preview'&&step.dataset.step===active);
  $('hint').hidden=mode==='preview'||!hintsEnabled||!!recording;
  $('hint').textContent=hints[kind]||'';
}
function ratioName(){return format==='auto'?(mobile.matches?'9:16':'16:10'):format}
function fitFrame(){
  const box=$('frame'),W=stage.clientWidth,H=stage.clientHeight;
  const ratio=canvas.width/canvas.height;
  const fill=mode==='preview'&&format==='auto';
  box.style.width=(fill?W:Math.min(W,H*ratio))+'px';
  box.style.height=(fill?H:Math.min(H,W/ratio))+'px';
  if(mode==='preview'){
    const aw=Math.round(W),ah=Math.round(H);
    if($('embers').width!==aw||$('embers').height!==ah){
      $('embers').width=aw;$('embers').height=ah;
    }
  }
  lastArt=0;
  if(mode==='preview'&&reducedMotion.matches)schedule();
}
function resetGesture(){
  fx.clear();casting.reset();tips.clear();frameVersion++;lastSample=-1;lastSerial=-1;
  lastExposure=-1;prevCrop=null;lastInference=-Infinity;staleCamera=false;
  $('aim').setAttribute('hidden','');$('chargeBar').hidden=true;
  previousKind='';showPose('none');
}
function configureInput(){
  const [w,h]=[canvas.width,canvas.height];
  const factor=(tracker?.software?384:budget.profile==='smooth'?480:640)/Math.max(w,h);
  const fast=tracker?.threaded&&!tracker.software&&typeof OffscreenCanvas!=='undefined'&&OffscreenCanvas.prototype.transferToImageBitmap;
  try{handInput=fast?new OffscreenCanvas(1,1):document.createElement('canvas')}
  catch{handInput=document.createElement('canvas')}
  handInput.width=Math.round(w*factor);handInput.height=Math.round(h*factor);
  handCtx=handInput.getContext('2d',{alpha:false,willReadFrequently:!!tracker?.software});
}
function resizeVideo(){
  if(busy())return;
  const name=ratioName();
  const [x,y]=name.split(':').map(Number);
  const q=+$('quality').value;
  const [w,h]=captureSize(name,q);
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  $('aim').setAttribute('viewBox','0 0 '+w+' '+h);
  $('ratioLabel').textContent=name;
  studio.classList.toggle('tall',x<y && (mode!=='preview'||format!=='auto'));
  studio.classList.toggle('wide',x>y && format!=='auto');
  studio.classList.toggle('square',x===y);
  if(mode==='live')configureInput();
  else if(mode==='preview')ctx.clearRect(0,0,w,h);
  for(const btn of all('[data-format]'))btn.classList.toggle('active',format===btn.dataset.format);
  resetGesture();budget.reset();
  $('stats').textContent='Measuring…';
  if(mode==='demo'&&fx.back&&(fx.back.width!==w||fx.back.height!==h))fx.back=null;
  fitFrame();
}
new ResizeObserver(fitFrame).observe(stage);
mobile.addEventListener('change',resizeVideo);
function closeFormats(){$('formats').hidden=true;$('aspect').setAttribute('aria-expanded','false')}
$('aspect').onclick=()=>{
  $('formats').hidden=!$('formats').hidden;
  $('aspect').setAttribute('aria-expanded',String(!$('formats').hidden));
};
for(const btn of all('[data-format]'))btn.onclick=()=>{format=btn.dataset.format;closeFormats();resizeVideo();preferences()};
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
  if(mode==='preview')schedule();
}
$('strength').oninput=$('size').oninput=controls;
$('reset').onclick=()=>{$('strength').value=80;$('size').value=100;controls();preferences();toast('Effect controls reset')};
$('settingsBtn').onclick=()=>dialog('settings');
function updateSettings(){
  const name=profileButtons.find(btn=>btn.checked).value;
  if(budget.profile!==name||budget.target!==fps())budget.configure(name,fps());
  $('profileInfo').textContent={
    auto:'Adjusts sparks and lightning to keep movement smooth. Video size stays the same.',
    smooth:'Uses fewer particles and a smaller tracking image to leave more time for recording.',
    detail:'Keeps every effect at full detail. Best for devices with extra processing power.'
  }[name];
  values.gentle=$('gentle').checked;
  wantsStats=$('meter').checked;wantsAim=$('guideAim').checked;
  hintsEnabled=$('hints').checked;mirrorOn=$('mirror').checked;
  casting.autoRelease=$('release').value==='auto';
  $('stats').hidden=!wantsStats||mode==='preview';
  previousKind='';
}
for(const btn of profileButtons)btn.onchange=()=>{updateSettings();if(mode==='live')configureInput()};
for(const id of ['mirror','hints','gentle','meter','guideAim','release'])$(id).onchange=updateSettings;
updateSettings();
function cameraSettings(){
  const q=+$('quality').value;
  return {width:{ideal:captureSize('16:9',q)[0]},height:{ideal:q},frameRate:{ideal:fps(),max:fps()}};
}
$('fps').onchange=$('quality').onchange=async()=>{
  updateSettings();resizeVideo();
  const track=camera?.getVideoTracks()[0];
  if(!track?.applyConstraints)return;
  try{await track.applyConstraints(cameraSettings())}
  catch{toast('Keeping the current camera settings')}
};
$('defaults').onclick=()=>{
  for(const id of prefFields){
    const el=$(id);
    if(el.type==='checkbox')el.checked=el.defaultChecked;
    else if(el.tagName==='SELECT')el.selectedIndex=Math.max(0,Array.from(el.options).findIndex(o=>o.defaultSelected));
    else el.value=el.defaultValue;
  }
  $('gentle').checked=reducedMotion.matches;
  profileButtons[0].checked=true;format='auto';
  controls();selectVoice();setVolume();$('quality').onchange();preferences();
};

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
$('soundBtn').onclick=()=>{soundOn();sound.loadSounds();selectVoice();dialog('soundPanel')};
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
  sound.custom=null;$('customOption').hidden=true;$('language').value='ja';selectVoice();preferences();
};
setVolume();selectVoice();

function stopMic(){
  sound.detach();
  halt(audio);audio=null;renderUI();
}
let micPending=false,micRequest=0;
$('mic').onclick=async()=>{
  if(audio){stopMic();toast('Microphone off');return}
  if(micPending)return;
  micPending=true;const request=++micRequest;
  try{
    const mic=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(request!==micRequest||busy()||document.hidden){halt(mic);return}
    audio=mic;
    mic.getAudioTracks()[0].onended=()=>{if(audio===mic)stopMic()};
    toast('Microphone on for your next recording');
  }catch{if(request===micRequest&&!document.hidden)notify('Microphone unavailable','Allow microphone access to record your own voice. Effect sounds can still be included.')}
  finally{micPending=false;renderUI()}
};
function stopSource(stopSound=true){
  generation++;loading=false;mode='preview';sound.reset();frames.stop();
  if(stopSound)micRequest++;
  clearTimeout(trackerTimer);
  trackerTimer=setTimeout(releaseTracker,45000);
  if(fx.back){fx.back.width=fx.back.height=1;fx.back=null}
  handInput=handCtx=null;if(busy())resetGesture();
  halt(camera);camera=null;video.srcObject=null;
  if(stopSound)stopMic();
  resizeVideo();renderUI();
}
function releaseTracker(){
  if(loading||mode==='live')return;
  if(inferring||(trackPromise&&!tracker)){trackerTimer=setTimeout(releaseTracker,3000);return}
  tracker?.close?.();tracker=null;trackPromise=null;
}
function startDemo(){
  if(busy())return;
  soundOn();stopSource(false);mode='demo';demoAt=performance.now();
  if(pausedAt!==null)pausedAt=demoAt;
  resizeVideo();renderUI();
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
  clearTimeout(trackerTimer);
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
    // Load once. On a slow first visit overlap camera startup with the model.
    trackPromise??=loadTracker().then(model=>{
      tracker=model;return model;
    }).catch(error=>{trackPromise=null;throw error});
    const modelReady=trackPromise;
    modelReady.catch(()=>{});
    track.onended=()=>{if(camera===stream){finishRecording();stopSource();toast('Camera disconnected')}};
    track.onunmute=()=>{if(camera===stream&&video.paused)video.play().catch(()=>{})};
    await video.play();
    if(id!==generation)return;
    if(!tracker){
      tracking=true;$('loadMessage').textContent='Loading hand tracking…';
      await modelReady;
      if(id!==generation)return;
    }
    casting.grace=tracker.software?380:210;lag=0;
    mode='live';loading=false;frames.start();resizeVideo();renderUI();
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
  inferring=true;tips.pending=ref;
  try{
    const results=await tracker.detectForVideo(handInput,now);
    if(generation===id&&version===frameVersion){
      const done=performance.now();
      budget.sample(); // count completed inferences, independent of preview fps
      lag=lag?lag*.72+(done-now)*.28:done-now;
      casting.grace=Math.max(210,Math.min(490,lag*1.9+75));
      casting.feed(results.landmarks[0],done,w,h,mirror,now);
      if(casting.lastSeen===done)tips.anchor(ref,results.landmarks[0],mirror,casting.pose,done);
      else tips.tracks=null;
    }
  }catch(error){
    if(id!==generation||version!==frameVersion)return;
    console.warn('Hand tracking stopped',error);
    finishRecording();stopSource();
    try{tracker.close()}catch{}
    tracker=null;trackPromise=null;
    notify('Tracking stopped','Restart the camera to reload the hand tracker, or try the demo.',true);
  }finally{tips.pending=null;inferring=false}
}
const bar=$('chargeBar'),fill=bar.querySelector('b'),aimOverlay=$('aim'),aimLine=$('aimLine'),arrow=$('arrow');
function drawGuides(state,w,h){
  const charging=state.kind==='fusion'||state.kind==='purple';
  const show=charging&&wantsAim&&!state.pending;
  if(aimOverlay.hasAttribute('hidden')===show)aimOverlay.toggleAttribute('hidden',!show);
  const progress=charging&&hintsEnabled&&!state.pending;
  if(bar.hidden===progress)bar.hidden=!progress;
  if(progress)fill.style.transform='scaleX('+(state.kind==='purple'?1:Math.min(1,state.age/chargeTime))+')';
  if(!show)return;
  const {center,aim,scale}=state;
  const dim=Math.min(w,h);
  const gap=Math.min(scale*.47*values.size,dim*.18)+dim*.025;
  const end=gap+dim*.2,wing=dim*.018;
  const at=(d,side=0)=>Math.round(center.x+aim.x*d-aim.y*side)+' '+Math.round(center.y+aim.y*d+aim.x*side);
  aimLine.setAttribute('d','M'+at(gap)+'L'+at(end-2*wing));
  arrow.setAttribute('d','M'+at(end-wing,wing)+'L'+at(end)+'L'+at(end-wing,-wing));
}
function drawCamera(now){
  const vw=video.videoWidth,vh=video.videoHeight,w=canvas.width,h=canvas.height;
  if(!vw||!vh||video.readyState<2){
    if(lastExposure>=0&&now-lastExposure>800)markStale();
    return false;
  }
  if(!prevCrop||prevCrop.vw!==vw||prevCrop.vh!==vh){
    if(prevCrop)resetGesture();
    prevCrop={vw,vh,area:cropToFill(vw,vh,w,h)};
  }
  const serial=frames.read(now),fresh=serial!==lastSerial;
  if(fresh){
    lastExposure=now;lastSerial=serial;
    if(staleCamera){staleCamera=false;previousKind='';sound.reset()}
  }else if(now-lastExposure>800)markStale();
  const crop=prevCrop.area,mirror=facing==='user'&&mirrorOn;
  if(mirror)ctx.setTransform(-1,0,0,1,w,0);
  ctx.drawImage(video,...crop,0,0,w,h);
  if(mirror)ctx.setTransform(1,0,0,1,0,0);
  const active=casting.pose&&casting.pose.gesture!=='idle'&&!casting.fired&&now-casting.lastSeen<casting.grace;
  const prediction=active&&(tracker.software||lag>47)&&now-lastExposure<100;
  const ref=prediction?tips.sample(video,crop,w,h,serial):null;
  // A busy detector discards intermediate exposures. Only ever submit the newest.
  const period=!tracker.threaded?Math.min(180,Math.max(48,lag*1.8)):
    active&&budget.detail>0?(lag>0&&lag<12?14:21):29;
  if(!inferring&&tracker&&serial!==lastSample&&now-lastInference>=period-1&&now-lastExposure<145){
    lastSample=serial;lastInference=now;
    handCtx.drawImage(video,...crop,0,0,handInput.width,handInput.height);
    infer(now,w,h,mirror,generation,frameVersion,ref);
  }
  const offsets=ref&&tips.tracks?tips.follow(now,w,h,casting.pose):null;
  const state=casting.state(now,offsets);
  if(!staleCamera)showPose(state.kind);
  if(!state.pending)sound.cue(state.kind,now,state.aim?.x);
  fx.draw(ctx,state,now,values);drawGuides(state,w,h);
  return true;
}
function markStale(){
  if(staleCamera)return;
  staleCamera=true;
  showPose('none');$('hint').textContent='Waiting for the camera…';
  if(video.paused)video.play().catch(()=>{});
}

const takes=[];
const player=$('player');
function playbackRate(rate){
  player.playbackRate=rate;
  for(const btn of all('[data-rate]'))btn.setAttribute('aria-pressed',String(+btn.dataset.rate===rate));
}
for(const btn of all('[data-rate]'))btn.onclick=()=>playbackRate(+btn.dataset.rate);
$('loop').onclick=()=>{
  player.loop=!player.loop;$('loop').setAttribute('aria-pressed',String(player.loop));
};
function clearPlayer(){
  player.pause();player.onloadedmetadata=player.onerror=null;
  player.removeAttribute('src');player.load();
  $('share').onclick=null;$('save').removeAttribute('href');
}
let selected=0,serial=0,confirmDelete=false,stoppedAt=0;
function displayClips(index=0){
  const take=takes[index];selected=index;confirmDelete=false;
  $('clipCount').textContent=takes.length;$('clipCount').hidden=!takes.length;
  $('empty').hidden=!!take;$('saved').hidden=!take;
  clearPlayer();
  $('remove').style.color='';label('remove','Delete clip');
  if(!take){
    $('takeList').replaceChildren();
    dialog('clips');return;
  }
  player.src=take.url;player.load();playbackRate(1);
  player.onerror=()=>{
    $('takeInfo').textContent='Preview unavailable. Download the '+take.ext.toUpperCase()+' to play it on your device.';
  };
  const updateInfo=()=>$('takeInfo').textContent='Take '+take.number+' · '+elapsed(take.seconds)+' · '+take.width+'×'+take.height+' · '+take.ext.toUpperCase()+' · '+(take.blob.size/1048576).toFixed(1)+' MB'+(take.audio?' · With audio':' · Silent');
  updateInfo();
  $('player').onloadedmetadata=()=>{
    const duration=$('player').duration;
    if(Number.isFinite(duration)&&duration>0){
      take.seconds=duration;if(!confirmDelete)updateInfo();
    }
  };
  $('save').href=take.url;$('save').download=take.name;
  let file;
  $('share').hidden=true;
  if(navigator.canShare&&navigator.share){
    try{
      file=new File([take.blob],take.name,{type:take.blob.type});
      $('share').hidden=!navigator.canShare({files:[file]});
    }catch{}
  }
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
$('clips').onclose=clearPlayer;
let lock,lockGeneration=0,takeLimit,lastSecond=-1;
async function keepAwake(){
  if(document.hidden||!navigator.wakeLock)return;
  const id=++lockGeneration;
  try{
    const token=await navigator.wakeLock.request('screen');
    if(id!==lockGeneration||!recording||document.hidden)await token.release();
    else lock=token;
  }catch{}
}
function releaseTake(){
  clearTimeout(takeLimit);lockGeneration++;
  if(lock){lock.release().catch(()=>{});lock=null}
}
function recordingError(){
  releaseTake();recording=null;saving=false;cancelCount();stopMic();renderUI();
  notify('Recording unavailable','This browser could not save the clip. Try standard quality or open the site in a current version of Chrome or Safari.');
}
function startRecording(){
  if(document.hidden||mode==='preview'){cancelCount();return}
  counting=false;$('countdown').hidden=true;recordAt=performance.now();stoppedAt=0;
  lastSecond=0;
  if(mode==='demo'){sound.reset();demoAt=recordAt;fx.clear();demoScene(ctx,fx,0,recordAt,values)}
  try{
    $('timer').textContent='00:00';
    recording=recordCanvas(canvas,sound.stream(audio),+$('quality').value,take=>{
      take.seconds=Math.max(1,((stoppedAt||performance.now())-recordAt)/1000);
      releaseTake();
      take.number=++serial;takes.unshift(take);
      recording=null;saving=false;
      stopMic();
      if(ratioName()!==$('ratioLabel').textContent||mode==='preview')resizeVideo();
      renderUI();displayClips();
    },recordingError,fps());
    takeLimit=setTimeout(finishRecording,120000);
    keepAwake();renderUI();
    // Paint a complete first frame before asking the encoder to sample.
    if(mode==='live')drawCamera(performance.now());
    recording?.frame();
    loop.clock.reset();loop.clock.tick(performance.now(),fps());
  }catch{recordingError()}
}
function cancelCount(){
  clearTimeout(delayTimer);counting=false;renderUI();
}
function beginCountdown(){
  closeFormats();
  const seconds=+$('delay').value;
  if(!seconds){startRecording();return}
  const deadline=performance.now()+1000*seconds;
  counting=true;renderUI();
  const tick=()=>{
    if(!counting)return;
    const remaining=deadline-performance.now();
    if(remaining<=5){startRecording();return}
    const label=Math.ceil(remaining/1000);
    $('countdown').textContent=label;
    delayTimer=setTimeout(tick,Math.max(6,remaining-1000*(label-1)));
  };
  tick();
}
function finishRecording(){
  if(counting)cancelCount();
  if(!recording||saving)return;
  const rec=recording;stoppedAt=performance.now();
  saving=true;recording=null;releaseTake();renderUI();rec.stop();
}
$('record').onclick=()=>{
  if(busy()){finishRecording();return}
  if(!supportsRecording()){recordingError();return}
  soundOn();sound.loadSounds();
  if(mode==='preview')startCamera(true);
  else beginCountdown();
};

const lessons=[
  ['Find your frame','Tap Start camera and allow access. Keep one hand and your wrist in view, with light on your palm. Use 9:16 for vertical videos.',0,1700],
  ['Index finger → blue','Curl your other fingers in. Raise your index finger and move it slowly. The blue orb follows its tip.',250,1660],
  ['Middle finger → red','Keep your index finger up and raise your middle finger next to it. Make a V so you can see the red and blue orbs separately.',1750,3800],
  ['Join the two fingertips','Close the V and hold for a second. The colours merge into a single purple orb. Keep your ring and little fingers curled.',3670,6290],
  ['Aim and launch','Follow the arrow with both joined fingers and flick forward. Holding also fires after 2.5 seconds unless you choose Flick only. Spread to reset.',4750,8530],
  ['Record your take','Use the speaker to choose a voice. Tap Record, wait for the countdown, then cast. Tap Stop and Download before leaving. Only turn on the mic to add your own audio.',0,8800]
];
let lesson=0,lessonAt=0;
const lessonFx=new Effects(),lessonCtx=$('lesson').getContext('2d');
lessons.forEach((item,i)=>{
  const btn=document.createElement('button');btn.ariaLabel='Tutorial step '+(i+1);
  btn.onclick=()=>showLesson(i);$('dots').append(btn);
});
function showLesson(index){
  lesson=index;lessonAt=performance.now();lessonFx.clear();lessonClock.reset();
  $('lessonTitle').textContent=lessons[index][0];$('lessonText').textContent=lessons[index][1];
  $('back').disabled=index===0;
  $('next').textContent=index===lessons.length-1?'Done':'Next';
  all('#dots button').forEach((btn,i)=>btn.classList.toggle('active',i===index));
}
$('back').onclick=()=>showLesson(lesson-1);
$('next').onclick=()=>lesson===lessons.length-1?$('guideModal').close():showLesson(lesson+1);
document.querySelector('[data-action=tutorial]').onclick=()=>{showLesson(0);dialog('guideModal')};
const artCtx=$('embers').getContext('2d');
function schedule(){
  if(document.hidden){loop.set(0);return}
  if($('guideModal').open){loop.set(30);return}
  if(pausedAt!==null||saving){loop.set(0);return}
  if(mode==='preview'){
    if(reducedMotion.matches||!values.strength||loading){
      loop.set(0);
      if(!lastArt&&!loading){lastArt=performance.now();embers(artCtx,lastArt,values.strength)}
      return;
    }
    loop.set(15);return;
  }
  loop.set(fps());
}
function draw(now){
  if(document.hidden)return;
  if($('guideModal').open){
    if(!lessonClock.tick(now,30))return;
    const [, ,a,b]=lessons[lesson];
    demoScene(lessonCtx,lessonFx,a+((now-lessonAt)%(b-a)),now,{size:1,strength:.85,gentle:values.gentle,detail:1});
    return;
  }
  if(mode==='preview'){
    embers(artCtx,now,values.strength);lastArt=now;return;
  }
  if(recording){
    const s=Math.max(0,Math.floor((now-recordAt)/1000));
    if(s!==lastSecond){$('timer').textContent=elapsed(s);lastSecond=s}
    if(s>=120){finishRecording();return}
  }
  values.detail=budget.profile==='auto'&&mode==='live'&&lag>100?Math.min(1,budget.detail):budget.detail;
  let ready=true;
  if(mode==='demo'){
    const age=Math.max(0,now-demoAt);
    const kind=demoScene(ctx,fx,age,now,values);
    sound.cue(kind,now,.48);showPose(kind);$('progress').style.transform='scaleX('+((age%cycle)/cycle)+')';
  }else ready=drawCamera(now);
  if(ready)recording?.frame();
  const metrics=budget.paint(now,performance.now()-now);
  if(wantsStats&&metrics){
    const tracking=mode==='live'?' · '+metrics.tracking+' scans/s · '+Math.round(lag)+' ms':'';
    $('stats').textContent=metrics.fps+' fps'+tracking+' · '+['Smooth','Balanced','Detail'][values.detail];
  }
}
function pauseInputs(){
  loop.set(0);sound.reset();micRequest++;
  if(mode==='live'||loading||audio||busy()){
    finishRecording();stopSource();
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)pauseInputs();
  else{
    if(mode==='demo'){demoAt=performance.now();fx.clear();budget.reset()}
    schedule();
  }
});
window.addEventListener('pagehide',pauseInputs);
window.addEventListener('pageshow',schedule);
reducedMotion.addEventListener('change',schedule);
if(window.requestIdleCallback)requestIdleCallback(warmEffects,{timeout:1800});
else setTimeout(warmEffects,300);
controls();resizeVideo();renderUI();
