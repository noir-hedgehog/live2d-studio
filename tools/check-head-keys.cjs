#!/usr/bin/env node
// Check the posed head mesh at the same eye-corner UVs used to register the art.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..'),scope={window:{}};
for(const file of ['spine.js','model/character.js','face/head-keys.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),scope);
}
const {PortraitSpine:rig,PortraitHeadKeys:keys,CHARACTER_MODEL:model}=scope.window;
const parts=new Map(model.parts.map(p=>[p.id,p]));
for(const [id,sources] of Object.entries(keys.sources)) {
  const part=parts.get(id);
  for(const side of ['left','right','up','down']) {
    const png=fs.readFileSync(path.join(root,sources[side]));
    assert.equal(png.readUInt32BE(16),part.width);
    assert.equal(png.readUInt32BE(20),part.height);
  }
}
function point(pose,id,x,y) {
  const p=parts.get(id),sx=p.width/p.cols,sy=p.height/p.rows;
  const u=(x-p.x)/sx,v=(y-p.y)/sy;
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  // Same diagonal and barycentric interpolation as the textured triangles.
  const triangle=a>b?[[0,0,1-a],[1,0,a-b],[1,1,b]]:[[0,0,1-b],[1,1,a],[0,1,b-a]];
  const result=[0,0];
  for(const [column,row,weight] of triangle) {
    const px=p.x+(i+column)*sx,py=p.y+(j+row)*sy,q=[px,py];
    rig.apply(p,px,py,pose,q,0);
    result[0]+=q[0]*weight;result[1]+=q[1]*weight;
  }
  return result;
}
function eyes(pose) {
  const at=(x,y)=>point(pose,'head',x,y)[0];
  return [at(406,184)-at(350,180),at(498,177)-at(443,184)];
}
function neck(pose) {
  return point(pose,'choker',421,304)[1]-point(pose,'head',425,285)[1];
}
const jawInk=[[348,207],[349,225],[358,242],[369,253],[383,263],[397,272],[411,279],
  [425,285],[438,279],[452,271],[466,262],[478,250],[489,234],[496,214]];
function outline(pose,sign) {
  const at=(x,y)=>point(pose,'head',x,y);
  const left=at(274,208)[0],right=at(559,202)[0],nose=at(421,213)[0];
  const jaw=jawInk.map(([x,y])=>at(x,y));
  // A second point pulled out of the side of the jaw forms an inward
  // corner before or after the real tip. Check the painted contour itself.
  for(let i=1;i<jaw.length-1;i++) {
    const [a,b,c]=jaw.slice(i-1,i+2);
    const ab=[b[0]-a[0],b[1]-a[1]],bc=[c[0]-b[0],c[1]-b[1]];
    const turn=Math.atan2(ab[0]*bc[1]-ab[1]*bc[0],ab[0]*bc[0]+ab[1]*bc[1]);
    assert.ok(turn<12*Math.PI/180,'The jaw silhouette has a second sharp inward corner');
  }
  const span=right-left,back=sign>0?nose-left:right-nose;
  assert.ok(span>=285*.94&&span<285*1.09,'The turned cranium lost its width');
  const bounds=sign<0?[.55,.65]:[.64,.74];
  assert.ok(back/span>bounds[0]&&back/span<bounds[1],'Nose-to-occiput width departed from the small-angle painting');
  return Math.round(span);
}
const rest=rig.prepare(), restEyes=eyes(rest), restNeck=neck(rest);
const report={},spans={};
for(const sign of [-1,1]) {
  let last=restEyes;
  for(let frame=1;frame<=60;frame++) {
    const t=frame/60;
    const pose=rig.prepare({headYaw:sign*.94*t,waistYaw:sign*.85*t});
    const widths=eyes(pose);
    assert.ok(widths.every((w,i)=>Math.abs(w-last[i])<2.2),'Eye corner jumped in yaw');
    last=widths;
  }
  const [left,right]=last,ratio=Math.min(left,right)/Math.max(left,right);
  assert.ok(sign*(left-right)>0,'Near and far eyes did not swap');
  // In the seven-panel small-angle reference the left view preserves most
  // of the outer eye while the right one foreshortens it more visibly.
  const bounds=sign<0?[.84,.97]:[.60,.75];
  assert.ok(ratio>=bounds[0]&&ratio<=bounds[1],'Eye width disagrees with the signed turn study');
  const side=sign<0?'left':'right';
  report[side]=Number(ratio.toFixed(3));
  spans[side]=outline(rig.prepare({headYaw:sign*.94,waistYaw:sign*.85}),sign);
}
const up=neck(rig.prepare({headPitch:-.86,waistPitch:-.55}));
const down=neck(rig.prepare({headPitch:.86,waistPitch:.64}));
assert.ok(up>restNeck+3 && down<restNeck-3,'Pitch lost its signed cervical extension');
const extent=p=>Math.hypot(...point(p,'head',420,1).map((coord,i)=>coord-point(p,'head',425,285)[i]));
const upExtent=extent(rig.prepare({headPitch:-.86,waistPitch:-.55}))/extent(rest);
assert.ok(upExtent>.90 && upExtent<1,'The reclining skull lost its sagittal thickness');
const whorlInset=p=>point(p,'head',425,19)[1]-point(p,'head',425,2)[1];
const whorl=[-1,0,1].map(v=>whorlInset(rig.prepare({headPitch:v})));
assert.ok(whorl[0]<whorl[1]-1 && whorl[2]>whorl[1]+4,
  'The inked hair part must travel across the crown as the head pitches');
for(const sign of [-1,1]) {
  const pose=rig.prepare({chestYaw:sign});
  assert.equal(pose.angles.chestJoint,10*sign);
  assert.equal(pose.angles.faceYaw,10*sign);
  assert.equal(pose.angles.waistYaw,0);
  assert.ok(sign*(point(pose,'bodice',417,399)[0]-417)>6,'Independent chest yaw did not turn the sternum');
  assert.deepEqual(pose.far.sole,rest.far.sole);
  assert.deepEqual(pose.near.sole,rest.near.sole);
  const sideTurn=rig.prepare({headYaw:sign}),near=sign>0?'bobFar':'bobNear',x=sign>0?310:548;
  const lock=point(sideTurn,near,x,199),under=point(sideTurn,'head',x,199);
  assert.ok(-sign*(lock[0]-under[0])>5,'The near front lock never reveals the temple underneath');
  for(const y of [-1,0,1])for(const p of [-1,0,1]) {
    const head=rig.prepare({headYaw:y,headPitch:p,headRoll:sign,waistYaw:y,waistPitch:p,chestYaw:y});
    assert.ok(Math.abs(head.angles.faceYaw)<=22);
    assert.ok(head.angles.facePitch>=-13&&head.angles.facePitch<=14);
    const widths=eyes(head);assert.ok(widths.every(w=>w>26&&w<75),'Compound pose tore an eye contour');
  }
}
console.log('Head keys passed.', JSON.stringify({farToNear:report,skullWidth:spans,
  whorlInset:whorl.map(x=>+x.toFixed(1)),neckPixels:[up,restNeck,down].map(x=>+x.toFixed(1))}));
