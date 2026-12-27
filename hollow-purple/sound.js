// The microphone only reaches the recording mixer. The effect bus reaches
// both the speakers and the mixer, so headphones work and the mic can't feed back.
const asset=name=>new URL('./audio/'+name+'.mp3',import.meta.url).href;
const voices=['ja','en','hi'];
export class Soundboard{
  constructor(){
    this.level=.78;this.buffers={};this.playing=new Set();this.last={};this.lastKind='none';
    this.custom=null;this.micNode=null;this.enabled=true;this.previewing=false;
    this.language='ja';
  }
  unlock(){
    if(!this.ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return false;
      try{
        const ctx=this.ctx=new Audio({latencyHint:'interactive'});
        this.bus=ctx.createGain();this.bus.gain.value=this.enabled?this.level:0;
        this.bus.connect(ctx.destination);
        this.mix=ctx.createMediaStreamDestination();
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-5;limiter.knee.value=3;limiter.ratio.value=10;
        limiter.attack.value=.003;limiter.release.value=.12;
        this.bus.connect(limiter);limiter.connect(this.mix);this.limiter=limiter;
        this.ready=Promise.allSettled(['blue','red','fuse','cast',...voices].map(async name=>{
          const res=await fetch(asset(name));
          if(!res.ok)throw new Error('Audio download failed');
          this.buffers[name]=await ctx.decodeAudioData(await res.arrayBuffer());
        })).then(items=>{this.loaded=true;return items.every(i=>i.status==='fulfilled')});
      }catch{this.unavailable=true;return false}
    }
    if(this.unavailable)return false;
    if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
    return true;
  }
  setVolume(value,enabled){
    this.level=value;this.enabled=enabled;
    if(this.bus)this.bus.gain.setTargetAtTime(enabled?value:0,this.ctx.currentTime,.014);
    if(!enabled)this.cut();
  }
  stream(mic){
    this.detach();
    if(!this.mix||this.unavailable||!this.enabled||!this.level)return mic;
    if(mic?.getAudioTracks().some(track=>track.readyState==='live')){
      this.micNode=this.ctx.createMediaStreamSource(mic);
      this.micNode.connect(this.limiter);
    }
    return this.mix.stream;
  }
  detach(){this.micNode?.disconnect();this.micNode=null}
  cut(name){
    for(const item of this.playing){
      if(name && name!==item.name)continue;
      try{
        const now=this.ctx.currentTime;
        item.gain.gain.cancelScheduledValues(now);
        item.gain.gain.setTargetAtTime(0,now,.008);
        item.source.stop(now+.035);
      }catch{}
      this.playing.delete(item);
    }
  }
  reset(){this.cut();this.last={};this.lastKind='none'}
  get voice(){
    if(this.language==='custom')return this.custom;
    const buffer=this.buffers[this.language];
    return buffer?{buffer,start:0,duration:buffer.duration}:null;
  }
  play(name,level=1,delay=0,pan=0){
    const ctx=this.ctx;
    const voice=name==='voice'?this.voice:null;
    const buf=voice?.buffer||this.buffers[name];
    if(!ctx||!buf||!this.enabled||this.unavailable)return false;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buf;source.connect(gain);
    if(ctx.createStereoPanner && pan){
      const panner=ctx.createStereoPanner();panner.pan.value=pan;
      gain.connect(panner).connect(this.bus);
    }else gain.connect(this.bus);
    const time=ctx.currentTime+delay,start=voice?.start||0,duration=voice?.duration||buf.duration;
    gain.gain.setValueAtTime(0,time);
    gain.gain.linearRampToValueAtTime(level,time+.008);
    gain.gain.setValueAtTime(level,time+Math.max(.012,duration-.035));
    gain.gain.linearRampToValueAtTime(0,time+duration);
    const item={source,gain,name};
    this.playing.add(item);source.onended=()=>{this.playing.delete(item);gain.disconnect();source.disconnect()};
    source.start(time,start,duration);
    return true;
  }
  fuse(){
    const voiced=this.play('voice',1,.065);
    this.play('fuse',voiced?.41:.81);
  }
  cue(kind,now,pan=0){
    if(!this.enabled||!this.ctx||this.previewing||!this.loaded)return;
    const before=this.lastKind;
    if(kind===before)return;
    this.lastKind=kind;
    const sound=(name,level,lock=850,delay=0,pan=0)=>{
      if(now-(this.last[name]??-Infinity)<lock)return;
      if(this.play(name,level,delay,pan))this.last[name]=now;
    };
    if(['none','idle','blue','dual'].includes(kind)&&['fusion','purple'].includes(before)){
      this.cut('voice');this.cut('fuse');
    }
    if(kind==='blue' && !['dual','purple','fusion'].includes(before))sound('blue',.54,1050,0,-.13);
    if(kind==='dual'){
      if(before==='none'||before==='idle')sound('blue',.48,1050,0,-.13);
      sound('red',.51,1050,before==='blue'?0:.08,.13);
    }
    if((kind==='fusion'||kind==='purple')&&before!=='fusion'&&before!=='purple'){
      this.cut('voice');this.cut('fuse');this.fuse();
    }
    if(kind==='shot'){
      const speaking=Array.from(this.playing).some(item=>item.name==='voice');
      sound('cast',speaking?.54:.93,1100,0,pan*.52);
    }
  }
  async loadClip(file){
    if(!this.unlock())throw Error('Audio is unavailable in this browser.');
    if(file.size>64*1024*1024)throw Error('Select a file under 64 MB.');
    const buffer=await this.ctx.decodeAudioData(await file.arrayBuffer());
    if(buffer.duration<.15)throw Error('Select a longer clip.');
    if(buffer.duration>60)throw Error('Trim the source file to one minute or less.');
    this.custom={buffer,start:0,duration:Math.min(2.4,buffer.duration),name:file.name};
  }
}
