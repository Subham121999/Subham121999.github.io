// On slower detectors the hand can move between two measured skeletons.
// Follow the small high-contrast patch at each active tip between updates.
// This never decides which fingers are up or creates a second light.
export function shiftPatch(ref,frame,x,y,guessX=0,guessY=0,range=9){
  const {w,h,pixels:a}=ref,b=frame.pixels;
  x=Math.round(x);y=Math.round(y);
  if(w!==frame.w||h!==frame.h||x<5||x>=w-5||y<5||y>=h-5)return null;
  let min=255,max=0;
  for(let j=-5;j<=5;j+=2)for(let i=-5;i<=5;i+=2){
    const value=a[(y+j)*w+x+i];
    min=Math.min(min,value);max=Math.max(max,value);
  }
  if(max-min<24)return null;
  const gx=Math.round(guessX),gy=Math.round(guessY);
  let best=Infinity,bx=0,by=0;
  const check=(dx,dy)=>{
    if(x+dx<5||x+dx>=w-5||y+dy<5||y+dy>=h-5)return;
    const dist=(dx-gx)**2+(dy-gy)**2;
    let score=dist*1.1;
    const offset=dy*w+dx;
    for(let j=-5;j<=5;j+=2){
      const row=(y+j)*w+x;
      for(let i=-5;i<=5;i+=2)score+=Math.abs(a[row+i]-b[row+i+offset]);
      if(score>best)return;
    }
    if(score<best){best=score;bx=dx;by=dy}
  };
  check(gx,gy);
  if(best>72){
    for(let dy=gy-range;dy<=gy+range;dy+=2)
      for(let dx=gx-range;dx<=gx+range;dx+=2)check(dx,dy);
    const cx=bx,cy=by;
    for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++)check(x,y);
  }
  return best<36*Math.min(35,(max-min)*.34)?{x:bx,y:by}:null;
}

export class TipMotion{
  constructor(){
    this.surface=document.createElement('canvas');
    this.ctx=this.surface.getContext('2d',{alpha:false,willReadFrequently:true});
    this.clear();
  }
  clear(){this.latest=null;this.tracks=null;this.time=-1;this.pool=[];this.pending=null}
  sample(video,crop,width,height,serial=video.currentTime){
    if(this.latest&&serial===this.time)return this.latest;
    this.time=serial;
    const factor=224/Math.max(width,height);
    const w=Math.round(width*factor),h=Math.round(height*factor);
    if(this.surface.width!==w||this.surface.height!==h){
      this.surface.width=w;this.surface.height=h;
    }
    this.ctx.drawImage(video,...crop,0,0,w,h);
    // Never overwrite a patch referenced by an in-flight landmark result.
    let slot=this.pool.find(item=>item!==this.tracks?.ref&&item!==this.pending&&item!==this.latest);
    if(!slot){slot={};this.pool.push(slot)}
    if(slot.w!==w||slot.h!==h)Object.assign(slot,{w,h,pixels:new Uint8Array(w*h)});
    slot.serial=serial;
    const raw=this.ctx.getImageData(0,0,w,h).data,pixels=slot.pixels;
    for(let i=0,k=0;i<pixels.length;i++,k+=4)pixels[i]=(raw[k]+raw[k+1]*2+raw[k+2])>>2;
    this.latest=slot;
    return this.latest;
  }
  anchor(ref,points,mirror,pose,stamp){
    if(!ref||!points||!pose||pose.gesture==='idle'){this.tracks=null;return}
    const point=(i)=>({
      x:(points[i].x*.87+points[i-1].x*.13)*ref.w,
      y:(points[i].y*.87+points[i-1].y*.13)*ref.h,dx:0,dy:0
    });
    this.tracks={ref,mirror,stamp,a:point(8),b:point(12)};
  }
  follow(now,width,height,pose){
    const t=this.tracks;
    if(!t||!pose||now-t.stamp>380||!this.latest)return null;
    if(t.serial===this.latest.serial)return t.offsets;
    const range=t.serial===undefined?14:8;
    t.serial=this.latest.serial;t.offsets=null;
    const track=p=>{
      const d=shiftPatch(t.ref,this.latest,p.x,p.y,p.dx,p.dy,range);
      if(!d)return null;
      p.dx=d.x;p.dy=d.y;
      return {x:p.dx*width/t.ref.w*(t.mirror?-1:1),y:p.dy*height/t.ref.h};
    };
    const a=track(t.a),b=pose.gesture==='blue'?a:track(t.b);
    if(!a||!b)return null;
    const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    if(Math.hypot(a.x-b.x,a.y-b.y)>.5*pose.scale&&pose.gesture==='joined')return null;
    return t.offsets={a,b,center};
  }
}
