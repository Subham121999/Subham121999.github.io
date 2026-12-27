import test from 'node:test';
import assert from 'node:assert/strict';
import {FrameClock,FrameBudget,CameraFrames,captureSize,cropToFill} from '../timing.mjs';
import {recordCanvas,encoding} from '../recorder.js';
import {Casting,readPose} from '../gesture.mjs';

test('clock maintains cadence across common phone displays',()=>{
  for(const display of [60,90,120,144]){
    for(const target of [30,60]){
      const clock=new FrameClock(),times=[];
      for(let i=0;i<display*10;i++){
        const stamp=i*1000/display;
        if(clock.tick(stamp,target))times.push(stamp);
      }
      assert.ok(Math.abs(times.length-10*target)<=1,display+' Hz at '+target+' fps gave '+times.length);
      assert.ok(times.every((time,i)=>!i||time-times[i-1]>=.56*1000/target));
    }
  }
});
test('a pause never creates a burst of catch-up frames',()=>{
  const c=new FrameClock();
  assert.equal(c.tick(5,30),true);
  assert.equal(c.tick(350,30),true);
  for(const time of [351,352,353,360,369])assert.equal(c.tick(time,30),false);
  assert.ok(c.tick(383,30));
  c.reset();assert.ok(c.tick(387,60));
});
test('auto throttles quickly but only recovers after six healthy windows',()=>{
  const b=new FrameBudget();let now=0;b.paint(0,0);
  function render(n,dt,cost){for(let j=0;j<n;j++)b.paint(now+=dt,cost)}
  assert.equal(b.detail,1);
  render(20,50,2);assert.equal(b.detail,0);
  render(150,1000/30,2);assert.equal(b.detail,0);
  render(30,1000/30,2);assert.equal(b.detail,1);
  render(180,1000/30,2);assert.equal(b.detail,2);
  render(30,1000/30,26);assert.equal(b.detail,1);
});
test('manual detail and smooth profiles stay locked under changing load',()=>{
  const budget=new FrameBudget();
  for(const mode of ['smooth','detail']){
    budget.configure(mode,60);
    for(let i=0;i<600;i++)budget.paint(i*1000/60,i<500?0:22);
    assert.equal(budget.detail,mode==='smooth'?0:2);
    assert.equal(budget.last.fps,60);
  }
});
test('meter separates completed hand scans from drawn frames',()=>{
  const b=new FrameBudget();b.paint(0,0);
  for(let i=1;i<=30;i++){if(i%3===0)b.sample();b.paint(i*1000/30,2)}
  assert.equal(b.last.fps,30);assert.equal(b.last.tracking,10);
});
test('camera callback counts a real exposure once and ignores old sessions',()=>{
  let notify,handle=0,cleared;
  const v={currentTime:0,requestVideoFrameCallback(fn){notify=fn;return ++handle},cancelVideoFrameCallback(h){cleared=h}};
  const frames=new CameraFrames(v);
  frames.start();notify(4,{mediaTime:0});v.currentTime=.005;
  assert.equal(frames.read(10),1);
  notify(36,{mediaTime:0});assert.equal(frames.read(39),1);
  notify(68,{mediaTime:.067});assert.equal(frames.read(71),2);
  const old=notify,prev=handle;frames.start();old(115,{mediaTime:.1});
  assert.equal(cleared,prev);assert.equal(frames.serial,0);
  notify(118,{mediaTime:0});assert.equal(frames.serial,1);
  frames.stop();assert.equal(cleared,handle);
});
test('older cameras can still use currentTime to deduplicate images',()=>{
  const video={currentTime:.5},frames=new CameraFrames(video);frames.start();
  assert.equal(frames.read(0),1);assert.equal(frames.read(50),1);
  video.currentTime=.6;assert.equal(frames.read(110),2);
});
test('all supported encoder sizes are even and have centered, undistorted camera crops',()=>{
  for(const quality of [540,720,1080])for(const format of ['9:16','16:9','1:1','16:10']){
    const [width,height]=captureSize(format,quality),[x,y]=format.split(':').map(Number);
    assert.equal(width*y,height*x);
    assert.equal(width%2+height%2,0);
    for(const [vw,vh] of [[1920,1080],[900,1920],[1600,1200]]){
      const [left,top,w,h]=cropToFill(vw,vh,width,height);
      assert.equal(left*2+w,vw);assert.equal(top*2+h,vh);
      assert.ok(Math.abs(w/h-x/y)<1e-6&&left>=-1e-5&&top>=-1e-5);
    }
  }
  assert.deepEqual(captureSize('9:16',540),[540,960]);
});
test('codec profiles account for 16:10, portrait and 60 fps exports',()=>{
  assert.match(encoding(720,1280,720,30,true).codecs[0],/1F,mp4a/);
  assert.match(encoding(1920,1200,1080,60,false).codecs[0],/32$/);
  assert.match(encoding(1080,1920,1080,60,true).codecs[0],/2A,mp4a/);
  assert.ok(encoding(540,960,540,30,false).bits<encoding(720,1280,720,30,false).bits);
});
function hand(delta=0,dx=0,wrist=true){
  const pts=Array.from({length:21},()=>({x:.5,y:.8}));
  for(let f=0;f<4;f++)for(let j=0;j<4;j++){
    pts[5+4*f+j]={x:.414+f*.048,y:f<2?.62-j*.06:[.62,.57,.62,.65][j]};
  }
  return pts.map((p,i)=>({x:p.x+dx,y:p.y-((i>=5&&i<=12)||wrist?delta:0)}));
}
function ready(){
  const c=new Casting();
  for(let i=0;i<=1600;i+=40)c.feed(hand(),i,900,900,false);
  assert.equal(c.state(1600).kind,'purple');return c;
}
test('manual mode holds indefinitely and fires when flicked',()=>{
  const c=ready();c.autoRelease=false;
  for(let i=1640;i<=5600;i+=40){
    c.feed(hand(),i,900,900,false);
    assert.equal(c.state(i).kind,'purple');
  }
  c.feed(hand(.1),5640,900,900,false);assert.equal(c.state(5640).kind,'shot');
});
test('a missed frame just before the deadline cannot cause an automatic shot',()=>{
  const c=ready();
  for(let i=1640;i<2580;i+=40)c.feed(hand(),i,900,900,false);
  c.feed([],2600,900,900,false);
  assert.equal(c.state(2600).kind,'purple');
  assert.equal(c.state(2800).kind,'none');
});
test('duplicate, reordered and stale worker responses cannot move the orb',()=>{
  const c=ready(),pose=c.pose;
  c.feed(hand(.18),1650,900,900,false,1600);
  c.feed(hand(.18),1680,900,900,false,1540);
  c.feed(hand(.18),2200,900,900,false,1790);
  assert.equal(c.pose,pose);assert.equal(c.state(2200).kind,'none');
});
test('a one-frame wrist swap keeps the original charge intact',()=>{
  const c=ready(),pos=c.pose.center;
  c.feed(hand(0,.39),1640,900,900,false);
  assert.equal(c.state(1640).kind,'purple');assert.deepEqual(c.pose.center,pos);
  c.feed(hand(),1680,900,900,false);
  assert.equal(c.state(1680).kind,'purple');
});
test('a fingertip spike alone cannot launch but a confirmed finger flick does',()=>{
  const c=ready();
  c.feed(hand(.08,0,false),1640,900,900,false);assert.equal(c.state(1640).kind,'purple');
  c.feed(hand(),1680,900,900,false);assert.equal(c.state(1680).kind,'purple');
  c.feed(hand(.08,0,false),1720,900,900,false);assert.equal(c.state(1720).kind,'purple');
  c.feed(hand(.09,0,false),1760,900,900,false);assert.equal(c.state(1760).kind,'shot');
});
test('low sample rate forward movement works and sideways motion only aims',()=>{
  const c=ready();c.grace=380;
  c.feed(hand(0,.09),1800,900,900,false);assert.equal(c.state(1800).kind,'purple');
  c.feed(hand(.07,.09),2000,900,900,false);assert.equal(c.state(2000).kind,'shot');
});
test('incomplete or off-frame fingertips never generate a floating orb',()=>{
  const points=hand();
  points[8]=null;assert.equal(readPose(points,900,900,false),null);
  assert.equal(readPose(hand(.62),900,900,true),null);
  assert.equal(readPose(hand(),0,900,true),null);
});

