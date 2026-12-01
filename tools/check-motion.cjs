// Check preset choreography and the visible, textured triangles in the shipping rig.
// Run with NODE_PATH pointing to sharp if it is not installed in this project.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const sharp=require('sharp');
const root=path.join(__dirname,'..');
global.window={};
for(const source of ['model/character','cloth','garment','spine','arms','posture','actions','rig'])
  require(path.join(root,source+'.js'));
const rig=window.PortraitRig;
const clips=rig.clips;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function still(posture) {
  const m=new rig.Motion();
  m.strength=0;m.channels.get('strength').position=0;
  m.nextBlink=Infinity;
  for(const [k,v] of Object.entries(posture)) m.setPosture(k,v,true);
  return m;
}
async function topology(p) {
  const masks=await Promise.all([p.src,p.releaseSrc].filter(Boolean).map(src=>
    sharp(path.join(root,src)).ensureAlpha().extractChannel(3).raw().toBuffer()));
  const points=[],triangles=[];
  for(let row=0;row<=p.rows;row++) for(let col=0;col<=p.cols;col++)
    points.push(p.x+col*p.width/p.cols,p.y+row*p.height/p.rows);
  for(let j=0;j<p.rows;j++) for(let i=0;i<p.cols;i++) {
    const a=2*(j*(p.cols+1)+i),next=2*(p.cols+1);
    for(const [b,c] of [[a+2,a+next+2],[a+next+2,a+next]]) {
      const x=clamp(Math.floor((points[a]+points[b]+points[c])/3-p.x),0,p.width-1);
      const y=clamp(Math.floor((points[a+1]+points[b+1]+points[c+1])/3-p.y),0,p.height-1);
      if(masks.some(m=>m[y*p.width+x]>48))triangles.push(a,b,c);
    }
  }
  return {p,points,triangles,out:new Float64Array(points.length),unit:p.width*p.height/(p.cols*p.rows)};
}
async function main() {
  const parts=window.CHARACTER_MODEL.parts;
  // The Canvas grid has different sample locations along the folded elbow
  // and the moving cuff. Audit these actual meshes through interruptions too.
  const software=parts.filter(p=>p.greeting||p.id==='sleeveFar'||p.id==='sleeveFarInner')
    .map(p=>({...p,cols:Math.ceil(p.cols*.65),rows:Math.ceil(p.rows*.65)}));
  const meshes=await Promise.all([...parts,...software].map(topology));
  const worst=new Map();
  let count=0,frames=0,maxPin=0,minSupport=Infinity;
  function check(pose,label) {
    frames++;
    const b=pose.spine.balance;
    minSupport=Math.min(minSupport,b.comX-b.supportRange[0],b.supportRange[1]-b.comX);
    assert.ok(minSupport>=-.03,'mass outside floor support at '+label);
    if(pose.release<1e-6) {
      const hand=[],skirt=[];
      rig.deform({id:'handNear'},644,823,pose,hand,0);
      rig.deform({id:'skirt'},644,823,pose,skirt,0);
      maxPin=Math.max(maxPin,dist(hand,skirt));
      assert.ok(dist(hand,skirt)<.10,'held grip drifts at '+label);
    }
    for(const {p,points,triangles,out,unit} of meshes) {
      if(rig.opacity(p.id,pose)<.02)continue;
      for(let i=0;i<points.length;i+=2)rig.deform(p,points[i],points[i+1],pose,out,i);
      for(let i=0;i<triangles.length;i+=3) {
        const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
        const area=((out[b]-out[a])*(out[c+1]-out[a+1])-(out[c]-out[a])*(out[b+1]-out[a+1]))/unit;
        assert.ok(Number.isFinite(area),'nonfinite triangle at '+label);
        if(area<(worst.get(p.id)?.area??Infinity))worst.set(p.id,{area,label,x:points[a],y:points[a+1]});
        count++;
      }
    }
  }
  const states=[{},{lowerFar:1,lowerNear:1,support:-1},{release:1,support:1}];
  for(const name of Object.keys(clips)) for(const posture of states) {
    const m=still(posture);m.trigger(name);
    for(let frame=0;frame<=Math.ceil(60*clips[name].duration)+1;frame++) {
      const pose=m.step(1/60);
      if(frame%9===0)check(pose,name+' '+JSON.stringify(posture)+' '+frame);
    }
  }
  // Manual combinations and serial interruptions use the public Motion methods.
  for(const sign of [-1,1]) {
    const motion=still({lowerNear:1,lowerFar:1,support:sign});
    for(const axis of window.PortraitPosture.joints)motion.setJoint(axis,sign,true);
    check(motion.step(0),'manual '+sign);
    for(const name of ['hello','nearOffer','turn','bow','step']) {
      motion.trigger(name);
      for(let f=0;f<35;f++){const p=motion.step(1/60);if(f%9===0)check(p,'interrupt '+sign+name+f);}
    }
  }
  for(const support of [-1,0,1]) {
    const parked=still({support});
    for(const key of Object.keys(rig.handles)) {
      const m=parked.clone();
      const marker=pose=>{
        const b=pose.spine.balance;
        if(key==='pelvis')return b.far.hip.map((v,i)=>(v+b.near.hip[i])/2);
        if(key.startsWith('ankle'))return b[key==='ankleFar'?'far':'near'].ankle;
        const out=[];
        if(key==='chest')rig.deform({id:'bodice'},422,365,pose,out,0);
        else {
          const far=key==='wristFar',arm=pose.bones.arms[far?'far':'near'];
          rig.deform({id:far?'armFar':'armNear'},arm.wx,arm.wy,pose,out,0);
        }
        return out;
      };
      const initial=marker(m.step(0));
      m.setHandle(key,30,key==='pelvis'?18:-26);
      const pose=m.step(0);
      assert(dist(initial,marker(pose))>7,key+' did not move in stance '+support);
      check(pose,'drag '+key+' '+support);
      const copy=m.clone();
      m.setHandle(key,0,0);
      assert(dist(initial,marker(m.step(0)))<.01,'clear '+key);
      assert(dist(marker(copy.step(0)),marker(pose))<.01,'saved pose changed '+key);
    }
    for(const [name,side] of [['hello','far'],['nearOffer','near']]) {
      const m=parked.clone(),key=side==='far'?'wristFar':'wristNear';
      m.setHandle(key,-40,-70);
      m.trigger(name);
      let previous;
      for(let i=0;i<Math.ceil(120*clips[name].duration);i++){
        const p=m.step(1/120),arm=p.bones.arms[side];
        const elbow=[arm.elbowX,arm.elbowY];
        if(previous)assert(dist(previous,elbow)<18,'elbow jumped across the wrist target during '+name);
        previous=elbow;
        if(i%30===0)check(p,'edited '+name+' '+support+' '+i);
      }
    }
  }
  // Two displaced feet shift the rib cage while the right edge of the cloth
  // is still pinched. The extra tension reaches the folds behind that hand.
  const held=still({});
  for(const [key,xy] of Object.entries({pelvis:[-3,16],chest:[-27,19],wristFar:[72,-56],
    wristNear:[-60,62],ankleFar:[23,-53],ankleNear:[43,-74]}))held.setHandle(key,...xy);
  check(held.step(0),'held hem with both feet edited');
  const m=still({});m.trigger('hello');m.trigger('hello');
  for(let f=0;f<251;f++)m.step(1/60);
  assert.ok(m.step(0).performance.raise>.85,'repeat greeting did not lift palm');
  const manual=still({});
  for(const k of ['nearOffer','nearOpen','nearTurn'])manual.setPart(k,1,true);
  assert.equal(manual.step(0).release,1);
  manual.setPosture('release',0,true);
  for(const k of ['nearOffer','nearOpen','nearTurn'])assert.equal(manual.local[k],0);
  const faults=[...worst].filter(([,sample])=>sample.area<=0);
  console.log(JSON.stringify({clips:Object.keys(clips).length,frames,triangles:count,
    maxGripGapPx:+maxPin.toFixed(4),minSupportMarginPx:+minSupport.toFixed(2),inversions:faults},null,2));
  assert.equal(faults.length,0,'visible triangle inversion');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
