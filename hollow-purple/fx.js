import {clamp,between,mix,flightTime,flightPosition,chargeTime} from './gesture.mjs?v=3';

const TAU=Math.PI*2;
const colors={
  blue:['#3893ff','#143aff','#9deeff'],
  red:['#ff4668','#ff0829','#ffb5b9'],
  purple:['#d156ff','#7909ff','#ffcaff']
};
const fract=x=>x-Math.floor(x);
const rand=n=>fract(Math.sin(n*53.971+7.11)*43217.9);
const ease=k=>k*k*(3-2*k);
const sprites=new Map();

// Pre-render the soft bloom once, then compose sharper animated detail on top.
function glow(ctx,x,y,r,color,alpha=1){
  if(r<=0||alpha<=0)return;
  if(!sprites.has(color)){
    const c=document.createElement('canvas');c.width=c.height=256;
    const g=c.getContext('2d'),grad=g.createRadialGradient(128,128,0,128,128,128);
    for(const [k,a] of [[0,'ff'],[.14,'e8'],[.32,'99'],[.58,'42'],[.8,'10'],[1,'00']])grad.addColorStop(k,color+a);
    g.fillStyle=grad;g.fillRect(0,0,256,256);
    sprites.set(color,c);
  }
  const a=ctx.globalAlpha;ctx.globalAlpha=a*clamp(alpha);
  ctx.drawImage(sprites.get(color),x-r,y-r,2*r,2*r);
  ctx.globalAlpha=a;
}
function disc(ctx,x,y,r,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
}
function stroke(ctx,path,color,width){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
}
// The shock wave has a static rim and spark field. Rotate one transparent
// texture per ring instead of drawing hundreds of individual glows.
let wave;
function ring(ctx,x,y,r,strength,t){
  if(strength<=.015||r<=0)return;
  if(!wave){
    wave=document.createElement('canvas');wave.width=wave.height=640;
    const c=wave.getContext('2d'),o=new Path2D();
    o.arc(320,320,300,0,TAU);
    stroke(c,o,'#b553ff38',9);stroke(c,o,'#dc6cff7a',4);stroke(c,o,'#ffddff',1.6);
    c.globalCompositeOperation='lighter';
    for(let j=0;j<96;j++){
      const a=j*2.4,rho=300*(.987+.026*rand(j+9));
      glow(c,320+Math.cos(a)*rho,320+Math.sin(a)*rho,2+6*rand(3*j),'#e075ff',.7+.25*Math.sin(j*8));
    }
  }
  ctx.save();ctx.globalAlpha*=strength;ctx.translate(x,y);
  const m=r*320/300;
  if(m<245)ctx.rotate(t*.5);
  ctx.drawImage(wave,-m,-m,2*m,2*m);ctx.restore();
}
function lightning(ctx,x,y,r,t,k,detail){
  const count=[3,6,9][detail];
  const main=new Path2D(),branches=new Path2D();
  const phase=Math.floor(t*11);
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  for(let j=0;j<count;j++){
    const a=j*TAU/count+.55*Math.sin(t*1.4+j*5)+.15*rand(j+phase);
    const dx=Math.cos(a),dy=Math.sin(a);
    const bolt=detail&&j%3===0?main:branches;
    const length=r*(1+rand(51+j)*2.8);
    bolt.moveTo(x+dx*r*.75,y+dy*r*.75);
    for(let i=1;i<=(detail===0?10:17);i++){
      const q=i/(detail===0?10:17);
      const u=length*q+r*.75;
      const v=r*(.30*Math.sin(q*6+j+t*4)+.37*(rand(i+j*62+phase*12)-.5)+q*.34*Math.sin(q*10+t*5+j));
      bolt.lineTo(x+dx*u+dy*v,y+dy*u-dx*v);
      if(i===8&&detail){
        bolt.lineTo(x+dx*u+dy*(v+.15*r),y+dy*u-dx*(v+.15*r));
        bolt.lineTo(x+dx*(u+r*.5)+dy*(v+.47*r),y+dy*(u+r*.5)-dx*(v+.47*r));
        bolt.moveTo(x+dx*u+dy*v,y+dy*u-dx*v);
      }
    }
  }
  if(detail){
    stroke(ctx,main,colors[k][1]+'31',r*.24);
    stroke(ctx,main,colors[k][0]+'54',r*.115);
    stroke(ctx,main,'#ffecffed',r*.048);
    branches.addPath(main);
  }
  if(detail===2)stroke(ctx,branches,colors[k][1]+'3f',r*.1);
  stroke(ctx,branches,colors[k][0]+'88',r*.046);
  stroke(ctx,branches,colors[k][2]+'ce',Math.max(.65,r*.017));
  ctx.restore();
}
// A lit sphere with band-limited detail. Bake the turbulent surface once per colour.
const skins=new Map(),preparing=new Map();
function skin(kind,rows=192){
  if(skins.has(kind))return skins.get(kind);
  const width=192;
  if(!preparing.has(kind)){
    const map=document.createElement('canvas');map.width=map.height=width;
    const buffer=map.getContext('2d');
    preparing.set(kind,{map,buffer,img:buffer.createImageData(width,width),row:0});
  }
  const partial=preparing.get(kind),{map,buffer,img}=partial;
  const end=Math.min(width,partial.row+rows);
  const rgb={blue:[20,74,255],red:[255,14,50],purple:[155,23,251]}[kind];
  for(let j=partial.row;j<end;j++)for(let i=0;i<width;i++){
    const x=2*i/width-1,y=2*j/width-1,d=Math.hypot(x,y);
    if(d>=1)continue;
    const z=Math.sqrt(1-d*d),a=Math.atan2(y,x)+2.6*d;
    const u=x*4+Math.sin(y*5+z*3),v=y*5+Math.cos(x*4-z*6);
    const w=Math.sin(u*2+Math.cos(v*2))+Math.cos(v*1.7+u+Math.sin(5*a)*.5)
      +.35*Math.sin(12*u-8*v+Math.sin(17*a))+.14*Math.cos(u*23+v*26);
    const vein=Math.pow(Math.max(0,1-Math.abs(w)),6)*.88;
    const rim=.9*Math.exp(-Math.pow((d-.96)*38,2))+.19*d*d;
    const core=1.95*Math.exp(-d*d*15)+.15*Math.cos(a*7+d*6)*(1-d);
    const shine=Math.max(0,vein+rim+core);
    const idx=4*(j*width+i);
    for(let k=0;k<3;k++)img.data[idx+k]=rgb[k]*(.57+.2*z+.15*w)+shine*(k===1?161:230);
    img.data[idx+3]=255*clamp((1-d)*34);
  }
  partial.row=end;
  if(end<width)return null;
  preparing.delete(kind);
  buffer.putImageData(img,0,0);skins.set(kind,map);return map;
}
export function warmEffects(){
  const pending=Object.keys(colors).filter(k=>!skins.has(k));
  const prepare=deadline=>{
    const start=performance.now();
    do{
      if(pending.length&&skin(pending[0],24))pending.shift();
    }while(pending.length&&performance.now()-start<3&&(!deadline||deadline.timeRemaining()>2));
    if(!pending.length)return;
    if(window.requestIdleCallback)requestIdleCallback(prepare,{timeout:120});
    else setTimeout(prepare,16);
  };
  prepare();
}
// Counter-rotating ribbons share the same nucleus as the plasma. Their
// tails taper in perspective as the red and blue collapse into the core.
function vortex(ctx,r,t,kind,merge,big,detail){
  ctx.save();ctx.globalCompositeOperation='lighter';
  const dual=merge<1;
  const count=(dual?[5,8,12]:[3,5,7])[detail],segments=[12,18,25][detail];
  for(let j=0;j<count;j++){
    const side=j%2;
    const tint=dual?(side?'red':'blue'):kind;
    const theta=(side*Math.PI)+(kind==='red'?-1:1)*t*2.15+.17*Math.sin(j*2.1+t);
    const span=.84+1.48*rand(5+j),height=.42+.54*rand(j+21);
    const length=(dual?1.6-.93*merge:.36)+(big?.53:.32)*rand(j+55);
    const path=new Path2D();
    for(let i=0;i<=segments;i++){
      const u=i/segments,ang=theta+span*u+.08*Math.sin(j*4+u*4+t*4);
      const radius=r*(.87+u*length+.06*Math.cos(ang*10+j+t*4));
      const x=Math.cos(ang)*radius,y=Math.sin(ang)*height*radius;
      if(!i)path.moveTo(x,y);else path.lineTo(x,y);
    }
    if(detail)stroke(ctx,path,colors[tint][1]+'42',r*(.19+rand(j)*.16));
    stroke(ctx,path,colors[tint][0]+'66',r*.06);
    stroke(ctx,path,colors[tint][2]+'9a',Math.max(.6,r*.012));
  }
  ctx.restore();
}
function plasma(ctx,p,r,kind,t,detail,big=false,soft=false,merge=1){
  const {x,y}=p;
  const [bright,dark,light]=colors[kind];
  r*=1+.026*Math.sin(t*6.2);
  ctx.save();
  if(detail===2){
    ctx.save();ctx.globalCompositeOperation='screen';
    glow(ctx,x,y,r*(big?6.2:4.3),dark,big?.53:.49);
    ctx.restore();
  }else if(detail===1)glow(ctx,x,y,r*(big?4.6:3.9),dark,.46);
  glow(ctx,x,y,r*(big?3.3:2.9),dark,.56);
  glow(ctx,x,y,r*2.2,bright,.86);
  if(big)lightning(ctx,x,y,r,t,kind,soft?0:detail);
  ctx.translate(x,y);
  vortex(ctx,r,t,kind,merge,big,detail);
  ctx.save();ctx.rotate((kind==='red'?-1:1)*t*1.37);
  ctx.drawImage(skin(kind),-r,-r,r*2,r*2);
  ctx.restore();
  if(merge<1){
    // Both colours share one centre and a single silhouette immediately upon contact.
    ctx.save();ctx.rotate(t*8);ctx.globalAlpha*=1-merge;
    const split=ctx.createLinearGradient(-r,0,r,0);
    split.addColorStop(0,'#187aff');split.addColorStop(.42,'#4834ff');
    split.addColorStop(.58,'#c22bd6');split.addColorStop(1,'#ff1643');
    disc(ctx,0,0,r,split);ctx.restore();
  }
  ctx.globalCompositeOperation='lighter';
  const arcs=(big?[2,4,6]:[1,2,3])[detail],points=[26,36,46][detail];
  for(let j=0;j<arcs;j++){
    const arc=new Path2D(),spin=t*(1.2+j*.27)*(j%2?1:-1)+j*4;
    for(let i=0;i<=points;i++){
      const a=i*TAU/points+spin;
      const rad=r*((j<3?.95:.59)+.06*Math.sin(5*a+spin)+.045*Math.cos(9*a+spin)+(j>=3?.23*Math.sin(3*a+t+j):0));
      const xx=rad*Math.cos(a),yy=rad*Math.sin(a);
      if(!i)arc.moveTo(xx,yy);else arc.lineTo(xx,yy);
    }
    stroke(ctx,arc,light+(j<3?'a5':'68'),Math.max(.75,r*.023));
  }
  glow(ctx,0,0,r*.72,light,.94);
  disc(ctx,0,0,r*.142,'#ffffff');
  ctx.save();ctx.rotate(-.19+.08*Math.sin(t));ctx.scale(1,.043);
  glow(ctx,0,0,r*(big?4.4:2.1),bright,.85);ctx.restore();
  // Foreshortened arcs wind inward around the one core. No historical orb positions.
  if(big||merge<1){
    for(let j=0;j<detail+1;j++){
      ctx.save();ctx.rotate(-.45+j*1.07+.19*Math.sin(t*1.7+j));
      const start=t*(j%2?3:-2.4)+j*2.1;
      const arc=new Path2D();
      arc.ellipse(0,0,r*(1.55+j*.28),r*(.39+j*.14),0,start,start+3.3);
      const tint=merge<.75?(j%2?'#438bff':'#ff3263'):bright;
      stroke(ctx,arc,tint+'56',r*.069);stroke(ctx,arc,light+'b0',Math.max(.8,r*.015));
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.save();ctx.lineCap='round';
  ctx.strokeStyle=light+'d8';ctx.lineWidth=Math.max(.6,r*.02);
  ctx.beginPath();
  const dust=(big?[11,21,36]:[4,7,10])[detail];
  for(let j=0;j<dust;j++){
    const k=fract(t*.49+rand(j*53)),a=j*2.4+t*(.3+rand(j));
    const d=r*(.89+(1-k)*(big?3.3:1.45)),x1=x+Math.cos(a)*d,y1=y+Math.sin(a)*d;
    const l=r*(.05+.19*rand(j+5))*Math.sin(k*Math.PI);
    ctx.moveTo(x1,y1);ctx.lineTo(x1+Math.cos(a+.84)*l,y1+Math.sin(a+.84)*l);
  }
  ctx.stroke();ctx.restore();
}
function wake(ctx,p,aim,r,len,t,detail){
  if(len<1)return;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(aim.y,aim.x));
  const span=Math.min(len,r*19),g=ctx.createLinearGradient(-span,0,0,0);
  g.addColorStop(0,'#5400ff00');g.addColorStop(.7,'#9833ff96');g.addColorStop(1,'#fff1fffa');
  ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(-span,0);
  ctx.quadraticCurveTo(-r*1.6,-r*.52,0,-r*.98);ctx.lineTo(0,r*.98);
  ctx.quadraticCurveTo(-r*1.6,r*.52,-span,0);ctx.fill();
  ctx.globalCompositeOperation='lighter';
  for(let side of [-1,1]){
    const bolt=new Path2D();
    for(let j=0;j<20;j++){
      const q=j/19,x=-span*q;
      const y=side*r*(.58+.42*Math.sin(8*q+11*t+side)+.26*rand(j+Math.floor(t*14)))*(1-.82*q);
      if(j)bolt.lineTo(x,y);else bolt.moveTo(x,y);
    }
    stroke(ctx,bolt,'#870aff60',r*.18);stroke(ctx,bolt,'#ffbbffb5',r*.044);
  }
  const path=new Path2D();
  for(let i=0;i<4+detail*5;i++){
    const s=Math.sin(i*3.7+t*8);
    path.moveTo(-span*(.55+.45*rand(i)),r*s*.18);
    path.quadraticCurveTo(-span*.28,r*s*1.25,0,r*s*.47);
  }
  stroke(ctx,path,g,Math.max(.6,r*.018));
  ctx.restore();
}
function beams(ctx,p,r,t,detail){
  if(!detail)return;
  ctx.save();ctx.translate(p.x,p.y);ctx.globalCompositeOperation='lighter';
  const rays=detail===1?5:9;
  for(let i=0;i<rays;i++){
    ctx.save();ctx.rotate(i*TAU/rays+.23*Math.sin(i*3)+t*.38);
    ctx.scale(1,.034+.08*rand(i+4));
    glow(ctx,r*1.8,0,r*(3+3*rand(i+25)),'#cb62ff',.15+.05*Math.sin(i+t*3));
    ctx.restore();
  }
  ctx.restore();
}
export class Effects{
  clear(){this.launch=null}
  draw(ctx,state,now,settings){
    const {kind,scale,center,age=0,opacity=1}=state;
    if(!scale||kind==='idle'||kind==='reset'||!settings.strength)return;
    const t=now/1000;
    ctx.save();
    const {width:w,height:h}=ctx.canvas;
    const sm=Math.min(w,h);
    const radius=clamp(scale*.185,sm*.019,sm*.064)*settings.size;
    ctx.globalAlpha=opacity*Math.pow(settings.strength,.7);
    const gentle=settings.gentle,detail=settings.detail??2;
    if(kind==='dual'||kind==='blue'){
      const r=kind==='dual'?Math.min(radius,.38*Math.hypot(state.a.x-state.b.x,state.a.y-state.b.y)):radius;
      plasma(ctx,state.a,r,'blue',t,detail);
      if(kind==='dual')plasma(ctx,state.b,r,'red',t,detail);
    }else if(kind==='fusion'){
      const k=clamp(age/chargeTime),r=radius*(.9+.72*ease(k));
      plasma(ctx,center,r,'purple',t,detail,k>.55,gentle,ease(k));
    }else if(kind==='purple'){
      const r=radius*(1.62+.57*ease(clamp(age/390)));
      ctx.save();
      ctx.fillStyle=gentle?'#7914eb0b':'#661ade1a';ctx.fillRect(0,0,w,h);
      if(!gentle)beams(ctx,center,r,t,detail);
      ctx.restore();
      for(const s of (detail?[0,560,1120]:[0,930])){
        const q=(age-s)/930;
        if(q>0 && q<1)ring(ctx,center.x,center.y,r*(1.12+q*5.6),Math.pow(1-q,.86)*(gentle?.35:.85),t);
      }
      plasma(ctx,center,r,'purple',t,detail,true,gentle);
    }else if(kind==='shot'){
      const k=clamp(age/flightTime),p=flightPosition(state,w,h,age);
      const r=radius*(2.19-1.54*k);
      const distance=Math.hypot(center.x-p.x,center.y-p.y);
      wake(ctx,p,state.aim,r,distance,t,detail);
      if(!gentle)beams(ctx,p,r,t,detail);
      ring(ctx,center.x,center.y,radius*(1.96+10*k),.68*(1-k),t);
      plasma(ctx,p,r,'purple',t,detail,true,gentle);
    }
    ctx.restore();
  }
}

// Continuous line drawing for the sidebar, demo and tutorial, using the same two fingertip positions.
export function hand(ctx,x,y,unit,spread,lift,ink='#d5c9eb',small=false){
  ctx.save();ctx.translate(x,y);ctx.scale(unit,unit);
  ctx.strokeStyle=ink;ctx.fillStyle=small?'#1a1924':'#1a182c';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=small?1.9:1.05;
  const path=(s,fill=true)=>{
    const p=new Path2D(s);
    if(fill)ctx.fill(p);ctx.stroke(p);
  };
  // Fingers share the knuckle line, but rotate independently at the base.
  const finger=(bx,by,len,angle)=>{
    ctx.save();ctx.translate(bx,by);ctx.rotate(angle);
    const top=-len;
    path('M-5 3 Q-5.9 -10 -5 '+(top+5)+' C-5 '+(top-2.2)+' 5 '+(top-2.2)+' 5 '+(top+5)+' L5 3');
    ctx.save();ctx.globalAlpha*=.53;ctx.lineWidth*=.65;
    path('M-2.3 -11 Q0 -12 2.6 -11 M-2 '+(top+13)+' Q0 '+(top+12)+' 2 '+(top+13),false);
    ctx.restore();ctx.restore();
    return {x:x+unit*(bx+len*Math.sin(angle)),y:y+unit*(by-len*Math.cos(angle))};
  };
  path('M32 96 Q32 89 27 81 Q24 76 26 66 L32 57 L62 53 L75 61 Q79 67 72 83 Q68 89 68 96');
  let a=finger(38,61,35,-.048-.285*spread);
  let b=finger(49,58,Math.max(10,36*lift),-.03+.356*spread);
  const fold=(x,y,h)=>{
    ctx.save();ctx.translate(x,y);ctx.rotate(.1);
    path('M-5 0 C-5 -7 5 -7 5 0 L5 '+h+' C5 '+(h+7)+' -5 '+(h+7)+' -5 '+h+'Z');
    ctx.restore();
  };
  if(lift<.48)fold(49,56,11);
  fold(60,58,11);fold(71,62,9);
  path('M29 84 Q22 75 25 65 L28 59 Q29 56 34 56 L48 57 C55 58 55 64 49 66 L38 68 Q48 71 47 81');
  path('M35 68 Q38 67 39 68 M33 92 Q47 95 66 91',false);
  ctx.restore();
  return {a,b};
}
export function gestureTile(canvas,index){
  const c=canvas.getContext('2d');
  c.setTransform(canvas.width/100,0,0,canvas.height/100,0,0);
  c.clearRect(0,0,100,100);
  const tint=['#89bcff','#ff98a4','#d1a8ff'][index];
  const {a,b}=hand(c,3,2,1,index===1?1:0,index===0?0:1,tint,true);
  const orb=(p,color,r=5)=>{
    const x=p.x,y=p.y-10;
    glow(c,x,y,4*r,colors[color][1],.75);
    glow(c,x,y,2*r,colors[color][0],1);
    disc(c,x,y,r*.66,'#ffffff');
    if(color==='purple'){
      stroke(c,new Path2D('M'+(x-15)+' '+(y+3)+'q-5 6 12 2t17 -9q1 -4 -8 -2'), '#e4bdff',1);
      glow(c,x+13,y-4,5,'#e3b1ff');
    }
  };
  if(index===0)orb(a,'blue');
  if(index===1){orb(a,'blue',4.2);orb(b,'red',5)}
  if(index===2)orb(between(a,b,.5),'purple',6.8);
}
export const cycle=8800;
export function demoScene(ctx,fx,ms,now,settings){
  const t=ms%cycle;
  const {width:w,height:h}=ctx.canvas;
  const u=Math.min(w/156,h/148);
  const rise=ease(clamp((t-1820)/680)),join=ease(clamp((t-3910)/820));
  const lift=rise*(1-ease(clamp((t-8100)/650)));
  const spread=rise*(1-join);
  const flick=Math.sin(clamp((t-7080)/700)*Math.PI);
  const x=w/2-u*(46-5*Math.sin(t/1450));
  const y=h*.43+u*(3*Math.sin(t/690)-9*flick);
  if(!fx.back||fx.back.width!==w||fx.back.height!==h){
    fx.back=document.createElement('canvas');fx.back.width=w;fx.back.height=h;
    const g=fx.back.getContext('2d'),back=g.createLinearGradient(0,0,0,h);
    back.addColorStop(0,'#090811');back.addColorStop(.71,'#221444');back.addColorStop(1,'#0b0713');
    g.fillStyle=back;g.fillRect(0,0,w,h);
    for(let i=0;i<38;i++){
      const px=i*w/37,py=h*(.69+.16*rand(i+51));
      g.fillStyle=i%2?'#100d20':'#0f0b1e';g.fillRect(px,py,w*.032,h);
      for(let j=0;j<4;j++)glow(g,px+w*.014,py+(j+.44)*u*4,u*1.6,j%3?'#ad96ff':'#ff83bf',rand(i*12+j)*.45);
    }
  }
  ctx.drawImage(fx.back,0,0);
  for(let i=0;i<[24,52,88][settings.detail??2];i++){
    const px=rand(i+2)*w,py=h*fract(rand(i*17)-now/39000);
    glow(ctx,px,py,u*(.35+rand(17+i)),i%5?'#b99cff':'#ffc3e7',.36+.28*Math.sin(now/760+i*25));
  }
  glow(ctx,w*.5,y+u*40,u*54,'#9a55ff',.18);
  const tilt=.5*ease(clamp((t-5330)/1400))*(1-ease(clamp((t-7900)/820)));
  const pivot={x:x+u*48,y:y+u*83};
  ctx.save();ctx.translate(pivot.x,pivot.y);ctx.rotate(tilt);ctx.translate(-pivot.x,-pivot.y);
  ctx.save();ctx.translate(x,y);ctx.scale(u,u);
  ctx.fillStyle='#100e20';ctx.strokeStyle='#aa89e2';ctx.lineWidth=.95;
  const sleeve=new Path2D('M32 94 Q49 96 68 92 L80 161 L22 161Z');ctx.fill(sleeve);ctx.stroke(sleeve);
  ctx.restore();
  const {a,b}=hand(ctx,x,y,u,spread,lift,'#c6baff');
  ctx.restore();
  const aim={x:Math.sin(tilt),y:-Math.cos(tilt)};
  const rotate=pos=>{
    const dx=pos.x-pivot.x,dy=pos.y-pivot.y-10*u;
    return {x:pivot.x+dx*Math.cos(tilt)-dy*Math.sin(tilt),y:pivot.y+dx*Math.sin(tilt)+dy*Math.cos(tilt)};
  };
  const ra=rotate(a),rb=rotate(b),center=between(ra,rb,.5);
  center.x+=aim.x*3*u;center.y+=aim.y*3*u;
  const state={kind:'blue',a:ra,b:rb,scale:u*37,center,aim,opacity:1};
  if(t>=2200)state.kind='dual';
  if(t>=4610){state.kind='fusion';state.age=t-4610}
  if(t>=4610+chargeTime){state.kind='purple';state.age=t-4610-chargeTime}
  if(t>=7190){
    if(!fx.launch)fx.launch={center,aim};
    state.kind='shot';state.age=t-7190;Object.assign(state,fx.launch);
  }else fx.launch=null;
  if(t>=7190+flightTime)state.kind='reset';
  fx.draw(ctx,state,now,settings);
  return state.kind;
}
export function embers(ctx,now,strength){
  const {width:w,height:h}=ctx.canvas;
  ctx.clearRect(0,0,w,h);
  if(strength===0)return;
  const k=Math.max(w/1.6,h),x=w/2,y=h/2-.212*k;
  ctx.save();
  ctx.globalAlpha=strength;
  const t=now/1000;
  glow(ctx,x,y,k*(.18+.033*Math.sin(t*2.7)),'#f3aeff',.13+.095*Math.sin(t*2));
  for(let j=1;j<=85;j++){
    const q=fract(.1*t+rand(j*8));
    const a=TAU*rand(j+38)+.22*t;
    const dist=k*(.17+.59*q);
    const px=x+dist*Math.cos(a),py=y+dist*.56*Math.sin(a)-q*q*k*.07;
    const alpha=Math.sin(q*Math.PI)*(.6+.4*Math.sin(j+t*3));
    glow(ctx,px,py,k*(.0015+.006*rand(j)),j%3?'#e58fff':'#ffffff',alpha);
  }
  ctx.restore();
}
