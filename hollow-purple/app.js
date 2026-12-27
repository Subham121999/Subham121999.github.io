import {icon} from './icons.js';
import {Casting} from './gesture.mjs';
import {Effects,demoScene,cycle,gestureTile,embers} from './fx.js';
import {loadTracker} from './tracker.js';
import {elapsed,recordCanvas,supportsRecording} from './recorder.js';

const $=id=>document.getElementById(id);
const all=selector=>Array.from(document.querySelectorAll(selector));
const canvas=$('output'),ctx=canvas.getContext('2d',{alpha:false});
const video=$('webcam'),stage=$('stage'),studio=$('studio');
const handInput=document.createElement('canvas');
const handCtx=handInput.getContext('2d',{alpha:false});
const fx=new Effects(),casting=new Casting();
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=matchMedia('(max-width:700px)');
const values={strength:.8,size:1,gentle:reducedMotion.matches};
let mode='preview',facing='user',format='auto',camera=null,audio=null,tracker=null;
let loading=false,generation=0,trackPromise=null,lastInference=0,lastSample=-1;
let recording=null,counting=false,saving=false,recordAt=0,delayTimer=null,demoAt=0;
let toastTimer,previousKind,lastPaint=0,lastArt=0;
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
  if(!$(id).open)$(id).showModal();
}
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
  for(const id of ['start','switch','demo','aspect','mic','quality','mirror','delay','library','settingsBtn'])$(id).disabled=loading||busy();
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
    purple:'Flick up to release',shot:'Hollow Purple!',reset:'Spread your fingers to reset'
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
  fx.clear();casting.reset();lastSample=-1;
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
$('mirror').onchange=()=>{fx.clear();casting.reset()};
$('quality').onchange=resizeVideo;
$('hints').onchange=()=>previousKind='';

function stopMic(){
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
  }catch{notify('Microphone unavailable','Allow microphone access in your browser to record sound. You can still record a silent clip.')}
  finally{micPending=false;renderUI()}
};
function stopSource(stopSound=true){
  generation++;loading=false;mode='preview';
  halt(camera);camera=null;video.srcObject=null;
  if(stopSound)stopMic();
  casting.reset();fx.clear();resizeVideo();renderUI();
}
function startDemo(){
  if(busy())return;
  stopSource(false);mode='demo';demoAt=performance.now();resizeVideo();renderUI();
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
  closeFormats();stopSource(false);
  const id=++generation;loading=true;renderUI();
  $('loadMessage').textContent=switching?'Switching camera…':'Opening camera…';
  let tracking=false;
  try{
    const q=+$('quality').value;
    const stream=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:switching?{exact:facing}:{ideal:facing},width:{ideal:q===1080?1920:1280},height:{ideal:q},frameRate:{ideal:30}},audio:false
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
    casting.grace=tracker.software?535:230;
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
let inferring=false;
async function infer(now,w,h,mirror,id){
  inferring=true;
  try{
    const results=await tracker.detectForVideo(handInput,now);
    if(generation===id&&w===canvas.width&&h===canvas.height)casting.feed(results.landmarks[0],performance.now(),w,h,mirror);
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
  if(!inferring&&tracker&&now-lastInference>=39&&(video.currentTime!==lastSample||now-lastInference>100)){
    lastSample=video.currentTime;lastInference=now;
    handCtx.drawImage(video,...crop,0,0,handInput.width,handInput.height);
    infer(now,w,h,mirror,generation);
  }
  const state=casting.state(now);
  showPose(state.kind);fx.draw(ctx,state,now,values);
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
  if(mode==='demo'){demoAt=recordAt;fx.clear();demoScene(ctx,fx,0,recordAt,values)}
  try{
    $('timer').textContent='00:00';
    recording=recordCanvas(canvas,audio,+$('quality').value,take=>{
      take.seconds=Math.max(1,Math.floor(((stoppedAt||performance.now())-recordAt)/1000));
      take.number=++serial;takes.unshift(take);
      recording=null;saving=false;
      stopMic();renderUI();displayClips();
    },recordingError);
    renderUI();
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
  if(mode==='preview')startCamera(true);
  else beginCountdown();
};

const lessons=[
  ['Find your frame','Tap Start camera and allow access. Keep one hand and your wrist in view, with light on your palm. Use 9:16 for vertical videos.',0,1700],
  ['Index finger → blue','Curl your other fingers in. Raise your index finger and move it slowly. The blue orb follows its tip.',250,1660],
  ['Middle finger → red','Keep your index finger up and raise your middle finger next to it. Make a V so you can see the red and blue orbs separately.',1750,3800],
  ['Join the two fingertips','Close the V and hold for a second. Red and blue spin together into Hollow Purple. Flick both fingers upward to launch, or hold still for auto-release.',3670,8180],
  ['Record your take','Tap Record, wait for the countdown, then perform the gestures. Tap Stop and Download. The mic starts off. Your clips stay in this tab until you reload or close it.',0,8800]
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
  if(document.hidden||now-lastPaint<1000/43)return;
  lastPaint=now;
  if($('guideModal').open){
    const [, ,a,b]=lessons[lesson];
    demoScene(lessonCtx,lessonFx,a+((now-lessonAt)%(b-a)),now,{size:1,strength:.85,gentle:values.gentle});
  }
  if(recording){
    const s=Math.max(0,(now-recordAt)/1000);
    $('timer').textContent=elapsed(s);
    if(s>=120)finishRecording();
  }
  if(mode==='demo'){
    const age=now-demoAt;
    const kind=demoScene(ctx,fx,age,now,values);
    showPose(kind);$('progress').style.width=(100*(age%cycle)/cycle)+'%';
  }else if(mode==='live')drawCamera(now);
  else if(lastArt===0||(!reducedMotion.matches&&now-lastArt>50)){
    embers(artCtx,now,values.strength);lastArt=now;
  }
}
function pauseInputs(){
  if(mode==='live'||loading||audio||busy()){
    finishRecording();stopSource();
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseInputs()});
window.addEventListener('pagehide',pauseInputs);
// Canvas capture needs a steady clock even when embedded views slow down requestAnimationFrame.
function animate(now){draw(now);requestAnimationFrame(animate)}
setInterval(()=>{
  const now=performance.now();
  if((mode!=='preview'||$('guideModal').open)&&now-lastPaint>=31)draw(now);
},33);
controls();resizeVideo();renderUI();requestAnimationFrame(animate);
