// Test the actual separated cloth and raised-arm opening in bind-image pixels.
'use strict';
const path=require('node:path');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const root=path.join(__dirname,'..');
global.window={};
for(const name of ['model/character','garment','spine','arms','posture','actions','cloth','rig'])require(path.join(root,name+'.js'));
const rig=window.PortraitRig;
const layers=rig.layers(window.CHARACTER_MODEL.parts);
const part=id=>layers.find(p=>p.id===id);
const texture=async p=>(await sharp(path.join(root,p.src)).ensureAlpha().extractChannel(3).raw().toBuffer());
const posed=(p,x,y,pose)=>{const result=[];rig.deform(p,x,y,pose,result,0);return result;};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function sleeveMesh(part,alpha,density) {
  const cols=Math.ceil(part.cols*density),rows=Math.ceil(part.rows*density);
  const points=[],triangles=[],dx=part.width/cols,dy=part.height/rows;
  for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++)points.push([x*dx,y*dy]);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++) {
    const i=y*(cols+1)+x;
    for(const tri of [[i,i+1,i+cols+2],[i,i+cols+2,i+cols+1]]) {
      const [a,b,c]=tri.map(i=>points[i]);
      const painted=[[.333,.333],[.15,.15],[.70,.15],[.15,.70]].some(([u,v])=>{
        const xx=Math.floor(a[0]+u*(b[0]-a[0])+v*(c[0]-a[0]));
        const yy=Math.floor(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
        return alpha[yy*part.width+xx]>48;
      });
      if(painted)triangles.push(tri);
    }
  }
  return {points,triangles};
}
async function trackedShoulder(){
  const arm=part('armNear'),front=part('sleeveNear'),lining=part('sleeveNearInner'),socket=part('axillaNear');
  const chest=part('bodice'),braid=part('braid'),keys=window.CHARACTER_MODEL.nearArmKeys;
  assert(layers.indexOf(socket)<layers.indexOf(chest)&&layers.indexOf(chest)<layers.indexOf(braid));
  for(const src of [chest.src,chest.bindSrc]){
    const ink=await sharp(path.join(root,src)).ensureAlpha().raw().toBuffer();
    for(let y=345;y<=408;y++){
      const mid=y<360?490+(y-345)*.37:y<380?495.55+(y-360)*.28:501.15+(y-380)*.23;
      for(const sign of [-1,1]){
        assert([2,3,4,5].some(d=>{
          const i=4*((y-chest.y)*chest.width+Math.round(mid+sign*d)-chest.x);
          return ink[i+3]>170&&ink[i]<199;
        }),'Gap in the braided-side shoulder strap at '+src+' / '+y);
      }
    }
  }
  const meshes=[];
  for(const p of [arm,front,lining,socket]){
    const mask=await texture(p);
    if(p.liftSrc){
      const raised=await texture({...p,src:p.liftSrc});
      for(let i=0;i<mask.length;i++)mask[i]=Math.max(mask[i],raised[i]);
    }
    for(const density of [1,.65])meshes.push({p,...sleeveMesh(p,mask,density)});
  }
  const base=new rig.Motion().step(0);
  let poses=0,triangles=0;
  for(const lift of [5,30,45,55,70,73,90,114,138,150])for(const bend of [-100,-84,-43,8,70,106,137])
    for(const projection of [.76,1])for(const depth of [-.67,0,.78])for(const yaw of [-.8,0,.8]){
      const capture={nearUpper:{lift,projection,weight:1},nearLower:{bend,depth,wrist:0,weight:1},
        torso:{yaw,roll:.32*yaw,weight:1}};
      const pose=rig.withBodyTracking(base,capture),a=pose.bones.arms.near;
      if(lift>=70&&Math.abs(bend)>=84){
        assert.equal(a.elbowKey,bend>0?keys.up:keys.down);
        assert(a.sleeveMix>.95&&a.elbowMix>.94,'tracked rotation must reach its raised drawing');
        if(depth<0)assert.equal(rig.opacity('forearmNearFront',pose),0,'receding forearm crossed its sleeve');
      }
      for(const mesh of meshes){
        const {p,points}=mesh;
        const output=points.map(([x,y])=>posed(p,p.x+x,p.y+y,pose));
        for(const [i,j,k] of mesh.triangles){
          const [a,b,c]=[output[i],output[j],output[k]];
          assert((b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]),
            'Folded '+p.id+' at lift '+lift+', bend '+bend+', depth '+depth+' / '+points[i]);
          triangles++;
        }
      }
      for(const [x,y] of [[505,420],[550,478],[587,532]]){
        assert(dist(posed(front,x,y,pose),posed(lining,x,y,pose))<.001,'detached sleeve lining');
      }
      poses++;
    }
  console.log('Tracked braided-side shoulder: both strap paintings, '+poses+' poses, '+triangles+' oriented triangles.');
}
async function main(){
  await trackedShoulder();
  const motion=new rig.Motion();motion.strength=0;motion.channels.get('strength').position=0;
  motion.trigger('hello');
  let peak;
  for(let frame=0;frame<69;frame++)peak=motion.step(1/60);
  const reference={...peak,bones:{...peak.bones,arms:window.PortraitArms.prepare()}};
  for(const id of ['bodice','neckline'])for(const [x,y] of [[332,425],[306,486],[475,495],[515,415]]) {
    assert.ok(dist(posed(part(id),x,y,peak),posed(part(id),x,y,reference))<.01,'An arm pulled the torso at '+id);
  }
  assert.ok(dist(posed(part('sleeveFar'),267,521,peak),posed(part('sleeveFar'),267,521,reference))>48,
    'Raising the upper arm should carry its cuff with it');
  for(const side of ['Far','Near']){
    const front=part('sleeve'+side),inner=part('sleeve'+side+'Inner');
    const [outerAlpha,liningAlpha]=await Promise.all([texture(front),texture(inner)]);
    let opening=0,body=0;
    for(let i=0;i<outerAlpha.length;i++){
      if(liningAlpha[i]>200)body++;
      if(liningAlpha[i]>200&&outerAlpha[i]<20)opening++;
    }
    assert.ok(opening/body>.075,'No substantial cuff opening on '+side);
    for(const y of [410,465,526])for(const x of [front.x+44,front.x+103])
      assert.ok(dist(posed(front,x,y,peak),posed(inner,x,y,peak))<.001,'Detached lining');
    assert.ok(layers.indexOf(inner)<layers.indexOf(part('bodice')));
    assert.ok(layers.indexOf(front)>layers.indexOf(part('arm'+side)));
  }
  const foreground=part('forearmFarFront');
  assert.ok(layers.indexOf(foreground)>layers.indexOf(part('sleeveFar')));
  assert.equal(rig.opacity(foreground.id,peak),0,'the painted greeting replaces the original forearm front pass');
  assert.equal(rig.opacity(foreground.id,reference),0);
  for(const y of [595,620,670])assert.ok(dist(posed(foreground,178,y,peak),posed(part('armFar'),178,y,peak))<.001);
  const key=part('greetArm'),base=part('greetArmBase'),sleeve=part('greetSleeve');
  assert.ok(key&&base&&sleeve,'greeting paintings present');
  assert.ok(layers.indexOf(part('sleeveFarInner'))<layers.indexOf(base) &&
    layers.indexOf(base)<layers.indexOf(key) && layers.indexOf(key)<layers.indexOf(part('sleeveFar')),
    'transition humerus stays between the lining and front cuff');
  assert.ok(layers.indexOf(sleeve)<layers.indexOf(part('greetArmFront')) &&
    layers.indexOf(sleeve)<layers.indexOf(part('greetArmPeak')),'forearm can pass in front of the opening');
  const baseAlpha=await texture(base),keyAlpha=await texture(key);
  const exposedRows=4+15*16;
  assert.deepEqual(baseAlpha.subarray(0,exposedRows*base.width),keyAlpha.subarray(0,exposedRows*key.width),
    'all exposed forearm pixels share one silhouette; humerus continues inside the cuff');
  const meshes=[sleeveMesh(key,await texture(key),1),sleeveMesh(key,await texture(key),.65)];
  let triangles=0;
  // The drawn shoulder strap continues all the way to the replacement neckline.
  const body=part('bodice'),shoulder=part('axillaFar');
  const bodyInk=await sharp(path.join(root,body.src)).ensureAlpha().raw().toBuffer();
  for(let y=394;y<=409;y++){
    const center=340.75-.20*(y-390);
    for(const side of [-1,1]){
      const edge=[2,3,4].map(d=>{
        const i=4*((y-body.y)*body.width+Math.round(center+d*side)-body.x);
        return bodyInk[i+3]>=180 && bodyInk[i]<=200;
      });
      assert(edge.some(Boolean),'Broken shoulder strap at '+y+' / '+side);
    }
  }
  const take=new rig.Motion();take.strength=0;take.channels.get('strength').position=0;take.trigger('hello');
  let maxWrist=0,transition=0;
  for(let frame=0;frame<=75;frame++) {
    let pose=take.step(0);
    if(frame)for(let sub=0;sub<5;sub++)pose=take.step(1/120);
    assert.equal(rig.opacity(shoulder.id,pose),1,'missing shoulder between sleeve keys');
    assert(dist(posed(shoulder,346,402,pose),posed(body,346,402,pose))<.01,'strap moved away from the chest');
    const alpha=id=>rig.opacity(id,pose),from=alpha('armFar'),mid=alpha(base.id),to=alpha(key.id);
    assert.ok(from===0||from===1,'unregistered original skin cannot fade over a second outline');
    assert.equal(Number(from>0)+Number(mid>0||to>0),1,'exactly one arm shape at frame '+frame);
    assert.ok(from===1||mid===1||to===1,'one opaque skin surface at frame '+frame);
    assert.equal(alpha('greetSleeve')+alpha('sleeveFar'),1,'one sleeve at frame '+frame);
    if(to>0&&to<1)transition++;
    if(mid||to){
      for(const [u,v] of [[.1,.18],[.72,.39],[.4,.65],[.98,.9]]) {
        const x=key.width*u,y=key.height*v;
        assert.ok(dist(posed(key,x,y,pose),posed(base,x,y,pose))<.001,'skin passes diverged at frame '+frame);
      }
      for(const mesh of meshes) {
        const a=mesh.points.map(([x,y])=>posed(key,x,y,pose));
        for(const [i,j,k] of mesh.triangles) {
          const [p,q,r]=[a[i],a[j],a[k]];
          const sign=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
          assert.ok(sign>0,'greeting strip folds at frame '+frame+' / '+mesh.points[i]);
          triangles++;
        }
      }
      // UV registration of the naked wrist in both complete paintings.
      const error=dist(posed(key,75,11.2,pose),posed(part('armFar'),131,714,pose));
      maxWrist=Math.max(maxWrist,error);
      assert.ok(error<3,'painted wrist separates from hand at frame '+frame+' by '+error);
    }
    if(to===1){
      // Both ends of the under-sleeve cut share the sleeve attachment in the
      // high painting. Sample the cuff itself, excluding the flexing elbow.
      for(const [row,u] of [[19,1],[20,0]]) {
        const r=key.armStrip[row],x=r[0]+(r[2]-r[0])*u,y=r[1]+(r[3]-r[1])*u;
        const skin=posed(key,10+u*(key.width-20),4+16*row,pose);
        assert.ok(dist(skin,posed(sleeve,x,y,pose))<.05,'cuff seam opens at frame '+frame);
      }
    }
  }
  assert.ok(transition>=5,'rising and lowering both contain registered in-between poses');
  // At the raised key, the outer elbow must stay round after transferring
  // weight onto either foot. Sampling the back contour at the painted joint
  // catches the pointed silhouette caused by shearing an arm along the ribs.
  for(const side of [-1,0,1]) {
    const m=new rig.Motion();m.strength=0;m.channels.get('strength').position=0;
    m.setPosture('support',side,true);m.trigger('hello');
    let frame;
    for(let i=0;i<33*5;i++)frame=m.step(1/120);
    const [a,b,c]=[11,13,15].map(row=>posed(key,10,4+16*row,frame));
    const cos=((a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1]))/(dist(a,b)*dist(b,c));
    assert.ok(Math.acos(cos)*180/Math.PI>105,'pointed greeting elbow in stance '+side);
  }
  assert.ok(!baseAlpha.subarray(350*base.width).some(Boolean),'the duplicate humerus can escape above the sleeve on the return');
  const scan=[449,467,483,495,509],gap=scan.map(()=>[-Infinity,Infinity]);
  for(const [id,side] of [['greetSleeve',0],['greetArm',0],['greetShoulder',0],['bodice',1]]){
    const p=part(id),alpha=await texture(p);
    if(!rig.opacity(id,peak))continue;
    for(let y=0;y<p.height;y+=2)for(let x=0;x<p.width;x+=2){
      if(alpha[y*p.width+x]<180 || (p.alphaBand&&(p.y+y<p.alphaBand[1]||p.y+y>p.alphaBand[2])))continue;
      const point=posed(p,p.x+x,p.y+y,peak);
      for(let row=0;row<scan.length;row++)if(Math.abs(point[1]-scan[row])<1.8){
        if(side===0)gap[row][0]=Math.max(gap[row][0],point[0]);
        else gap[row][1]=Math.min(gap[row][1],point[0]);
      }
    }
  }
  const widths=gap.map(([arm,body])=>body-arm).filter(Number.isFinite);
  assert.ok(widths.filter(v=>v>10).length>=2,'Raised sleeve and torso remained fused: '+widths);
  console.log('One opaque greeting arm and sleeve at all 76 frames; '+transition+' textured in-betweens and '+triangles+' skin triangle checks at two mesh densities. Maximum wrist deviation '+maxWrist.toFixed(2)+'px. Raised-arm clearances (px):',
    widths.map(n=>n.toFixed(1)).join(', '));
}
main().catch(e=>{console.error(e);process.exitCode=1});
