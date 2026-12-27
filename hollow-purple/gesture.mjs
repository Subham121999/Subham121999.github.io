// Gesture geometry uses pixels, so a phone's aspect ratio will not change the V threshold.
export const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
export const mix=(a,b,k)=>a+(b-a)*k;
export const between=(a,b,k)=>({x:mix(a.x,b.x,k),y:mix(a.y,b.y,k)});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const along=(base,tip,amount)=>{
  const length=dist(tip,base)||1;
  return {x:tip.x+(tip.x-base.x)*amount/length,y:tip.y+(tip.y-base.y)*amount/length};
};

export function readPose(landmarks,w,h,mirror,joined=false){
  if(!landmarks || landmarks.length!==21)return null;
  const p=landmarks.map(({x,y})=>({x:(mirror?1-x:x)*w,y:y*h}));
  const d=(a,b)=>dist(p[a],p[b]);
  const palm=Math.max(d(5,17),d(0,9)*.75);
  if(palm<Math.min(w,h)*.037)return null;
  const up=i=>d(i,0)>d(i-2,0)*1.085 && d(i,i-3)>.82*(d(i,i-1)+d(i-1,i-2)+d(i-2,i-3));
  const index=up(8),middle=up(12);
  const both=index && middle;
  const gap=d(8,12)/palm;
  const gesture=up(16)&&up(20)?'idle':both?(gap<(joined?.49:.38)?'joined':'dual'):index?'blue':middle?'red':'idle';
  const scale=clamp(palm,Math.min(w,h)*.085,Math.min(w,h)*.32);
  const a=along(p[6],p[8],scale*.35),b=along(p[10],p[12],scale*.35);
  const center=along(between(p[6],p[10],.5),between(p[8],p[12],.5),scale*.43);
  return {gesture,a,b,center,scale};
}

// Stabilise the pinch separately from the position. Brief landmark dropouts shouldn't reset a cast.
export class Casting {
  constructor(){this.grace=230;this.reset()}
  reset(){
    this.pose=null;this.lastSeen=-Infinity;this.lastUpdate=-Infinity;
    this.joinedAt=null;this.fired=false;this.shot=null;this.otherAt=null;
    this.candidate=null;this.since=0;this.lastCharge=null;this.lastDir=0;
  }
  feed(landmarks,t,w,h,mirror){
    const next=readPose(landmarks,w,h,mirror,this.joinedAt!==null);
    if(!next)return;
    const prev=t-this.lastSeen<this.grace && this.pose;
    if(!prev){this.joinedAt=null;this.fired=false;this.lastCharge=null}
    this.lastSeen=t;
    if(this.candidate!==next.gesture){this.candidate=next.gesture;this.since=t}
    if(prev){
      const k=clamp(1-Math.exp(-(t-this.lastUpdate)/38),.34,.92);
      for(const pt of ['a','b','center']){
        const fast=dist(prev[pt],next[pt])>.6*prev.scale;
        next[pt]=between(prev[pt],next[pt],fast?.94:k);
      }
      next.scale=mix(prev.scale,next.scale,k*.7);
      if(next.gesture!==prev.gesture && t-this.since<(next.gesture==='idle'?110:52))next.gesture=prev.gesture;
    }
    this.lastUpdate=t;this.pose=next;
    if(next.gesture==='joined'){
      this.otherAt=null;
      if(this.joinedAt===null){
        this.joinedAt=t;this.lastCharge=null;
        this.lastDir=Math.atan2(next.a.y-next.b.y,next.a.x-next.b.x);
      }
      if(t-this.joinedAt>=1330 && !this.fired){
        const prevCenter=this.lastCharge;
        const delta=prevCenter?t-prevCenter.t:0;
        if(delta>0 && delta<200 && prevCenter.y-next.center.y>next.scale*Math.max(.19,delta*.0028)){
          this.launch(t,clamp((next.center.x-prevCenter.x)/(prevCenter.y-next.center.y),-.85,.85));
        }
        if(!prevCenter||delta>=110)this.lastCharge={...next.center,t};
      }
    }else{
      if(this.otherAt===null)this.otherAt=t;
      if(t-this.otherAt>105){this.joinedAt=null;this.fired=false;this.lastCharge=null}
    }
  }
  launch(t,dx=-.22){
    const {center,scale}=this.pose;
    this.shot={t,center,scale,dx};this.fired=true;
  }
  state(t){
    if(this.shot){
      const age=t-this.shot.t;
      if(age<730)return {...this.shot,kind:'shot',age,opacity:1};
      this.shot=null;
    }
    const missing=t-this.lastSeen;
    if(!this.pose||missing>this.grace)return {kind:'none'};
    if(missing>150 && this.joinedAt!==null && !this.fired && t-this.joinedAt>1500 && this.grace<300){
      this.launch(t);return this.state(t);
    }
    const pose=this.pose;
    const base={...pose,opacity:clamp((this.grace-missing)/120)};
    if(this.joinedAt===null)return {...base,kind:pose.gesture==='joined'?'dual':pose.gesture};
    if(this.fired)return {...base,kind:'reset'};
    const age=t-this.joinedAt;
    if(age>=2420){this.launch(t);return this.state(t)}
    if(age<1180)return {...base,kind:'fusion',age,dir:this.lastDir};
    return {...base,kind:'purple',age:age-1180};
  }
}
