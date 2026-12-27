// Keep a phase-locked deadline. Never draw a burst of missed frames.
export class FrameClock{
  constructor(){this.reset()}
  reset(){this.due=null;this.last=null;this.period=0}
  tick(now,hz){
    const dt=1000/hz;
    if(dt!==this.period){this.due=this.last=null;this.period=dt}
    if(this.due!==null&&(now<this.due-2||now-this.last<dt*.56))return false;
    this.due=this.due===null||now-this.due>=dt*.8?now+dt:this.due+dt;
    this.last=now;
    return true;
  }
}

// One display callback, with a deadline alarm for throttled embedded views.
// The alarm moves to the next deadline whenever vsync paints in time.
export class FrameLoop{
  constructor(render){
    this.render=render;
    this.clock=new FrameClock();
    this.raf=0;this.timer=0;this.target=0;
    this.vsync=stamp=>{
      this.raf=0;
      this.step(performance.now(),stamp);
    };
    this.alarm=()=>{
      this.timer=0;
      this.step(performance.now());
    };
  }
  set(hz){
    if(hz===this.target)return;
    cancelAnimationFrame(this.raf);clearTimeout(this.timer);
    this.raf=this.timer=0;this.clock.reset();this.target=hz;
    if(hz)this.raf=requestAnimationFrame(this.vsync);
  }
  step(now,stamp=now){
    const hz=this.target;
    if(!hz)return;
    // Use the display timestamp to absorb small variations in callback cost.
    const t=Math.max(now-5,Math.min(now,stamp));
    if(this.clock.tick(t,hz)){
      clearTimeout(this.timer);this.timer=0;
      // A transient camera or canvas error must not cancel every future tick.
      try{this.render(now)}
      catch(error){
        if(!this.raf&&this.target)this.raf=requestAnimationFrame(this.vsync);
        throw error;
      }
      if(this.target!==hz)return;
    }
    if(!this.timer){
      const dt=1000/hz;
      const wait=this.clock.due-performance.now();
      this.timer=setTimeout(this.alarm,Math.max(2,wait+Math.min(7,dt*.24)));
    }
    if(!this.raf)this.raf=requestAnimationFrame(this.vsync);
  }
}

// Change only the decoration budget. Camera crop, encoding resolution,
// gesture distances and playback speed stay fixed for the entire take.
export class FrameBudget{
  constructor(){this.configure('auto',30)}
  configure(profile,hz){
    this.profile=profile;this.target=hz;
    this.detail=profile==='smooth'?0:profile==='detail'?2:1;
    this.reset();
  }
  reset(){
    this.since=null;this.prev=null;this.cost=this.frames=this.samples=this.late=this.good=0;
    this.last=null;
  }
  sample(){this.samples++}
  paint(now,cost){
    const ms=1000/this.target;
    if(this.prev===null||now-this.prev>1250){
      this.reset();this.since=this.prev=now;return null;
    }
    if(now-this.prev>ms*1.48)this.late++;
    this.prev=now;this.frames++;this.cost+=cost;
    const elapsed=now-this.since;
    if(elapsed<990)return null;
    const rate=this.frames*1000/elapsed;
    const slow=this.late/this.frames>.1||this.cost/this.frames>.69*ms||rate<.86*this.target;
    const fast=this.late<=1&&this.cost/this.frames<.43*ms&&rate>=this.target*.97;
    if(this.profile==='auto'){
      this.good=fast?this.good+1:0;
      if(slow){this.detail=Math.max(0,this.detail-1);this.good=0}
      else if(this.good>=6){this.detail=Math.min(2,this.detail+1);this.good=0}
    }
    this.last={fps:Math.round(rate),tracking:Math.round(this.samples*1000/elapsed),detail:this.detail};
    this.since=now;this.cost=this.frames=this.samples=this.late=0;
    return this.last;
  }
}

export function captureSize(name,q){
  const side={540:960,720:1280,1080:1920}[q]||1280;
  switch(name){
    case '9:16':return [q,side];
    case '1:1':return [q,q];
    case '16:9':return [side,q];
    default:return [side,side*.625];
  }
}

// A video clock can advance without the camera providing another image.
// Each detector request must consume a distinct presented frame.
export class CameraFrames{
  constructor(video){this.video=video;this.stop()}
  stop(){
    this.epoch=(this.epoch||0)+1;
    if(this.handle!=null)this.video.cancelVideoFrameCallback?.(this.handle);
    this.handle=null;this.serial=0;this.time=-1;this.presented=-Infinity;
  }
  start(){
    this.stop();
    const v=this.video,epoch=this.epoch;
    if(!v.requestVideoFrameCallback)return;
    const frame=(now,meta)=>{
      if(epoch!==this.epoch)return;
      if(meta.mediaTime!==this.time||this.presented===-Infinity)this.serial++;
      this.time=meta.mediaTime;this.presented=now;
      this.handle=v.requestVideoFrameCallback(frame);
    };
    this.handle=v.requestVideoFrameCallback(frame);
  }
  read(now){
    if(this.handle!==null&&this.serial&&now-this.presented<180)return this.serial;
    const time=this.video.currentTime;
    if(time!==this.time){this.time=time;this.serial++}
    return this.serial;
  }
}

export function cropToFill(vw,vh,w,h){
  const ratio=Math.min(vw/w,vh/h);
  const sw=w*ratio,sh=h*ratio;
  return [(vw-sw)*.5,(vh-sh)*.5,sw,sh];
}
