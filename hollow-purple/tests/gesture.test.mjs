import test from 'node:test';
import assert from 'node:assert/strict';
import {Casting,readPose} from '../gesture.mjs';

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
