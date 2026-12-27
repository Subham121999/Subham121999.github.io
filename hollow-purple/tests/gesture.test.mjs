import test from 'node:test';
import assert from 'node:assert/strict';
import {shiftPatch} from '../motion.mjs';
import {Soundboard} from '../sound.js';
import {Casting,readPose,flightPosition,flightTime} from '../gesture.mjs';

function landmarks(pose,w=720,h=1280){
  const pts=Array.from({length:21},()=>({x:350/w,y:960/h}));
  for(let finger=0;finger<4;finger++){
    const fingerUp=finger===0 || (finger===1 && pose!=='blue');
    const x=290+40*finger;
    for(let j=0;j<4;j++){
      const dx=pose==='dual'?(finger===0?-15:17):0;
      pts[5+finger*4+j]={x:(x+dx*j)/w,y:(fingerUp?800-56*j:[800,740,800,820][j])/h};
    }
  }
  return pts;
}
test('hand-relative distances in portrait and landscape, with mirroring',()=>{
  for(const [w,h] of [[720,1280],[1280,960]])for(const gesture of ['blue','dual','joined']){
    const lm=landmarks(gesture,w,h);
    const normal=readPose(lm,w,h,false),flipped=readPose(lm,w,h,true);
    assert.equal(normal.gesture,gesture);
    assert.equal(flipped.gesture,gesture);
    assert.ok(Math.abs(normal.a.x+flipped.a.x-w)<.01);
  }
});
test('hold fuses once, auto-launches, and resets after opening the hand',()=>{
  const c=new Casting();
  const advance=(start,end,pose)=>{
    for(let t=start;t<=end;t+=40)c.feed(landmarks(pose),t,720,1280,false);
    return c.state(end).kind;
  };
  assert.equal(advance(0,960,'joined'),'fusion');
  assert.equal(advance(1000,1760,'joined'),'purple');
  assert.equal(advance(1800,2600,'joined'),'shot');
  assert.equal(advance(2640,4000,'joined'),'reset');
  assert.equal(advance(4040,4480,'dual'),'dual');
  assert.equal(c.state(4600).kind,'dual');
  assert.equal(c.state(4800).kind,'none');
});
test('an upward flick launches before the timer',()=>{
  const c=new Casting();
  for(let t=0;t<=1550;t+=50)c.feed(landmarks('joined'),t,720,1280,false);
  assert.equal(c.state(1550).kind,'purple');
  c.feed(landmarks('joined').map(p=>({...p,y:p.y-.1})),1600,720,1280,false);
  assert.equal(c.state(1600).kind,'shot');
});
test('the index is blue, the middle finger is red and touching starts fusion',()=>{
  const c=new Casting();
  function show(pose,t){
    const lm=landmarks(pose);
    c.feed(lm,t,720,1280,false);
    return c.state(t);
  }
  assert.equal(show('blue',0).kind,'blue');
  show('dual',40);
  const spread=show('dual',110);
  assert.equal(spread.kind,'dual');
  assert.ok(spread.a.x<spread.b.x);
  show('joined',150);
  assert.equal(show('joined',230).kind,'fusion');
  for(let t=270;t<=1520;t+=50)show('joined',t);
  assert.equal(c.state(1520).kind,'purple');
});

