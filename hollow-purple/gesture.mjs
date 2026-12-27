// All geometry is in the same (possibly mirrored) pixel space as the recorded frame.
export const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
export const mix=(a,b,k)=>a+(b-a)*k;
export const between=(a,b,k)=>({x:mix(a.x,b.x,k),y:mix(a.y,b.y,k)});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const dot=(a,b)=>a.x*b.x+a.y*b.y;
const offset=(p,d,n)=>({x:p.x+d.x*n,y:p.y+d.y*n});
const norm=(v,fallback={x:0,y:-1})=>{
  const len=Math.hypot(v.x,v.y);
  return len>1e-4?{x:v.x/len,y:v.y/len}:fallback;
};
export const chargeTime=1020, launchTime=2500, flightTime=660;

export function readPose(landmarks,w,h,mirror,joined=false){
  if(!landmarks||landmarks.length!==21)return null;
  const p=landmarks.map(({x,y})=>({x:(mirror?1-x:x)*w,y:y*h}));
  if(p.some(a=>!Number.isFinite(a.x+a.y)))return null;
  const d=(a,b)=>dist(p[a],p[b]);
  const palm=Math.max(d(5,17),d(0,9)*.75);
  if(palm<Math.min(w,h)*.04)return null;
  const extended=i=>{
    const len=d(i-3,i-2)+d(i-2,i-1)+d(i-1,i);
    const reach=d(i,i-3);
    return reach>.4*palm && reach>len*.865 && d(i,0)>d(i-2,0)+palm*.105
      && dot(sub(p[i],p[i-2]),sub(p[i-2],p[i-3]))>0;
  };
  const index=extended(8),middle=extended(12);
  const ray=i=>norm(between(sub(p[i],p[i-2]),sub(p[i],p[i-3]),.38));
  const ia=ray(8),ib=ray(12);
  const aim=norm(between(ia,ib,.5),ia);
  const gap=d(8,12)/palm;
  const aligned=dot(ia,ib)>.78;
  const together=gap<(joined?.47:.36)&&aligned;
  let gesture='idle';
  if(index && !(extended(16)&&extended(20))){
    gesture='blue';
    if(middle && !extended(16) && dot(ia,ib)>.12)gesture=together?'joined':'dual';
  }
  const scale=clamp(palm,Math.min(w,h)*.065,Math.min(w,h)*.34);
  const a=offset(p[8],ia,scale*.265),b=offset(p[12],ib,scale*.265);
  const center=offset(between(p[8],p[12],.5),aim,scale*.325);
  return {gesture,a,b,center,scale,aim,wrist:p[0],gap};
}

// Adaptive low-pass filter. Slow drift is damped more than deliberate movement.
function follow(prev,next,dt,scale){
  const speed=dist(prev,next)*33/(scale*dt);
  const tau=6+56/(1+Math.pow(speed/.067,2));
  const k=clamp(1-Math.exp(-dt/tau),.21,.985);
  return between(prev,next,k);
}
export function flightPosition(shot,w,h,age){
  const t=clamp(age/flightTime);
  const r=shot.scale*.42;
  const {center,aim}=shot;
  const edge=(p,v,size)=>Math.abs(v)<.0001?Infinity:((v>0?size+r:-r)-p)/v;
  const distance=Math.max(0,Math.min(edge(center.x,aim.x,w),edge(center.y,aim.y,h)));
  return offset(center,aim,distance*(.48*t+.52*t*t));
}

