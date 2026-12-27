import {clamp,between,mix} from './gesture.mjs';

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
function ring(ctx,x,y,r,strength,t){
  if(strength<=0||r<=0)return;
  ctx.save();ctx.globalAlpha*=strength;
  const o=new Path2D();
  o.arc(x,y,r,0,TAU);
  stroke(ctx,o,'#b553ff38',10);stroke(ctx,o,'#dc6cff7a',4);stroke(ctx,o,'#ffddff',1.4);
  ctx.globalCompositeOperation='lighter';
  for(let j=0;j<96;j++){
    const a=j*2.4+t*.6,rho=r*(.987+.026*rand(j+9));
    const xx=x+Math.cos(a)*rho, yy=y+Math.sin(a)*rho;
    glow(ctx,xx,yy,2+6*rand(3*j),'#e075ff',.7+.25*Math.sin(j*8+t*8));
  }
  ctx.restore();
}
function lightning(ctx,x,y,r,t,k,detail){
  const count=detail?10:4;
  const phase=Math.floor(t*11);
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  for(let j=0;j<count;j++){
    const a=j*TAU/count+.55*Math.sin(t*1.4+j*5)+.15*rand(j+phase);
    const dx=Math.cos(a),dy=Math.sin(a);
    const bolt=new Path2D();
    const length=r*(.84+rand(51+j)*2.45);
    bolt.moveTo(x+dx*r*.75,y+dy*r*.75);
    for(let i=1;i<=17;i++){
      const q=i/17;
      const u=length*q+r*.75;
      const v=r*(.26*Math.sin(q*6+j+t*4)+.24*(rand(i+j*62+phase*12)-.5));
      bolt.lineTo(x+dx*u+dy*v,y+dy*u-dx*v);
      if(i===8&&detail){
        bolt.lineTo(x+dx*u+dy*(v+.15*r),y+dy*u-dx*(v+.15*r));
        bolt.lineTo(x+dx*(u+r*.5)+dy*(v+.47*r),y+dy*(u+r*.5)-dx*(v+.47*r));
        bolt.moveTo(x+dx*u+dy*v,y+dy*u-dx*v);
      }
    }
    stroke(ctx,bolt,colors[k][1]+'3f',r*.1);
    stroke(ctx,bolt,colors[k][0]+'88',r*.046);
    stroke(ctx,bolt,colors[k][2]+'ce',Math.max(.65,r*.017));
  }
  ctx.restore();
}
function plasma(ctx,p,r,kind,t,big=false,soft=false){
  let {x,y}=p;
  const [bright,dark,light]=colors[kind];
  r*=1+Math.sin(t*5)*.026;
  ctx.save();
  glow(ctx,x,y,r*3.85,dark,.64);
  glow(ctx,x,y,r*2.22,bright,.92);
  if(big){
    glow(ctx,x,y,r*6.5,'#b645ff',.23);
    lightning(ctx,x,y,r,t,kind,!soft);
  }
  const body=ctx.createRadialGradient(x,y,0,x,y,r*1.15);
  body.addColorStop(0,'white');body.addColorStop(.17,light);
  body.addColorStop(.39,bright);body.addColorStop(.66,dark+'dd');
  body.addColorStop(.82,bright+'f2');body.addColorStop(.86,light);
  body.addColorStop(1,bright+'00');
  disc(ctx,x,y,1.15*r,body);
  ctx.globalCompositeOperation='lighter';
  for(let j=0;j<(big?8:4);j++){
    const arc=new Path2D(),spin=t*(1.3+j*.21)*(j%2?1:-1)+j*4;
    for(let i=0;i<=44;i++){
      const a=i*TAU/44+spin;
      const mag=r*((j<3?.95:.6)+.07*Math.sin(5*a+spin)+.042*Math.cos(9*a+spin)+ (j>=3?.22*Math.sin(3*a+t+j):0));
      const xx=x+mag*Math.cos(a),yy=y+mag*Math.sin(a);
      if(!i)arc.moveTo(xx,yy);else arc.lineTo(xx,yy);
    }
    stroke(ctx,arc,light+(j<3?'9b':'60'),Math.max(.7,r*.026));
  }
  glow(ctx,x,y,r*.68,light,.86);
  disc(ctx,x,y,r*.205,'#ffffff');
  ctx.translate(x,y);ctx.rotate(-.2+.1*Math.sin(t));
  ctx.scale(1,.065);glow(ctx,0,0,r*(big?3.6:2.3),bright,.87);
  ctx.restore();
  ctx.save();
  for(let j=0;j<(big?44:14);j++){
    const a=j*2.4+t*(.35+rand(j)),k=fract(t*.53+rand(j+32));
    const d=r*(.82+k*(big?3.1:1.3));
    const px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;
    glow(ctx,px,py,r*(.05+.12*rand(j+60)),bright,1-k);
    disc(ctx,px,py,Math.max(.5,r*.033*(1-k)),light);
  }
  ctx.restore();
}
function beams(ctx,p,r,t){
  ctx.save();ctx.translate(p.x,p.y);ctx.globalCompositeOperation='lighter';
  for(let i=0;i<10;i++){
    ctx.save();ctx.rotate(i*TAU/10+.23*Math.sin(i*3)+t*.38);
    ctx.scale(1,.034+.08*rand(i+4));
    glow(ctx,r*1.8,0,r*(3+3*rand(i+25)),'#cb62ff',.12+.06*Math.sin(i+t*3));
    ctx.restore();
  }
  ctx.restore();
}
export class Effects{
  constructor(){this.trails={}}
  clear(){this.trails={}}
  draw(ctx,state,now,settings){
    const {kind,scale,center,age=0,opacity=1}=state;
    if(!scale||kind==='idle'||kind==='reset'||!settings.strength){this.clear();return}
    const t=now/1000;
    ctx.save();
    const {width:w,height:h}=ctx.canvas;
    const sm=Math.min(w,h);
    const radius=clamp(scale*.203,sm*.032,sm*.07)*settings.size;
    ctx.globalAlpha=opacity*Math.pow(settings.strength,.75);
    const gentle=settings.gentle;
    const draw=(p,r,color,large=false)=>{
      const tail=this.trails[color]??=[];
      tail.push({...p,t:now});
      while(tail.length && now-tail[0].t>158)tail.shift();
      for(let i=0;i<tail.length-1;i++){
        const pt=tail[i],k=1-(now-pt.t)/160;
        glow(ctx,pt.x,pt.y,r*(1.8*k+.3),colors[color][0],k*.3);
      }
      plasma(ctx,p,r,color,t,large,gentle);
    };
    if(kind==='dual'||kind==='blue'||kind==='red'){
      if(kind!=='red')draw(state.a,radius,'blue');
      if(kind!=='blue')draw(state.b,radius,'red');
    }else if(kind==='fusion'){
      const k=clamp(age/1180);
      const radiusOrbit=scale*(.21+.29*Math.sin(k*Math.PI))*(1-ease(clamp((k-.72)/.28)));
      const a=state.dir+TAU*(k*1.05+k*k*1.4);
      const point=(angle,from)=>between(from,{x:center.x+Math.cos(angle)*radiusOrbit,y:center.y+Math.sin(angle)*radiusOrbit},ease(clamp(k*6)));
      const r=radius*(.94-.32*k);
      draw(point(a,state.a),r,'blue');
      draw(point(a+Math.PI,state.b),r,'red');
      if(k>.64)glow(ctx,center.x,center.y,radius*3,'#bb54ff',ease((k-.64)/.36));
    }else if(kind==='purple'){
      const k=clamp(age/450);
      const r=radius*(.7+.75*ease(k));
      ctx.save();
      ctx.fillStyle=gentle?'#9d40ff10':'#9d40ff27';ctx.fillRect(0,0,w,h);
      if(!gentle)beams(ctx,center,r,t);
      ctx.restore();
      for(const s of [0,470,940]){
        const q=(age-s)/850;
        if(q>0 && q<1)ring(ctx,center.x,center.y,r*(1.23+q*7),Math.pow(1-q,.86)*(gentle?.42:1),t);
      }
      draw(center,r,'purple',true);
    }else if(kind==='shot'){
      const k=clamp(age/690);
      const fly=q=>({x:center.x+q*h*state.dx,y:center.y-(q*.65+q*q*.55)*h});
      const p=fly(k);
      for(let i=12;i>0;i--){
        const q=fly(Math.max(0,k-i*.014));
        glow(ctx,q.x,q.y,radius*(2-.1*i),'#c050ff',.54-i*.041);
      }
      if(!gentle)beams(ctx,p,radius,t);
      ring(ctx,center.x,center.y,radius*(1+9*k),.75*(1-k),t);
      draw(p,radius*1.45*(1-k*.76),'purple',true);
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
  const back=ctx.createLinearGradient(0,0,0,h);
  back.addColorStop(0,'#090811');back.addColorStop(.71,'#221444');back.addColorStop(1,'#0b0713');
  ctx.fillStyle=back;ctx.fillRect(0,0,w,h);
  for(let i=0;i<125;i++){
    const px=rand(i+2)*w,py=h*fract(rand(i*17)-now/39000);
    glow(ctx,px,py,u*(.35+rand(17+i)),i%5?'#b99cff':'#ffc3e7',.36+.28*Math.sin(now/760+i*25));
  }
  // Out-of-focus skyline and a glowing pool of light behind the wrist.
  for(let i=0;i<38;i++){
    const px=i*w/37,py=h*(.69+.16*rand(i+51));
    ctx.fillStyle=i%2?'#100d20':'#0f0b1e';ctx.fillRect(px,py,w*.032,h);
    for(let j=0;j<4;j++)glow(ctx,px+w*.014,py+(j+.44)*u*4,u*1.6,j%3?'#ad96ff':'#ff83bf',rand(i*12+j)*.45);
  }
  glow(ctx,w*.5,y+u*40,u*54,'#9a55ff',.18);
  ctx.save();ctx.translate(x,y);ctx.scale(u,u);
  ctx.fillStyle='#100e20';ctx.strokeStyle='#aa89e2';ctx.lineWidth=.95;
  const sleeve=new Path2D('M32 94 Q49 96 68 92 L80 161 L22 161Z');ctx.fill(sleeve);ctx.stroke(sleeve);
  ctx.restore();
  const {a,b}=hand(ctx,x,y,u,spread,lift,'#c6baff');
  a.y-=12*u;b.y-=12*u;
  const center=between(a,b,.5);center.y-=3*u;
  const state={kind:'blue',a,b,scale:u*37,center,dir:Math.PI,opacity:1};
  if(t>=2200)state.kind='dual';
  if(t>=4650){state.kind='fusion';state.age=t-4650}
  if(t>=5830){state.kind='purple';state.age=t-5830}
  if(t>=7190){state.kind='shot';state.age=t-7190;state.dx=-.18}
  if(t>=7890)state.kind='reset';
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
