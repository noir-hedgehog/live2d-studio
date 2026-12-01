// Articulation in illustration coordinates. Compose distal rotations first, then
// shoulder/neck, then the torso. Each joint has a smooth skinning band.
(() => {
  'use strict';
  const joints=['headYaw','headPitch','headRoll','waistYaw','waistPitch','waistRoll','chestYaw',
    'shoulderFar','elbowFar','wristFar','shoulderNear','elbowNear','wristNear',
    'clavicleFar','clavicleNear','shoulderTwistFar','shoulderTwistNear',
    'hipYawFar','kneeFlexFar','anklePitchFar','hipYawNear','kneeFlexNear','anklePitchNear'];
  const zero=()=>Object.fromEntries([...joints,'head','neck','waist'].map(k=>[k,0]));
  const farLayers=new Set(['armFar','handFar','fingerFarA','fingerFarB','wristCharm']);
  function prepare(j,posture,gesture,motion) {
    const arms=window.PortraitArms.prepare(j,posture,gesture,motion?.handles);
    const spine=window.PortraitSpine.prepare(j,posture,{...motion,arms,raise:gesture.raise});
    return {arms,spine,release:posture.release};
  }
  function apply(part,x,y,b,out,i) {
    const id=part.id;
    window.PortraitArms.apply(part,x,y,b.arms,out,i);
    if(id.startsWith('sleeve')) window.PortraitArms.dress(id,x,y,b.arms,out,i);
    if (id==='skirt') {
      const dist=Math.hypot(x-644,(y-823)*1.08);
      // A long hand reach distributes tension across more pleats. The sewn
      // waist stays fixed while the lower free edge can follow the fingers.
      const t=Math.max(0,Math.min(1,(dist-34)/475));
      const waist=Math.max(0,Math.min(1,(y-553)/244));
      const pin=(1-b.release)*(1-t*t*(3-2*t))*waist*waist*(3-2*waist);
      out[i]+=pin*b.arms.gripX;
      out[i+1]+=pin*b.arms.gripY;
    }
    window.PortraitSpine.apply(part,x,y,b.spine,out,i);
  }
  // Only the torso's new central ruffle masks a forearm crossing the chest.
  const neckline='M290 399 H536 V488 Q519 509 491 509 Q466 510 449 506 '
    +'Q415 496 397 497 Q359 507 318 501 L289 493 Z';
  function layers(source) {
    const bodice=source.find(p=>p.id==='bodice');
    if (!bodice || !source.some(p=>p.id==='skirt')) return source;
    const left=source.filter(p=>farLayers.has(p.id));
    const list=source.filter(p=>!left.includes(p));
    list.splice(list.findIndex(p=>p.id==='skirt')+1,0,...left);
    const sleeveIndex=list.findIndex(p=>p.id==='sleeveFar');
    if (sleeveIndex>=0) list.splice(sleeveIndex,0,{...bodice,id:'neckline',clipPath:neckline});
    const bag=list.findIndex(p=>p.id==='bag');
    const foreground=[];
    for(const side of ['Far','Near']) {
      const arm=list.find(p=>p.id==='arm'+side);
      if(arm)foreground.push({...arm,id:'forearm'+side+'Front',parentArt:arm,
        alphaBand:side==='Far'?[570,591,674,699]:[591,615,730,755]});
    }
    list.splice(bag>=0?bag:list.length,0,...foreground);
    const sorted=window.PortraitArms.layers(list);
    const gestureIds=['greetSleeve','greetArmBase','greetArm','farCuff','farWaveCuff','wristCharm'];
    const gesture=gestureIds.map(id=>sorted.find(part=>part.id===id)).filter(Boolean);
    const result=sorted.filter(p=>!gesture.includes(p));
    const upper=result.find(p=>p.id==='armFar');
    if(upper && gesture.some(p=>p.id==='greetArm')) result.splice(result.indexOf(upper),0,
      {...upper,id:'greetShoulder',parentArt:upper,alphaBand:[300,322,431,454],earlyPass:{before:'bodice',splitY:461}},
      {...upper,id:'greetHumerus',parentArt:upper,alphaBand:[414,432,510,535]});
    const skins=gesture.filter(p=>p.armStrip);
    // The chest-depth pass moves sleeves around the neckline. Anchor skin
    // before the neckline so both yaw orders keep the upper arm in its cuff.
    result.splice(result.findIndex(p=>p.id==='neckline'),0,...skins);
    const front=skins.map(p=>({...p,id:p.id+'Front',alphaBand:[-16,0,109,151]}));
    const peak=skins.find(p=>p.id==='greetArm');
    if(peak)front.push({...peak,id:'greetArmPeak'});
    const outside=gesture.filter(p=>!p.armStrip);
    const cuff=outside.findIndex(p=>p.id==='farCuff'||p.id==='farWaveCuff');
    outside.splice(cuff<0?outside.length:cuff,0,...front);
    result.splice(result.findIndex(p=>p.id==='bag'),0,...outside);
    return result.map(p=>p.id==='armFar'||p.id==='armNear'?
      {...p,earlyPass:{before:'bodice',splitY:p.id==='armFar'?550:560}}:p);
  }
  window.PortraitPosture={joints,zero,prepare,apply,layers};
})();