export class Casting{
  constructor(){this.grace=190;this.reset()}
  reset(){
    this.pose=null;this.lastSeen=-Infinity;this.joinedAt=null;this.shot=null;
    this.fired=false;this.candidate=null;this.since=0;this.sampleCount=0;
    this.motion=[];this.velocity={x:0,y:0};this.lastValid=-Infinity;this.lastInput=-Infinity;
    this.confirmed='idle';this.releaseAt=null;this.delay=0;this.lastJoined=null;
  }
  feed(landmarks,t,w,h,mirror,source=t){
    if(t<this.lastInput)return;
    this.lastInput=t;
    const next=readPose(landmarks,w,h,mirror,this.joinedAt!==null);
    if(!next)return;
    const dt=clamp(t-this.lastSeen,8,350);
    const prev=t-this.lastSeen<this.grace?this.pose:null;
    const jumped=prev&&dist(prev.wrist,next.wrist)>2.35*next.scale;
    if(jumped){
      // A momentary identity swap must not erase a launched projectile.
      this.lastSeen=-Infinity;this.joinedAt=null;this.motion=[];this.releaseAt=null;return;
    }
    if(!prev){
      this.joinedAt=null;this.confirmed='idle';this.candidate=null;this.motion=[];
      this.lastJoined=null;this.velocity={x:0,y:0};
    }
    this.lastSeen=t;
    this.delay=clamp(t-source,0,70);
    if(this.candidate!==next.gesture){this.candidate=next.gesture;this.since=t;this.sampleCount=1}
    else this.sampleCount++;
    const wait={blue:24,dual:46,joined:this.confirmed==='blue'?155:70,idle:82}[next.gesture];
    const closing=this.confirmed==='dual'&&next.gesture==='joined'&&next.gap<.32;
    const ready=closing || (this.sampleCount>=2 && t-this.since>=wait) || (!prev&&next.gesture==='blue');
    // A single questionable landmark frame must never create an extra light.
    if(next.gesture==='dual'&&this.confirmed==='idle')this.confirmed='blue';
    if(ready)this.confirmed=next.gesture;
    if(prev){
      const smoothAim=clamp(1-Math.exp(-dt/37),.32,.94);
      if(next.gesture==='joined'&&prev.gesture==='joined'){
        next.aim=norm(between(prev.aim,next.aim,smoothAim),prev.aim);
      }
      next.scale=mix(prev.scale,next.scale,clamp(1-Math.exp(-dt/86),.17,.9));
      const anchor=next.gesture==='blue'?'a':'center';
      const speed=sub(next[anchor],prev[anchor]);
      const limit=.006*next.scale;
      if(next.gesture===prev.gesture && dt<135){
        const v={x:clamp(speed.x/dt,-limit,limit),y:clamp(speed.y/dt,-limit,limit)};
        this.velocity=between(this.velocity,v,.6);
      }else this.velocity={x:0,y:0};
      for(const key of ['a','b','center']){
        if(key!=='a' && next.gesture!==prev.gesture)continue;
        next[key]=follow(prev[key],next[key],dt,next.scale);
      }
    }
    this.pose=next;
    if(this.fired){
      if(next.gesture!=='joined' && ready){
        if(this.releaseAt===null)this.releaseAt=t;
        if(t-this.releaseAt>=100 && !this.shot){this.fired=false;this.joinedAt=null;this.releaseAt=null}
      }else if(next.gesture==='joined')this.releaseAt=null;
      return;
    }
    if(this.confirmed!=='joined'){
      if(ready){this.joinedAt=null;this.motion=[];this.lastJoined=null}
      return;
    }
    if(next.gesture!=='joined')return;
    this.lastValid=t;this.lastJoined=next;
    if(this.joinedAt===null){
      this.joinedAt=t;this.motion=[];
    }
    if(t-this.joinedAt<chargeTime+120)return;
    // Measure only the component along the fingers. Pivoting the hand is aiming, not firing.
    const motion=this.motion;
    while(motion.length&&t-motion[0].t>Math.min(this.grace,265))motion.shift();
    for(const item of motion){
      const delta=t-item.t;
      if(delta<22||dot(item.aim,next.aim)<.945)continue;
      const forward=dot(sub(next.center,item.center),next.aim);
      if(forward>next.scale*Math.max(.25,delta*.0031)){
        this.launch(t);break;
      }
    }
    motion.push({...next,t});
  }
  launch(t){
    if(this.fired||this.shot||this.joinedAt===null||t-this.lastValid>this.grace)return;
    const {center,aim,scale}=this.lastJoined;
    const origin=offset(center,aim,clamp(dot(this.velocity,aim)*this.delay,0,scale*.12));
    this.shot={t,center:{...origin},aim:{...aim},scale};
    this.fired=true;this.releaseAt=null;
  }
  state(t,offsets=null){
    if(this.shot){
      const age=Math.max(0,t-this.shot.t);
      if(age<flightTime)return {...this.shot,kind:'shot',age,opacity:1};
      this.shot=null;
    }
    const missing=Math.max(0,t-this.lastSeen);
    if(!this.pose||missing>this.grace)return {kind:'none'};
    if(this.fired)return {kind:'reset'};
    const stable=this.joinedAt!==null&&this.lastJoined?this.lastJoined:this.pose;
    const base={...stable,opacity:clamp((this.grace-missing)/Math.min(96,this.grace*.4))};
    const extrapolate=stable===this.pose?clamp(missing+this.delay,0,33)*clamp((this.grace-missing)/115):0;
    for(const key of ['a','b','center']){
      base[key]=offsets&&stable===this.pose?offset(base[key],offsets[key],1):offset(base[key],this.velocity,extrapolate);
    }
    if(this.joinedAt===null){
      if(this.confirmed==='dual'&&this.pose.gesture==='joined')return {...base,kind:'fusion',age:0,pending:true};
      const kind=this.confirmed==='dual' && this.pose.gesture!=='dual'?'blue':this.confirmed;
      return {...base,kind:kind==='joined'?'idle':kind};
    }
    if(this.pose.gesture!=='joined'&&t-this.lastValid>Math.min(this.grace,110))return {kind:'idle'};
    const age=Math.max(0,t-this.joinedAt);
    if(age>=launchTime&&this.pose.gesture==='joined'&&missing<Math.min(this.grace,135)){
      this.launch(t);
      if(this.shot){
        this.shot.center=base.center;
        return this.state(t);
      }
    }
    if(age<chargeTime)return {...base,kind:'fusion',age};
    return {...base,kind:'purple',age:age-chargeTime};
  }
}