function recordingMocks(t){
  const originals={};
  const bind=(name,value)=>{originals[name]=Object.getOwnPropertyDescriptor(globalThis,name);globalThis[name]=value};
  t.after(()=>{for(const [name,d] of Object.entries(originals))if(d)Object.defineProperty(globalThis,name,d);else delete globalThis[name]});
  class Video{
    count=0;
    requestFrame(){this.count++}
    stop(){this.stopped=true}
  }
  class Stream{
    constructor(tracks){this.tracks=tracks}
    getTracks(){return this.tracks}
    getVideoTracks(){return [this.tracks[0]]}
    addTrack(t){this.tracks.push(t)}
  }
  const devices=[];
  class Recorder{
    static isTypeSupported(s){return s.includes('webm')}
    constructor(stream,opt){devices.push(this);this.stream=stream;this.mimeType=opt.mimeType}
    start(){this.state='recording'}
    stop(){
      this.state='inactive';
      this.ondataavailable({data:new Blob(['payload'],{type:this.mimeType})});
      this.onstop();
    }
  }
  bind('window',globalThis);bind('CanvasCaptureMediaStreamTrack',Video);
  bind('MediaRecorder',Recorder);bind('MediaStream',Stream);
  const mix={getAudioTracks(){return [{readyState:'live',clone:()=>new Video()}]}};
  const canvas={width:540,height:960,captureStream(){return new Stream([new Video()])}};
  return {devices,canvas,mix,bind,Video};
}
test('a WebM fallback captures manual frames, closes copied tracks and completes only once',t=>{
  const {devices,canvas,mix}=recordingMocks(t);let take,completed=0;
  const rec=recordCanvas(canvas,mix,540,data=>{take=data;completed++},assert.fail);
  rec.frame();rec.frame();rec.stop();rec.stop();
  const tracks=devices[0].stream.getTracks();
  assert.equal(tracks.length,2);assert.equal(tracks[0].count,2);assert.ok(tracks.every(t=>t.stopped));
  assert.equal(take.ext,'webm');assert.ok(take.audio);assert.equal(completed,1);
  URL.revokeObjectURL(take.url);
});
test('encoder failure plus a late stop releases tracks and reports one error',t=>{
  const {devices,canvas}=recordingMocks(t);let errors=0;
  recordCanvas(canvas,null,720,assert.fail,()=>errors++);
  devices[0].onerror();devices[0].onstop();
  assert.equal(errors,1);assert.ok(devices[0].stream.getTracks().every(t=>t.stopped));
});
test('direct capture limits queued frames and releases them after writing',async t=>{
  const {canvas,bind,Video}=recordingMocks(t);
  const writes=[],done=[];
  bind('VideoFrame',class{close(){this.closed=true}});
  bind('MediaStreamTrackGenerator',class extends Video{
    writable={getWriter:()=>({write:f=>new Promise(resolve=>{writes.push(f);done.push(resolve)}),close:async()=>{}})}
  });
  const rec=recordCanvas(canvas,null,720,data=>URL.revokeObjectURL(data.url),assert.fail);
  for(let i=0;i<20;i++)rec.frame();
  assert.equal(writes.length,2);assert.ok(writes.every(f=>!f.closed));
  done.forEach(fn=>fn());await new Promise(resolve=>setImmediate(resolve));
  assert.ok(writes.every(f=>f.closed));rec.stop();
});
