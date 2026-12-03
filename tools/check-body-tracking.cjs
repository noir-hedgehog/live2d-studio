// Known camera projection, two articulated arms, and independent landmark loss.
const assert=require('node:assert/strict'),path=require('node:path');
global.window={};
for(const name of ['cloth','spine','arms','posture','actions','rig','body/tracking','engine'])
  require(path.resolve(__dirname,'..',name+'.js'));
const {PortraitBodyTracking:{Tracker},PortraitEngine:Engine,PortraitRig:rig}=window;
function fixture({yaw=0,roll=0,pitch=0,left=[2,8,0],right=[3,8,0],hips=true,
    hidden=[],width=960,height=720}={}) {
  const pts=Array(33),world=Array(33),r=Math.PI/180;
  function point(i,x,y,z=0){
    const yawX=x*Math.cos(yaw*r)-z*Math.sin(yaw*r),yawZ=x*Math.sin(yaw*r)+z*Math.cos(yaw*r);
    const tiltY=y*Math.cos(pitch*r)-yawZ*Math.sin(pitch*r),tiltZ=y*Math.sin(pitch*r)+yawZ*Math.cos(pitch*r);
    const xx=yawX*Math.cos(roll*r)-tiltY*Math.sin(roll*r),yy=yawX*Math.sin(roll*r)+tiltY*Math.cos(roll*r);
    const visibility=hidden.includes(i)?0:.99;
    world[i]={x:xx,y:yy,z:tiltZ,visibility};
    pts[i]={x:.5+xx*.37,y:.53+yy*.37*width/height,z:tiltZ*.37,visibility};
  }
  for(const [s,side,values] of [[11,1,left],[12,-1,right]]){
    const [lift,bend,depth]=values;
    const u=(90-side*lift)*r,v=u-side*bend*r;
    const sx=side*.21,sy=-.36,ex=sx+.26*Math.cos(u),ey=sy+.26*Math.sin(u);
    const projection=Math.sqrt(1-depth*depth),wx=ex+.25*Math.cos(v)*projection,wy=ey+.25*Math.sin(v)*projection;
    point(s,sx,sy);point(s+2,ex,ey);point(s+4,wx,wy,-depth*.25);
    point(s+6,wx+.07*Math.cos(v),wy+.07*Math.sin(v),-depth*.25);
    point(s+8,wx+.068*Math.cos(v),wy+.068*Math.sin(v),-depth*.25);
    point(s+12,side*.14,.19);
    if(!hips){pts[s+12].visibility=.2;pts[s+12].y=1.24;}
  }
  return {points:pts,worldLandmarks:world,width,height};
}
const approx=(a,b,eps=.01)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b} (±${eps})`);
function feed(t,start,end,pose,mirror=true){
  for(let i=start;i<=end;i+=20)t.push(pose.points,{...pose,mirror},i);
  return t.sample(end);
}
{
  const t=new Tracker();assert.equal(t.calibrate(0),false);
  feed(t,0,660,fixture({hips:false,roll:15,yaw:22,left:[75,93,.44]}));
  const s=t.sample(660);
  assert.equal(t.status(660).torso,true);
  assert.equal(s.lean,null,'a cropped waist cannot drive pitch');
  assert(s.torso.roll<-.5&&s.torso.yaw<-.40,'shoulders alone supply mirror roll/yaw');
  assert(s.farUpper.lift>s.nearUpper.lift+35,'left performer arm drives screen-left in selfie mode');
  assert(t.calibrate(660));const rest=feed(t,680,1300,fixture({hips:false,roll:15,yaw:22}));
  approx(rest.torso.yaw,0);approx(rest.torso.roll,0);
}
for(const mirror of [true,false]) {
  const t=new Tracker();
  feed(t,0,500,fixture({}),mirror);
  assert(t.calibrate(500));
  const s=feed(t,520,1220,fixture({pitch:19,left:[70,85,.50],right:[6,12,0]}),mirror);
  assert(s.lean.pitch>.47);
  const a=mirror?'far':'near',b=mirror?'near':'far';
  assert(s[a+'Upper'].lift>s[b+'Upper'].lift+40);
  assert(s[a+'Lower'].bend>65 && s[a+'Lower'].depth>.3);
  const one=fixture({left:[70,85,0],hidden:[15]});one.points[15].x=1.4;
  const lost=feed(t,1240,1980,one,mirror);
  assert(lost[a+'Upper']&&!lost[a+'Lower']&&lost[b+'Lower']&&lost.torso);
  t.setGroups({arms:false},1980);
  assert.equal(t.status(1980).arms,false);assert(t.sample(2000)[a+'Upper'].weight>.8);
  const off=feed(t,2020,2400,fixture({yaw:-20}),mirror);
  assert(!off.farUpper&&!off.nearUpper&&off.torso);
  t.setGroups({torso:false,arms:true},2400);
  feed(t,2420,3040,fixture({}),mirror);
  assert(t.calibrate(3040));assert(!t.sample(3040).torso);
  t.stop(3040);
  assert.equal(t.sample(3450),null);assert.equal(t.active,false);
}
// Actual solver: identity/hand materials remain attached at the wrist,
// skeleton lengths are fixed in 3D, and release never alters the base take.
const e=Object.assign(Object.create(Engine.prototype),{rig,motion:new rig.Motion(84),schedule(){}});
e.motion.trigger('hello');for(let i=0;i<146;i++)e.pose=e.motion.step(1/120);
const original=e.pose,initial=JSON.stringify(original.joints);
let clock=500;
Object.defineProperty(global,'performance',{value:{now:()=>clock},configurable:true});
e.setBodyTrackingGroups({torso:false,arms:true});
function move(pose){
  for(let i=0;i<36;i++){
    clock+=20;e.setBodyLandmarks(pose.points,pose);e.applyFaceTracking();
  }return e.pose;
}
const hanging=move(fixture({})),spread=move(fixture({left:[90,4,0],right:[90,4,0]}));
assert(spread.bones.arms.far.wristX<hanging.bones.arms.far.wristX-250);
assert(spread.bones.arms.near.wristX>hanging.bones.arms.near.wristX+290);
assert(Math.abs(spread.bones.arms.far.wristY-spread.bones.arms.far.sy)<45);
// The upper-body window needs room for both palms even when only one
// dimension of the artist's camera rectangle fits its portrait canvas.
Object.assign(e,{viewName:'upper',cameraViews:rig.views,canvas:{width:600,height:657},
  zoom:1,displayZoom:1,focusPoint:[0,0]});
e.camera=e.cameraGoal();
e.layout();
for(const hand of ['hands','grip']){
  const palm=[0,0];rig.landmark(hand,spread,palm);
  const x=e.view.x+palm[0]*e.view.scale,y=e.view.y+palm[1]*e.view.scale;
  const pad=80*e.view.scale+10; // fingertips + breathing room in screen pixels
  assert(x>pad&&x<e.canvas.width-pad&&y>pad&&y<e.canvas.height-pad,hand+' clipped in portrait');
}
// An overhead Y differs from a T even with both elbows almost straight.
// Check the actual lifted wrists, not just the normalized tracking channel.
for(const lift of [110,130,145]){
  const yPose=move(fixture({left:[lift,1,0],right:[lift,1,0]}));
  for(const arm of [yPose.bones.arms.far,yPose.bones.arms.near]){
    const solved=Math.atan2(Math.abs(arm.wristX-arm.sx),arm.wristY-arm.sy)*180/Math.PI;
    approx(solved,lift,3);
    if(lift===145)assert(arm.wristY<arm.sy-335);
  }
}
const bent=move(fixture({left:[58,117,.42],right:[55,120,.51]}));
for(const a of [bent.bones.arms.far,bent.bones.arms.near]){
  const len=Math.hypot(a.wristX-a.elbowX,a.wristY-a.elbowY,a.wristDepth);
  approx(len,a.l2);
  approx(Math.hypot(a.elbowX-a.sx,a.elbowY-a.sy),a.l1*a.upperProjection);
  assert(a.wristY<a.elbowY-80);
  const at=[a.wx,a.wy];
  window.PortraitArms.apply(a.material,...at,bent.bones.arms,at,0);
  assert(Math.hypot(at[0]-a.wristX,at[1]-a.wristY)<3);
}
assert.equal(bent.release,1);assert.equal(bent.phase,original.phase);assert.equal(bent.face,original.face);
e.setBodyTrackingGroups({torso:true,arms:false});
const body=move(fixture({yaw:20,pitch:14,roll:-15}));
assert(body.spine.angles.waistPitch>3&&body.spine.angles.waistYaw<-2);
assert.equal(body.release,original.release);assert.equal(body.bones.arms.raise,original.bones.arms.raise);
assert.deepEqual(e.getBodyTrackingStatus(),{torso:true,arms:false,far:false,near:false});
assert.equal(JSON.stringify(original.joints),initial);
e.stopBodyTracking();clock+=350;e.applyFaceTracking();assert.equal(e.pose,original);
console.log('Body capture verified cropped shoulders, 3 torso axes, both mirrored 2-link arms, wrist occlusion, world depth, fixed bone lengths, cloth release and independent fades.');
