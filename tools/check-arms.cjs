// Run with the same build-time Sharp dependency as tools/build-model.cjs.
// Tests use the shipped PNG alpha and the same grid resolutions as both players.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const scope={window:{}};
for(const file of ['arms.js','model/character.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),scope,{filename:file});
}
const A=scope.window.PortraitArms,parts=scope.window.CHARACTER_MODEL.parts;
// Artist-selected reference atlas, hashed after decoding so PNG compression
// changes cannot mask a drawing change or cause spurious failures.
const restoredPaint={
  farTurn:'5f19c3128d6d374bdba2098b33cfad3bda25db0500b2cd2985892e0bcedb3351',
  nearTurn:'e1f0c3eb900513e0829475034a8a2e835adaf27e28a86583b6d3a4526e567908',
  farWave:'f0c6cf2675005abd235b81ac2c14c2c2bc0e9d10b436c183ffd51fa74ce80fab'
};
const D=Math.PI/180;
function point(id,x,y,state) {
  const out=[x,y];
  assert(A.apply({id},x,y,state,out,0),'unbound '+id);
  return out;
}
function close(actual,expected,msg,tolerance=1e-7) {
  assert(Math.abs(actual-expected)<=tolerance,msg+' (got '+actual+', expected '+expected+')');
}
function samePoint(a,b,msg,tolerance) {
  close(a[0],b[0],msg+' x',tolerance);close(a[1],b[1],msg+' y',tolerance);
}
function skeleton(state) {
  for(const side of [state.far,state.near]) {
    close(Math.hypot(side.elbowX-side.sx,side.elbowY-side.sy),side.l1,'upper arm length');
    close(Math.hypot(side.wristX-side.elbowX,side.wristY-side.elbowY,side.wristDepth),side.l2,'forearm length');
    const flexion=Math.acos(Math.max(-1,Math.min(1,Math.cos(side.v-side.u)*side.projection)))/D;
    assert(flexion>=3-1e-6 && flexion<=142+1e-6,'safe elbow flexion '+flexion);
    assert(side.du/D>=-36-1e-6 && side.du/D<=42+1e-6,'shoulder limit');
    const card=side.far?'farRelax':'nearRelax',arm=side.far?'armFar':'armNear';
    samePoint(point(arm,side.sx,side.sy,state),[side.sx,side.sy],arm+' shoulder');
    samePoint(point(card,side.wx,side.wy,state),point(arm,side.wx,side.wy,state),card+' wrist');
    assert(Math.abs(side.wristDelta)<=50*D,'combined source wrist correction');
  }
  const clasp=A.anchor('charm',state);
  samePoint(clasp,point('farCharmAnchor',135,735,state),'bracelet tether');
  const bands=['farCuff','farWaveCuff'];
  for(const id of bands)samePoint(point(id,135,735,state),clasp,id+' holds the pendant');
  const visibleBands=bands.map(id=>A.opacity(id,state));
  assert(visibleBands.every(w=>w===0||w===1),'each bracelet view uses solid ink');
  close(visibleBands[0]+visibleBands[1],Number(!!state.far.material),
    'one replacement band while the original hand and its bracelet are hidden');
  for(const ids of [['handFar','farWave','farRelax','farTurn'],['handNear','nearOffer','nearRelax','nearTurn']]) {
    const weights=ids.map(id=>A.opacity(id,state));
    assert(weights.every(w=>w===0||w===1),'hands stay opaque while exchanging drawings');
    close(weights.reduce((total,w)=>total+w,0),1,'exactly one hand drawing');
  }
}
function samples() {
  const neutral=A.prepare(),released={release:1,lowerFar:1,lowerNear:1};
  samePoint([neutral.far.cx,neutral.far.cy],[257,568],'far elbow registration');
  samePoint([neutral.near.cx,neutral.near.cy],[538,590],'near elbow registration');
  samePoint(A.anchor('farWrist',neutral),[131,714],'painted far wrist');
  samePoint(A.anchor('nearWrist',neutral),[609,768],'painted near wrist');
  for(const [id,x,y] of [['armFar',229,612],['armNear',547,594],['fingerNearA',650,826],['handFar',84,742]]) {
    samePoint(point(id,x,y,neutral),[x,y],id+' bind pose');
  }
  const down=A.prepare({},released,{}),wave=A.prepare({},released,{raise:1,wave:.5,open:1});
  // Corresponding painted pixels across the strand, from outer rim to clasp.
  // The registered edge-on section prevents a jumping chain when rolling.
  for(const support of [-1,0,1]){
    const atSwap=A.prepare({},{...released,support},{raise:.54});
    for(const [x,y,u,v] of [[127.5,696.5,104,757.5],[125.5,710.5,112,748.5],
      [128.5,721.5,121,741.5],[131.5,728.5,128,736.5],[135,735,135,735]]){
      const a=point('farCuff',x,y,atSwap),b=point('farWaveCuff',u,v,atSwap);
      assert(Math.hypot(a[0]-b[0],a[1]-b[1])<1.2,'strands stay registered through their exchange');
    }
  }
  const offer=A.prepare({},released,{nearOffer:1,nearOpen:.86,nearTurn:.5});
  for(const support of [-1,1]) {
    const arms=A.prepare({},{...released,support},{});
    for(const side of [arms.far,arms.near]){
      assert(Math.abs(side.wristX-side.sx)<94 && side.wristY-side.sy>408,
        'the relaxed wrist hangs under its own shoulder');
      const k=side.far?'Far':'Near',j='shoulderTwist'+k;
      const inside=A.prepare({[j]:-1},{...released,support},{}),outside=A.prepare({[j]:1},{...released,support},{});
      const target=side.far?'far':'near',elbow0=inside[target],elbow1=outside[target];
      samePoint([elbow0.elbowX,elbow0.elbowY],[elbow1.elbowX,elbow1.elbowY],j+' stays on the humeral axis');
      assert(Math.abs(elbow0.wristX-elbow1.wristX)>29,j+' rotates the plane of the natural elbow bend');
    }
  }
  assert.equal(A.opacity('axillaFar',neutral),0,'original armpit at rest');
  assert.equal(A.opacity('axillaFar',wave),1,'raised shoulder uses its own skin occlusion');
  assert(A.opacity('farRelax',down)===1 && A.opacity('nearRelax',down)===1);
  assert(A.opacity('farWave',wave)===1 && A.opacity('nearOffer',offer)===1);
  assert(down.far.wristY>750 && down.near.wristY>770,'hands settle below hips');
  assert(down.near.wristX-neutral.near.wristX<-42,'released hand approaches body');
  assert(Math.abs(wave.far.wristX-wave.far.elbowX)<14 && wave.far.elbowY-wave.far.wristY>180,
    'greeting uses an upright forearm');
  assert(offer.near.wristX-offer.near.elbowX>82 && offer.near.wristX-offer.near.elbowX<105 && offer.near.wristY-offer.near.elbowY>53 && offer.near.wristY-offer.near.elbowY<78 && offer.near.wristDepth>145,
    'invitation reaches forward in depth, palm presented below the elbow as in the reference');
  for(const amount of [.1,.3,.5,.7,.9]) {
    const lift=A.prepare({},released,{raise:amount});
    assert(lift.far.elbowX<lift.far.sx,'lifting elbow stays outside the ribs');
  }
  assert.equal(A.opacity('nearOffer',A.prepare({}, {}, {nearOffer:1,nearOpen:1,nearTurn:1})),0);
  for(const [key,card,thumb] of [['nearOpen','nearOffer',[34,42]],['nearTurn','nearTurn',[-17,68]]]) {
    const idle=A.prepare({},{release:1},{}),active=A.prepare({},{release:1},{[key]:1});
    assert.equal(A.opacity(card,active),1,key+' selects its own painted view');
    // These are the thumb pads in each actual drawing. Equal UVs on different
    // paintings do not necessarily represent the same physical fingertip.
    const a=point('nearRelax',609-38,768+64,idle),b=point(card,609+thumb[0],768+thumb[1],active);
    assert(Math.hypot(a[0]-b[0],a[1]-b[1])>5,key+' moves the painted thumb pad');
  }
  assert.equal(A.opacity('farTurn',A.prepare({wristFar:1},released,{})),1,'far wrist has a reverse view');
  const near=offer.near,tangent=near.cardRotation;
  for(const sign of [-1,1]) {
    const px=near.wx+near.vx*16+16*sign*near.vy,py=near.wy+near.vy*16-16*sign*near.vx;
    const surface=point('armNear',px,py,offer);
    const lateral=(surface[0]-near.wristX)*tangent.c+(surface[1]-near.wristY)*tangent.s;
    assert(Math.abs(lateral)<10,'hidden forearm end stays inside the offered palm');
  }
  for(const [dx,dy,wrist] of [[0,0,0],[6,-12,-.35],[9,-22,.45]]) {
    const holding=A.prepare({wristNear:wrist},{},{gripLiftX:dx,gripLiftY:dy,handNear:.58});
    samePoint([holding.gripX,holding.gripY],[dx,dy],'cloth follows actual fingertip');
  }
  for(const [id,base,gesture,control,local] of [
    ['farRelax',released,{},'fingerFarA',[41,100]],
    ['farRelax',released,{},'fingerFarB',[18,95]],
    ['nearRelax',released,{},'fingerNearA',[-34,104]],
    ['nearRelax',released,{},'fingerNearB',[-11,89]],
    ['nearOffer',released,{nearOffer:1,nearOpen:1},'fingerNearB',[-20,80]],
    ['nearTurn',released,{nearTurn:1},'fingerNearA',[-15,92]],
    ['farWave',released,{raise:1,open:1},'fingerFarA',[-17,87]]
  ]) {
    const a=A.prepare({},base,gesture),b=A.prepare({},base,{...gesture,[control]:1});
    const s=id.startsWith('far')?a.far:a.near,x=s.wx+local[0],y=s.wy+local[1];
    samePoint(point(id,s.wx,s.wy,a),point(id,s.wx,s.wy,b),'curl leaves wrist pinned');
    const p=point(id,x,y,a),q=point(id,x,y,b);
    assert(Math.hypot(p[0]-q[0],p[1]-q[1])>2,control+' modifies selected finger material');
  }
  const states=[neutral,down,wave,offer];
  for(const amount of [.21,.26,.28,.33,.4,.43,.45,.48,.51,.57]) {
    states.push(A.prepare({},{release:amount,lowerFar:amount},{raise:amount}));
    states.push(A.prepare({},{release:1},{nearOffer:amount,nearOpen:amount,nearTurn:amount}));
  }
  // Include actionable extrema in addition to mixed orientations. In particular
  // near-side controls have a different range while holding the garment.
  for(const value of [-1,1]) for(const release of [0,1]) {
    for(const name of ['shoulderFar','shoulderTwistFar','elbowFar','wristFar','shoulderNear','shoulderTwistNear','elbowNear','wristNear']) {
      states.push(A.prepare({[name]:value},{release},{}));
    }
  }
  for(let i=0;i<96;i++) {
    const q=k=>Math.sin(i*(k*2.33+.619)+k*5.01),u=k=>(q(k)+1)/2;
    states.push(A.prepare({
      shoulderFar:q(1),shoulderNear:q(2),elbowFar:q(3),elbowNear:q(4),wristFar:q(5),wristNear:q(6)
    },{lowerFar:u(2),lowerNear:u(3),release:u(4)},
    {open:u(5),wave:q(4),raise:u(6),nearOffer:u(7),nearTurn:q(8),nearOpen:u(9),fingerNearA:u(3),fingerFarB:u(4)}));
  }
  states.forEach(skeleton);
  return states;
}
function grid(part,rgba,density) {
  const cols=Math.ceil(part.cols*density),rows=Math.ceil(part.rows*density);
  const sx=part.width/cols,sy=part.height/rows,vertices=[],triangles=[];
  for(let r=0;r<=rows;r++) for(let c=0;c<=cols;c++) {
    vertices.push([part.x+c*sx,part.y+r*sy]);
  }
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
    const a=r*(cols+1)+c,b=a+1,d=a+cols+2,e=d-1;
    for(const tri of [[a,b,d],[a,d,e]]) {
      // Opaque interior samples restrict the winding test to painted anatomy.
      const [p,q,v]=tri.map(k=>vertices[k]);
      const painted=[[.33,.33],[.14,.14],[.70,.14],[.14,.70]].some(([u,t])=>{
        const x=Math.floor(p[0]-part.x+(q[0]-p[0])*u+(v[0]-p[0])*t);
        const y=Math.floor(p[1]-part.y+(q[1]-p[1])*u+(v[1]-p[1])*t);
        return rgba[(y*part.width+x)*4+3]>90;
      });
      if(painted)triangles.push(tri);
    }
  }
  return {vertices,triangles,area:sx*sy};
}
async function main() {
  const states=samples(),byId=new Map(parts.map(part=>[part.id,part]));
  const sorted=A.layers(parts).map(p=>p.id);
  assert.equal(new Set(sorted).size,parts.length,'card sorting must not clone or discard parts');
  assert(sorted.indexOf('farRelax')>sorted.indexOf('fingerFarA'));
  assert(sorted.indexOf('nearOffer')>sorted.indexOf('fingerNearA'));
  let triangleCount=0,minArea=1;
  for(const id of ['armFar','armNear','farRelax','farTurn','farWave','nearRelax','nearTurn','nearOffer']) {
    const part=byId.get(id);
    const {data,info}=await sharp(path.join(root,part.src)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,part.width,id+' actual width');assert.equal(info.height,part.height,id+' actual height');
    if(!id.startsWith('arm')) {
      // A substituted wrist must have enough overlap and a feathered proximal edge.
      const at=(x,y)=>data[(y*info.width+x)*4+3];
      const cx=part.pivot[0]-part.x,cy=part.pivot[1]-part.y;
      const edge=id==='nearOffer'?cy-59:3,solid=id==='nearOffer'?cy-45:18;
      assert(at(cx,edge)<50 && at(cx,solid)>245,id+' wrist overlap');
      let detail;
      if(restoredPaint[id]) {
        assert.equal(part.detailSrc,undefined,id+' must render its approved native painting in close-up');
        assert.equal(createHash('sha256').update(data).digest('hex'),restoredPaint[id],id+' approved RGBA');
      } else {
        detail=await sharp(path.join(root,part.detailSrc)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
        assert.equal(detail.info.width,3*info.width,id+' close-up registration');
        assert.equal(detail.info.height,3*info.height);
      }
      let span=0;
      for(let x=0;x<info.width;x++) if(at(x,cy)>210) span++;
      assert(span>=27 && span<=34,id+' wrist diameter');
      if(id==='nearOffer'){
        const scale=detail.info.width/info.width;
        // Across the carpal heel a soft turn of skin is visible. A dark
        // transverse outline would make a detached ring around the wrist.
        let previous;
        for(let y=cy-22;y<=cy+9;y++) {
          let green=0;
          for(let x=cx-8;x<cx+8;x++)green+=detail.data[(y*scale*detail.info.width+x*scale)*4+1]/16;
          if(previous!==undefined)assert(Math.abs(green-previous)<8,'hard transverse wrist seam at '+y);
          previous=green;
        }
        // The shorter little finger ends before the other three. These
        // sections must keep their transparent gaps in the full pose.
        for(const [height,visibleFingers] of [[72,4],[80,4],[88,4],[96,3]]){
          let runs=0,painted=false;
          for(let x=0;x<info.width;x++){
            const visible=at(x,cy+height)>100;
            if(visible&&!painted)runs++;
            painted=visible;
          }
          assert.equal(runs,visibleFingers,'separate painted fingers at wrist +'+height);
        }
      }
    }
    for(const density of [1,.65]) {
      const mesh=grid(part,data,density);
      for(const state of states) {
        const posed=mesh.vertices.map(([x,y])=>point(id,x,y,state));
        for(const [a,b,c] of mesh.triangles) {
          const p=posed[a],q=posed[b],v=posed[c];
          const area=((q[0]-p[0])*(v[1]-p[1])-(v[0]-p[0])*(q[1]-p[1]))/mesh.area;
          assert(area>0,id+' mesh reversed or collapsed at '+JSON.stringify(mesh.vertices[a]));
          minArea=Math.min(minArea,area);triangleCount++;
        }
      }
    }
  }
  console.log('Arms passed '+states.length+' poses and '+triangleCount.toLocaleString('en-US')+
    ' painted triangle checks at both mesh densities. Minimum area ratio '+minArea.toFixed(4)+'.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