function rotated(degrees,forward=0){
  const radians=degrees*Math.PI/180;
  const cs=Math.cos(radians),sn=Math.sin(radians);
  return landmarks('joined',1200,1200).map(p=>{
    const x=p.x*1200-310,y=p.y*1200-780-forward;
    return {x:(600+x*cs-y*sn)/1200,y:(600+y*cs+x*sn)/1200};
  });
}
test('shots follow the fingertip axis toward each screen edge including mirrored diagonals',()=>{
  for(const a of [0,45,90,125,180,224,270,330])for(const mirror of [true,false]){
    const c=new Casting();
    for(let t=0;t<1540;t+=40)c.feed(rotated(a),t,1200,1200,mirror);
    c.feed(rotated(a,95),1560,1200,1200,mirror);
    const s=c.state(1560);assert.equal(s.kind,'shot');
    const tx=Math.sin(a*Math.PI/180)*(mirror?-1:1),ty=-Math.cos(a*Math.PI/180);
    assert.ok(Math.abs(tx-s.aim.x)<.0001 && Math.abs(ty-s.aim.y)<.0001);
    let last=-1;
    for(let age=0;age<=flightTime;age+=20){
      const p=flightPosition(s,1200,1200,age);
      const dx=p.x-s.center.x,dy=p.y-s.center.y;
      assert.ok(Math.abs(tx*dy-ty*dx)<.001);
      assert.ok(dx*tx+dy*ty>last);last=dx*tx+dy*ty;
      if(age===flightTime) assert.ok(p.x<0||p.x>1200||p.y<0||p.y>1200);
    }
  }
});
test('only one orb after contact, the first flick locks the aim and a held pose cannot fire again',()=>{
  const c=new Casting();
  for(let t=0;t<400;t+=40)c.feed(landmarks('dual'),t,720,1280,false);
  assert.equal(c.state(360).kind,'dual');
  c.feed(landmarks('joined'),400,720,1280,false);
  assert.equal(c.state(400).kind,'fusion');
  for(let t=440;t<=1700;t+=40)c.feed(landmarks('joined'),t,720,1280,false);
  c.feed(landmarks('joined').map(v=>({...v,y:v.y-.09})),1720,720,1280,false);
  const shot=c.state(1720);assert.equal(shot.kind,'shot');
  for(let t=1760;t<2300;t+=40){
    c.feed(rotated(90),t,1200,1200,false);
    assert.equal(c.state(t).kind,'shot');assert.deepEqual(c.state(t).aim,shot.aim);
  }
  for(let t=2400;t<5400;t+=40){
    c.feed(rotated(90),t,1200,1200,false);assert.equal(c.state(t).kind,'reset');
  }
});
test('a stray split frame makes no red orb and a lost hand cannot auto-cast',()=>{
  const c=new Casting();
  c.feed(landmarks('blue'),0,720,1280,false);
  c.feed(landmarks('dual'),32,720,1280,false);
  assert.equal(c.state(32).kind,'blue');
  for(let t=64;t<2400;t+=32)c.feed(landmarks('joined'),t,720,1280,false);
  assert.equal(c.state(2390).kind,'purple');
  c.feed([],2600,720,1280,false);assert.equal(c.state(2630).kind,'none');
  c.feed(landmarks('joined'),2700,720,1280,false);
  assert.equal(c.state(2700).kind,'idle');
});
test('middle finger alone, open palm, invalid data and tiny background hands are ignored',()=>{
  const middle=landmarks('blue');
  for(let i=0;i<4;i++)[middle[i+5],middle[i+9]]=[middle[i+9],middle[i+5]];
  assert.equal(readPose(middle,720,1280,false).gesture,'idle');
  const open=landmarks('dual');
  for(let i=0;i<4;i++)open[13+i].y=open[17+i].y=open[9+i].y;
  assert.equal(readPose(open,720,1280,false).gesture,'idle');
  assert.equal(readPose(open.map(p=>({x:p.x*.03,y:p.y*.03})),720,1280,false),null);
  open[8].x=NaN;assert.equal(readPose(open,720,1280,false),null);
});

test('between detections the patch follower measures real displacement and rejects blank frames',()=>{
  function sample(x,y){
    const w=118,h=194,pixels=new Uint8Array(w*h);
    for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
      if(j*j+i*i<31)pixels[(y+j)*w+x+i]=Math.round(90+40*Math.sin(i*j)+i*7+j*3);
    }
    return {w,h,pixels};
  }
  const first=sample(56,118),shifted=sample(62,113);
  assert.deepEqual(shiftPatch(first,shifted,56,118),{x:6,y:-5});
  assert.deepEqual(shiftPatch(first,first,56,118),{x:0,y:0});
  assert.equal(shiftPatch(first,shifted,10,12),null);
  assert.equal(shiftPatch(first,shifted,115,193),null);
});

test('a full take plays each cue once, including a single voice line during fusion',()=>{
  const mixer=new Soundboard(),events=[];
  mixer.ctx={};mixer.loaded=true;
  mixer.play=(name,level,delay,pan)=>{events.push({name,pan});return true};
  let t=0;
  for(const state of ['blue','dual','fusion','purple','shot','reset']){
    for(let i=0;i<35;i++){mixer.cue(state,t,-.62);t+=33}
  }
  assert.deepEqual(events.map(e=>e.name),['blue','red','voice','fuse','cast']);
  assert.ok(events.at(-1).pan<0);
  mixer.previewing=true;mixer.cue('blue',t+3000);
  mixer.previewing=false;mixer.enabled=false;mixer.cue('dual',t+5000);
  assert.equal(events.length,5);
});
