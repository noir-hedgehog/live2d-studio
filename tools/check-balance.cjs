#!/usr/bin/env node
// Uses the production projection and leg solver.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const scope={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','spine.js'),'utf8'),scope);
const spine=scope.window.PortraitSpine;
const baseline=spine.prepare(), base=baseline.balance;
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} versus ${b}`);
function point(p,id,x,y) {
  const mapped=[x,y];
  spine.apply({id},x,y,p,mapped,0);
  return mapped;
}
let tested=0,minGap=Infinity,minMargin=Infinity,maxLengthError=0,minJacobian=Infinity;
function audit(p) {
  tested++;
  const b=p.balance,[left,right]=b.supportRange;
  const margin=Math.min(b.comX-left,right-b.comX);
  minMargin=Math.min(minMargin,margin); minGap=Math.min(minGap,b.shoeGap);
  assert.ok(margin>=-.01,'CoM left its contact patch');
  near(b.far.load+b.near.load,1);
  assert.ok(b.shoeGap>=12,'Shoe envelopes overlap');
  assert.equal(b.frontLeg,b.far.soleZ>=b.near.soleZ?'legFar':'legNear');
  assert.ok(b.far.contact||b.near.contact,'Both shoes lost contact');
  for(const side of ['far','near']) {
    const leg=b[side], rest=base[side];
    for(const [a,z] of [['hip3D','knee3D'],['knee3D','ankle3D']]) {
      const factor=distance(leg[a],leg[z])/distance(rest[a],rest[z]);
      maxLengthError=Math.max(maxLengthError,Math.abs(1-factor));
      near(factor,1,.002);
    }
    assert.ok(Math.abs(leg.sole[1]-(leg.groundY-leg.toeClearance))<.015,'Toe departed its projected floor');
    if(leg.contactMode==='sole') {
      const [x,y]=side==='far'?[390,1862]:[446,1788];
      const painted=point(p,side==='far'?'legFar':'legNear',x,y);
      near(painted[0],leg.sole[0],.02);
      if(distance(leg.sole,rest.sole)<.02) {
        near(leg.soleZ,rest.soleZ,.02);
        near(leg.shoeScale,1,.001);
        near(painted[1],rest.sole[1],.02);
      } else {
        assert(leg.load<.075,'Only the unloaded shoe may settle in a new footprint');
        near(leg.clearance,0,.001);
      }
    } else if(leg.contactMode==='toe') {
      assert(leg.contact && leg.clearance<=.12 && leg.contactRange[1]-leg.contactRange[0]<24);
      assert(leg.heelAngle>.7,'Toe contact needs a raised heel');
    } else if(leg.contactMode==='heel') {
      near(leg.heel[1],leg.heelGroundY,.03);assert(leg.toeClearance>1);
      assert(leg.contactRange[0]<leg.heel[0]&&leg.contactRange[1]>leg.heel[0]);
    } else near(leg.load,0,.001);
  }
  // Hand and cloth share the full trunk projection at the held contact patch.
  if(p.release===0) near(distance(point(p,'handNear',644,823),point(p,'skirt',644,823)),0,.001);
}
audit(baseline);
assert.ok(base.far.contact&&base.near.contact);
near(distance(point(baseline,'head',422,207),[422,207]),0);
const loadedFar=spine.prepare({},{support:-1,release:1}),loadedNear=spine.prepare({},{support:1,release:1});
audit(loadedFar);audit(loadedNear);
assert.equal(loadedFar.balance.frontLeg,'legFar');
assert.equal(loadedNear.balance.frontLeg,'legNear');
assert.ok(loadedNear.balance.far.shoeScale<.95);
assert.ok(loadedNear.balance.far.sole[1]<loadedNear.balance.near.sole[1],'Rear toe should be higher in this floor projection');
for(const [p,side] of [[loadedFar,'far'],[loadedNear,'near']]) {
  const leg=p.balance[side];near(leg.sole[0],base[side].sole[0]);
  assert.ok(Math.abs(leg.knee[0]-leg.ankle[0])<3,'Bearing knee misses the ankle line');
  assert.ok(Math.abs(leg.hip[0]-leg.ankle[0])<8 && leg.kneeFlex<9,
    'Loaded hip, knee and ankle must stack without locking the knee');
  const free=side==='far'?p.balance.near:p.balance.far;
  assert.ok(free.kneeFlex>14 && free.kneeFlex<27 && free.heelAngle>9 && free.contactMode==='toe',
    'The relaxed leg touches through the forefoot with an elevated heel');
  assert(leg.load>.96 && Math.abs(p.balance.upperMassX-leg.ankle[0])<9);
  const hipCentre=(leg.hip[0]+free.hip[0])/2;
  assert((p.balance.upperMassX-hipCentre)*(side==='far'?-1:1)>43,'Mass above the pelvis must lean toward the standing leg');
  assert(Math.min(p.balance.comX-leg.range[0],leg.range[1]-p.balance.comX)>18);
  // Signed screen-space landmarks measured on the annotated reference. The
  // rib cage slopes down toward the free hip; the pelvic line slopes up.
  const shoulderFar=point(p,'armFar',322,349),shoulderNear=point(p,'armNear',523,351);
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const along=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
  const upright=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI;
  const orientation=side==='far'?1:-1;
  near(orientation*along(shoulderFar,shoulderNear),13.3,1);
  near(orientation*along(p.balance.far.hip,p.balance.near.hip),-6.8,.6);
  near(orientation*upright(free.hip,free.knee),16.5,1.6);
  near(orientation*upright(free.knee,free.ankle),6.4,1.6);
  const waist=point(p,'bodice',386,620),shoulder=mid(shoulderFar,shoulderNear),hips=mid(leg.hip,free.hip);
  assert(orientation*upright(shoulder,waist)<1 && orientation*upright(waist,hips)>3.5,
    'The abdomen must curve back from the tilted rib cage into the pelvis');
}
const axes=['headYaw','headPitch','headRoll','waistYaw','waistPitch','waistRoll'];
const probes=[['head',388,196],['head',430,214],['head',470,182],['bobFar',320,106],
  ['bobNear',532,99],['bodice',420,315],['choker',447,303],['skirt',644,823],['legFar',290,1262],
  ['sleeveFarInner',270,405],['sleeveNearInner',543,423],['armNear',543,426],['bag',334,518]];
for(let mask=0;mask<64;mask++) for(const support of [-1,0,1]) {
  const joints=Object.fromEntries(axes.map((k,i)=>[k,mask>>i&1?1:-1]));
  const p=spine.prepare(joints,{support},{lookX:.65,lookY:-.4,stepLoad:.9,knee:.74,toe:.85});
  audit(p);
  for(const [id,x,y] of probes) {
    const q=point(p,id,x,y),u=point(p,id,x+.5,y),v=point(p,id,x,y+.5);
    const area=((u[0]-q[0])*(v[1]-q[1])-(v[0]-q[0])*(u[1]-q[1]))/.25;
    minJacobian=Math.min(minJacobian,area);
    assert.ok(area>.075,'Mesh fold at '+id+' '+x+','+y+' '+area);
  }
}
for(const support of [-1,1]) for(let i=0;i<=75;i++) {
  const ratio=i/75;
  audit(spine.prepare({waistYaw:.42,waistRoll:-.52,headYaw:.62},{support:ratio*support}));
}
// In automatic stepping, transfer during anticipation without skidding or
// lifting either sole, then let just the free knee and ankle move in depth.
const preload=spine.prepare({},{support:0},{stepLoad:.94});
audit(preload);
assert.ok(preload.balance.far.contact&&preload.balance.near.contact);
assert.ok(preload.balance.comX<base.comX-8);
const swing=spine.prepare({},{support:0},{stepLoad:.94,knee:.81,toe:.87});
audit(swing);
assert.ok(swing.balance.far.contact&&!swing.balance.near.contact);
for(const sign of [-1,1]) {
  const p=spine.prepare({waistRoll:sign}),b=p.balance,side=sign>0?'near':'far';
  assert.ok(sign*b.hipX>5 && sign*(b.comX-base.comX)>10,'Pelvis should travel with the lateral incline');
  assert.ok(b[side].load>.72 && b.far.contactMode==='sole'&&b.near.contactMode==='sole','Bilateral lean must not lift either foot');
  near(distance(b.far.sole,base.far.sole),0,.01);near(distance(b.near.sole,base.near.sole),0,.01);
}
const turn=spine.prepare({headYaw:.95,waistYaw:.3},{support:-1});
assert.ok(turn.angles.headYaw>turn.angles.waistYaw && turn.angles.hipYaw<0);
for(const sign of [-1,1]) {
  const p=spine.prepare({headYaw:sign}), nose=point(p,'head',422,207),collar=point(p,'choker',422,310);
  assert.ok(sign*((nose[0]-422)-(collar[0]-422))>14,'Face should lead the collar in yaw');
  const chest=spine.prepare({waistYaw:sign});
  const width=(id,left,right,y)=>point(chest,id,right,y)[0]-point(chest,id,left,y)[0];
  const leftCap=width('armFar',298,350,355)/52,rightCap=width('armNear',481,542,355)/61;
  const leftSleeve=width('sleeveFar',222,327,477)/105,rightSleeve=width('sleeveNear',503,601,477)/98;
  const nearer=sign>0?[leftCap,leftSleeve]:[rightCap,rightSleeve];
  const farther=sign>0?[rightCap,rightSleeve]:[leftCap,leftSleeve];
  assert.ok(nearer[0]>1.10 && farther[0]<.85,'Visible shoulder width should swap in yaw');
  assert.ok(nearer[1]>1.15 && farther[1]<.75,'Near and far sleeve projections should separate');
  assert.ok(sign*(point(chest,'sleeveFar',302,405)[1]-point(chest,'sleeveNear',544,405)[1])>9);
  for(const [a,b,x,y,overlap] of [
    ['sleeveNear','sleeveNearInner',588,492,.01],['sleeveFar','sleeveFarInner',258,488,.01],
    ['bodice','neckline',415,402,.01],['bodice','bag',476,358,.01],
    ['armNear','sleeveNear',534,409,1.5],['armFar','sleeveFar',308,410,1.5],
    ['armNear','bodice',529,344,1.5],['armFar','bodice',314,344,1.5]
  ]) assert.ok(distance(point(chest,a,x,y),point(chest,b,x,y))<overlap,'Separated '+a+' / '+b);
}
// Verify the production clip reaches this solver through the normal rig entry
// point. During the authored lead-in only the projected mass should move.
for(const module of ['cloth','arms','posture','actions','rig']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',module+'.js'),'utf8'),scope);
}
const Rig=scope.window.PortraitRig;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8'),scope);
const feetCamera=pose=>scope.window.PortraitEngine.prototype.cameraGoal.call({
  viewName:'feet',cameraViews:Rig.views,pose
});
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','model','character.js'),'utf8'),scope);
const nativeParts=scope.window.CHARACTER_MODEL.parts.filter(p=>p.src.startsWith('model/hd/'));
function originalDrawing(pose) {
  for(const part of nativeParts) for(let row=0;row<=part.rows;row++) for(let col=0;col<=part.cols;col++) {
    const x=part.x+part.width*col/part.cols,y=part.y+part.height*row/part.rows,xy=[];
    Rig.deform(part,x,y,pose,xy,0);
    assert.ok(Math.hypot(xy[0]-x,xy[1]-y)<.001,'Original illustration shifted on '+part.id);
  }
}
const original=new Rig.Motion(61);
originalDrawing(original.step(0));
for(const side of [-1,1]) {
  original.setPosture('support',side,true);
  assert.equal(original.posture.release,1);
  assert.equal(original.posture.lowerFar,1);assert.equal(original.posture.lowerNear,1);
  original.setPosture('release',0,true);
  assert.equal(original.posture.lowerNear,0);
  original.setJoint('kneeFlexNear',.6,true);original.setPart('legFar',1,true);
  original.trigger('step');original.step(.10);
  original.setPosture('support',0,true);
  assert.equal(original.player.active.size,0);assert.equal(original.posture.release,0);
  originalDrawing(original.step(0));
}
for(let f=0;f<390;f++) {
  const b=original.step(1/24).spine.balance;
  near(b.support,0);near(distance(b.far.sole,[390,1862]),0,.001);near(distance(b.near.sole,[446,1788]),0,.001);
}
for(const side of ['far','near']) {
  const prefix=side==='far'?'Far':'Near',other=side==='far'?'near':'far',bearing=side==='far'?-1:1;
  const pose=(axis,v,stance)=>spine.prepare({[axis+prefix]:v},{support:stance});
  const upright=pose('kneeFlex',0,bearing),flexed=pose('kneeFlex',1,bearing),extended=pose('kneeFlex',-1,bearing);
  near(extended[side].kneeFlex,6,.15);near(flexed[side].kneeFlex-upright[side].kneeFlex,15,.2);
  near(distance(flexed[side].sole,upright[side].sole),0,.001);
  assert.ok(flexed.hipY-upright.hipY>12,'Bearing flexion should lower the pelvis over the foot');
  const loose=pose('kneeFlex',0,-bearing),lift=pose('kneeFlex',1,-bearing);
  const additionalFlex=lift[side].kneeFlex-loose[side].kneeFlex;
  assert(additionalFlex>38&&additionalFlex<45.1);
  assert(lift[side].clearance>65&&lift[other].contact);
  assert(lift[side].shin.lengthRatio>.50,'The free calf must remain readable as the knee folds forward');
  near(pose('anklePitch',1,bearing)[side].heelAngle,8,.01);
  near(pose('anklePitch',1,-bearing)[side].heelAngle,30,.01);
  for(const stance of [-1,0,1]) {
    const poses=[-1,-.55,0,.55,1].map(value=>pose('anklePitch',value,stance)[side]);
    for(let i=1;i<poses.length;i++)assert(poses[i].heelAngle>=poses[i-1].heelAngle);
    const [full,partial,rest]=poses;
    assert(full.contactMode==='heel' && full.toeClearance>=partial.toeClearance);
    near(full.heel[1],full.heelGroundY,.03);near(partial.heel[1],partial.heelGroundY,.15);
    assert(Math.hypot(rest.sole[0]-partial.sole[0],rest.sole[1]-partial.sole[1])+Math.abs(rest.heel[1]-partial.heel[1])>5,
      'Lowering to −55% must move the painted heel or rock forward off the forefoot');
  }
  assert.ok(distance(pose('hipYaw',-1,-bearing)[side].knee,pose('hipYaw',1,-bearing)[side].knee)>12);
}
// Vary both legs together, including withdrawing either foot while the
// support slider is crossing the middle. One foot must always stay planted.
let seed=624,totalJointPoses=0;
const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1;
const legAxes=['hipYawFar','kneeFlexFar','anklePitchFar','hipYawNear','kneeFlexNear','anklePitchNear'];
for(let repeat=0;repeat<1400;repeat++) {
  const joints=Object.fromEntries(legAxes.map(key=>[key,random()]));
  const s=spine.prepare(joints,{support:random()}),b=s.balance;
  assert(b.far.contact||b.near.contact);assert(b.shoeGap>4);
  assert(Math.min(b.comX-b.supportRange[0],b.supportRange[1]-b.comX)>4.8);
  for(const leg of [s.far,s.near]) {
    near(distance(leg.hip3D,leg.knee3D),leg.bind.l1,.001);
    near(distance(leg.knee3D,leg.ankle3D),leg.bind.l2,.001);
  }
  totalJointPoses++;
}
// At the limits of several simultaneous grabs, transfer at the hips after
// the lumbar spine reaches its range, keeping the planted shoe in place.
for(let sample=0;sample<180;sample++) {
  const support=[-1,0,1][sample%3];
  const handles={};
  for(const [key,width,top,bottom] of [['pelvis',90,-48,90],['chest',80,-60,60],
      ['ankleFar',120,-120,55],['ankleNear',120,-120,55]])
    handles[key]={x:width*random(),y:top+(bottom-top)*(random()+1)*.5};
  const b=spine.prepare({}, {support}, {handles}).balance;
  assert(Math.min(b.comX-b.supportRange[0],b.supportRange[1]-b.comX)>4.8);
  assert(b.far.contact||b.near.contact);assert(b.shoeGap>4);
}
// A held negative dial completes the authored tap without losing the heel
// stop or leaving a residual offset when the player returns to its stance.
for(const support of [-1,0,1])for(const side of ['far','near']) {
  const motion=new Rig.Motion(61);motion.strength=motion.channels.get('strength').position=0;
  motion.setPosture('support',support,true);
  motion.setJoint('anklePitch'+(side==='far'?'Far':'Near'),-.55,true);
  const start=motion.step(0).spine.balance[side];
  motion.trigger('step');let end;
  for(let frame=0;frame<168;frame++) {
    const b=motion.step(1/48).spine.balance;end=b[side];
    assert(b.far.contact||b.near.contact);
    assert(end.heelGroundY-end.heel[1]>-.03 && end.toeClearance>=-.001);
  }
  near(distance(end.sole,start.sole),0,.03);near(distance(end.heel,start.heel),0,.03);
  near(end.heelAngle,start.heelAngle,.03);
}
const soles={
  far:[[374,1857],[382,1860],[388,1862],[390,1862],[391,1862],[395,1861],[398,1860],[400,1860],[402,1859],[406,1857]],
  near:[[438,1784],[442,1786],[446,1788],[450,1788],[454,1788],[455,1788],[458,1787],[459,1787],[462,1785]]
};
const travels=[];
for(const support of [-1,0,1]) {
  const motion=new Rig.Motion();
  motion.strength=0;motion.channels.get('strength').position=0;
  motion.nextBlink=motion.nextGlance=Infinity;
  motion.setPosture('support',support,true);
  motion.trigger('step');
  const side=support===1?'near':'far',free=side==='near'?'far':'near';
  const swingStart=motion.step(0).spine.balance[free].sole.slice();
  const events=scope.window.PortraitActions.clips.step;
  const fps=scope.window.PortraitActions.fps || 24;
  const phases={};
  let firstTouch;
  for(let f=0;f<=Math.ceil(events.duration*fps)+2;f++) {
    let pose;
    if(f===0) pose=motion.step(0);
    else for(let n=0;n<4;n++)pose=motion.step(1/(4*fps));
    const b=pose.spine.balance,target=b[free];
    audit(pose.spine);
    const camera=feetCamera(pose);
    for(const leg of [b.far,b.near]) for(const landmark of [leg.heel,leg.sole,leg.ankle,leg.knee]) {
      assert(Math.abs(landmark[0]-camera.cx)<camera.width*.5-36,'Foot closeup cropped a shoe or knee');
      assert(Math.abs(landmark[1]-camera.cy)<camera.height*.5-22,'Foot closeup cropped its ground');
    }
    const marker=side==='near'?[446,1788]:[390,1862],sole=[];
    Rig.deform({id:side==='near'?'legNear':'legFar'},...marker,pose,sole,0);
    near(distance(sole,base[side].sole),0,.025);
    assert.equal(b[side].contactMode,'sole');
    for(const foot of ['far','near']) {
      const lowest=Math.max(...soles[foot].map(([x,y])=>{
        const pixel=[];Rig.deform({id:foot==='far'?'legFar':'legNear'},x,y,pose,pixel,0);return pixel[1];
      }));
      near(lowest,b[foot].groundY-b[foot].clearance,.6);
    }
    if(support) {
      assert.ok(b[side].kneeFlex<11 && b[side].kneeFlex>6,'Support knee stays nearly erect');
      assert.ok(b[free].kneeFlex-b[side].kneeFlex>5,'Free knee relaxes and bends in depth');
      assert(Math.abs(b.upperMassX-b[side].ankle[0])<33,'The upper body must stay over the standing shoe');
    }
    if(f===14 && support===0) assert.ok(b.comX<base.comX-8 && target.clearance===0);
    if(f===19) {near(distance(target.sole,swingStart),0,.08);assert(target.heelAngle>18);}
    if(f===25) {assert(target.clearance>36 && target.heelAngle>22);phases.swing=true;}
    if(f>=39 && f<=47) {
      assert.equal(target.contactMode,'toe');assert(target.heelGroundY-target.heel[1]>8);
      firstTouch ||= target.sole.slice();near(distance(target.sole,firstTouch),0,.015);
      assert(Math.abs(target.sole[0]-swingStart[0])>31);phases.touch=true;
      if(support&&f===39){
        const travel=target.sole[0]-swingStart[0];
        assert.ok(support*travel<0,'Free toe should point outward from the bearing foot');
        travels.push(Math.abs(travel));
      }
    }
    if(f===52) {assert(target.clearance>24);phases.recover=true;}
    if(f===68) {near(distance(target.sole,swingStart),0,.08);phases.landed=true;}
  }
  assert(phases.swing&&phases.touch&&phases.recover&&phases.landed);

}
assert.ok(travels.length===2 && travels[0]-travels[1]>28,'The two referenced gestures have distinct toe reach');
for(const initial of [-1,1]) {
  const motion=new Rig.Motion();motion.strength=0;motion.channels.get('strength').position=0;
  motion.setPosture('support',initial,true);
  let previous=motion.step(0).spine.balance,both=0;
  motion.setPosture('support',-initial);
  for(let frame=0;frame<66;frame++) {
    let pose;for(let i=0;i<5;i++)pose=motion.step(1/120);
    audit(pose.spine);
    const b=pose.spine.balance;
    if(b.far.contactMode==='sole'&&b.near.contactMode==='sole')both++;
    for(const side of ['near','far'])assert.ok(distance(previous[side].sole,b[side].sole)<50,
      'Stance change must move the free toe continuously through its step');
    assert.ok(Math.abs(b.comX-previous.comX)<16,'Transfer jumps between support intervals');
    previous=b;
  }
  assert.ok(both>8 && Math.sign(previous.support)===-initial,'Replant the old toe before unloading the other side');
}
console.log(`${tested} stance/action poses and ${totalJointPoses} bilateral joint poses passed. Minimum stance shoe gap ${minGap.toFixed(1)} px, CoM margin ${minMargin.toFixed(1)} px, lowest sampled area ratio ${minJacobian.toFixed(3)}, maximum leg-length change ${(maxLengthError*100).toFixed(3)}%.`);
