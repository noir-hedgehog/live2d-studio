// Exercise the public transport and actual rig, with one rigid 3D face whose
// eye apertures, jaw, camera framing and head rotations are known exactly.
const assert=require('node:assert/strict');
const path=require('node:path');
global.window={};
for(const id of ['cloth','spine','arms','posture','actions','rig','face/tracking','engine'])
  require(path.resolve(__dirname,'..',id+'.js'));
const {PortraitFaceTracking:{Tracker},PortraitRig:rig,PortraitEngine:Engine}=window;
const radians=a=>a*Math.PI/180;
function landmarks({yaw=0,pitch=0,roll=0,eyeR=1,eyeL=1,mouth=.02,
    width=960,height=540,scale=1,offsetX=.5,offsetY=.5}={}) {
  const points=Array(478);
  function point(i,x,y,z=0) {
    const a=radians(-yaw),b=radians(pitch),c=radians(roll);
    const yy=Math.cos(b)*y-Math.sin(b)*z,zz=Math.sin(b)*y+Math.cos(b)*z;
    const xx=Math.cos(a)*x+Math.sin(a)*zz;
    const depth=-Math.sin(a)*x+Math.cos(a)*zz;
    points[i]={x:offsetX+scale*(Math.cos(c)*xx-Math.sin(c)*yy),
      y:offsetY+scale*(Math.sin(c)*xx+Math.cos(c)*yy)*width/height,z:scale*depth};
  }
  point(10,0,-.13);point(152,0,.13);
  function eye(x,open,indices){
    const [outer,inner,...rest]=indices;
    point(outer,x-.026,-.036);point(inner,x+.026,-.036);
    for(let i=0;i<rest.length;i+=2){
      const at=x+(i-2)*.004,h=.0074*open;
      point(rest[i],at,-.036-h);point(rest[i+1],at,-.036+h);
    }
  }
  eye(-.055,eyeR,[33,133,159,145,158,153,160,144]);
  eye(.055,eyeL,[362,263,386,374,385,380,387,373]);
  point(61,-.046,.064);point(291,.046,.064);
  point(13,0,.064-mouth*.046);point(14,0,.064+mouth*.046);
  return points;
}
function drive(tracker,from,to,frame,opts={}) {
  for(let t=from;t<=to;t+=20)tracker.push(landmarks(frame),{width:960,height:540,...frame,...opts},t);
  return tracker.sample(to);
}
const near=(val,wanted,eps=1e-5)=>assert.ok(Math.abs(val-wanted)<eps,`${val} vs. ${wanted}`);
for(const mirror of [true,false]){
  const t=new Tracker(),options={mirror};
  assert.equal(t.calibrate(0),false);
  drive(t,0,220,{},options);
  const frontal=drive(t,240,500,{scale:.61,offsetX:.39,offsetY:.56,width:480,height:800},options);
  near(frontal.headYaw,0);near(frontal.mouthOpen,0);near(frontal.weight,1);
  const turned=drive(t,520,1400,{yaw:14,pitch:0,roll:0,eyeR:.02,mouth:.52},options);
  near(turned.headYaw,mirror?-.5:.5,.001);
  near(turned[mirror?'rightClosed':'leftClosed'],1);
  near(turned[mirror?'leftClosed':'rightClosed'],0);
  near(turned.mouthOpen,.99,.005);
  assert.equal(t.calibrate(1400),false,'closed eye/open jaw cannot silently corrupt neutral');
  const lookDown=drive(t,1420,2100,{pitch:9.5,eyeL:0},options);
  near(lookDown.headPitch,.5,.001);near(lookDown.headYaw,0,.001);
  near(lookDown[mirror?'leftClosed':'rightClosed'],1);near(lookDown[mirror?'rightClosed':'leftClosed'],0);
  const tilt=drive(t,2120,2700,{roll:-11.5},options);
  near(tilt.headRoll,mirror?.5:-.5,.001);
  assert.equal(t.calibrate(2700),true);
  const recalibrated=drive(t,2720,3300,{roll:-11.5},options);
  near(recalibrated.headRoll,0,.001);
  const invalid=landmarks();invalid[33].x=NaN;
  assert.equal(t.push(invalid,{mirror},3320),false);
  near(t.sample(3380).weight,1);
  assert.ok(t.sample(3520).weight<1);
  assert.equal(t.sample(3690),null);
  assert.equal(t.active,false);
}
const short=new Tracker();
drive(short,0,260,{});
short.push(landmarks({eyeL:.02}),{width:960,height:540},280);
const blink=short.sample(311);
assert.ok(blink.leftClosed>.8 && blink.rightClosed===0,'one 30fps unilateral blink survives filtering');
short.push(landmarks(),{width:960,height:540},313);
assert.ok(short.sample(344).leftClosed<.15,'lid reopens promptly');
const partway=short.sample(350);
short.stop(350);
near(short.sample(350).weight,partway.weight);
assert.ok(short.sample(410).weight>.4 && short.sample(410).weight<1);
assert.equal(short.sample(575),null);assert.equal(short.calibrate(575),false);
const narrow=new Tracker();
drive(narrow,0,220,{eyeR:.53,eyeL:.6,mouth:.11});
assert.equal(narrow.calibrate(220),true);
const relaxed=drive(narrow,240,800,{eyeR:.53,eyeL:.6,mouth:.11});
near(relaxed.leftClosed,0);near(relaxed.rightClosed,0);near(relaxed.mouthOpen,0);

// Advance a real paused greeting through the public engine calls. Applying
// capture twice must not accumulate or write camera data into the source take.
const engine=Object.assign(Object.create(Engine.prototype),{rig,schedule(){},motion:new rig.Motion(42)});
engine.motion.trigger('hello');engine.motion.setPart('mouthOpen',.33,true);
for(let n=0;n<150;n++)engine.pose=engine.motion.step(1/120);
const base=engine.pose,original=JSON.stringify([base.joints,base.face,base.spine.angles]);
let clock=1000;
Object.defineProperty(global,'performance',{value:{now:()=>clock},configurable:true});
assert.equal(engine.setFaceLandmarks(null),false);
assert.equal(engine.setFaceLandmarks(landmarks(),{width:960,height:540}),true);
assert.equal(engine.calibrateFace(),true);
for(let i=0;i<30;i++) {
  clock+=20;engine.setFaceLandmarks(landmarks({yaw:14,eyeR:0,mouth:.56}),{width:960,height:540});
  engine.applyFaceTracking();
}
near(engine.pose.face.rightClosed,1);near(engine.pose.face.leftClosed,0);
near(engine.pose.face.mouthOpen,1);near(engine.pose.spine.angles.headYaw,-9,.02);
assert.equal(engine.pose.bones.arms,base.bones.arms);
assert.equal(engine.pose.performance,base.performance);
assert.equal(JSON.stringify([base.joints,base.face,base.spine.angles]),original);
const angle=engine.pose.spine.angles.headYaw;
engine.applyFaceTracking();near(engine.pose.spine.angles.headYaw,angle);
engine.stopFaceTracking();
clock+=230;engine.applyFaceTracking();assert.equal(engine.pose,base);
console.log('Face tracking passed mirror/eye identity, 3 signed head axes, jaw, scale/aspect, short blinks, occlusion, calibration and return to the untouched greeting.');
