// Retarget one person's MediaPipe Pose measurements. Confidence comes from
// the image landmarks; metric world coordinates supply depth and joint lengths.
(() => {
  'use strict';
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const deg=180/Math.PI;
  const delta=(a,b)=>[b.x-a.x,b.y-a.y,b.z-a.z];
  const length=a=>Math.hypot(...a);
  const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});
  const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  const reliable=(p,threshold)=>finite(p)&&(p.visibility??1)>=threshold&&(p.presence??1)>=threshold
    &&p.x>=-.012&&p.x<=1.012&&p.y>=-.012&&p.y<=1.012;
  const channels=['torso','lean','farUpper','farLower','nearUpper','nearLower'];
  function observe(points,options) {
    const obs={};
    if(!points||points.length<33)return obs;
    const world=options.worldLandmarks||[];
    const flip=options.mirror===false?1:-1;
    const aspect=options.height/options.width;
    const scaleY=Number.isFinite(aspect)&&aspect>0?aspect:1;
    const image=i=>({x:flip*points[i].x,y:points[i].y*scaleY,z:points[i].z??0});
    const worldOK=indices=>indices.every(i=>finite(world[i])&&Number.isFinite(world[i].z));
    const metric=(i,useWorld)=>useWorld?{x:flip*world[i].x,y:world[i].y,z:world[i].z}:image(i);
    const valid=(indices,threshold=.55)=>indices.every(i=>reliable(points[i],threshold));
    // 11/13/15 are the performer's left arm. In a mirrored preview this
    // hand appears on the illustration's left (the model's "far" side).
    const left=flip<0?11:12,right=left===11?12:11;
    if(valid([left,right])){
      const shoulders=delta(image(left),image(right));
      const metricShoulders=delta(metric(left,worldOK([left,right])),metric(right,worldOK([left,right])));
      if(shoulders[0]>.012 && metricShoulders[0]>.004){
        const yaw=deg*Math.atan2(metricShoulders[2],Math.hypot(metricShoulders[0],metricShoulders[1]));
        const slope=deg*Math.atan2(shoulders[1],shoulders[0]);
        obs.torso={yaw,roll:slope};
        if(valid([23,24],.52)){
          const useWorld=worldOK([left,right,23,24]);
          const hips=mid(metric(23,useWorld),metric(24,useWorld));
          const chest=mid(metric(left,useWorld),metric(right,useWorld));
          const up=delta(hips,chest);
          if(-up[1]>.016){
            const pitch=deg*Math.atan2(-up[2],Math.hypot(up[0],up[1]));
            const sideLean=deg*Math.atan2(up[0],-up[1]);
            obs.lean={pitch};
            obs.torso.roll=.58*slope+.42*sideLean;
          }
        }
      }
    }
    for(const [side,shoulder,outward] of [['far',left,-1],['near',right,1]]){
      const elbow=shoulder+2,wrist=shoulder+4;
      if(!valid([shoulder,elbow]))continue;
      const upper=delta(image(shoulder),image(elbow));
      const planar=Math.hypot(upper[0],upper[1]);
      if(planar<.012)continue;
      const upperWorld=worldOK([shoulder,elbow]);
      const arm=delta(metric(shoulder,upperWorld),metric(elbow,upperWorld));
      if(length(arm)<.008)continue;
      const lateral=outward*upper[0];
      // Keep the painted upper arm outside the ribs. An overhead hand that
      // crosses the head still lifts its shoulder rather than wrapping to -180.
      const lift=deg*Math.atan2(upper[1]<0?Math.abs(lateral):lateral,upper[1]);
      obs[side+'Upper']={lift:clamp(lift,-7,150),
        projection:clamp(Math.hypot(arm[0],arm[1])/length(arm),.76,1)};
      if(!valid([wrist],.52))continue;
      const fore=delta(image(elbow),image(wrist)),span=Math.hypot(fore[0],fore[1]);
      const lowerWorld=worldOK([elbow,wrist]);
      const bone=delta(metric(elbow,lowerWorld),metric(wrist,lowerWorld));
      if(length(bone)<.008)continue;
      const depth=clamp(-bone[2]/length(bone),-.67,.78);
      // Very foreshortened forearms have no stable image angle. Prefer the
      // 3D hinge angle near the camera axis, then turn into the image plane.
      let bend=deg*Math.acos(clamp((arm[0]*bone[0]+arm[1]*bone[1]+arm[2]*bone[2])/(length(arm)*length(bone)),-1,1));
      if(span>.008){
        const signed=(upper[0]*fore[1]-upper[1]*fore[0])*(-outward);
        const projected=deg*Math.atan2(signed,upper[0]*fore[0]+upper[1]*fore[1]);
        const plane=clamp((Math.hypot(bone[0],bone[1])/length(bone)-.12)/.40);
        bend=(projected<0?-1:1)*(bend*(1-plane)+Math.abs(projected)*plane);
      }
      // The front face of the torso can occlude a very deep cross-body fold.
      const inside=clamp(45+.6*lift,38,102);
      const lower={bend:clamp(bend,-inside,137),depth};
      const index=shoulder+8,pinky=shoulder+6;
      if(span>.015&&valid([index,pinky],.60)){
        const hand=delta(image(wrist),mid(image(index),image(pinky)));
        if(Math.hypot(hand[0],hand[1])>.006)lower.wrist=clamp(deg*Math.atan2(fore[0]*hand[1]-fore[1]*hand[0],
          fore[0]*hand[0]+fore[1]*hand[1]),-21,21);
      }
      obs[side+'Lower']=lower;
    }
    return obs;
  }
  class Channel {
    constructor(){this.seen=-Infinity;this.weight=0;this.valid=false;this.target=this.value=null;}
    set(target,now){
      this.valid=!!target;
      if(!target)return;
      this.target=target;this.seen=now;
      if(!this.value||!this.weight)this.value={...target};
    }
    tick(start,now){
      const dt=Math.max(0,now-start),hold=clamp(this.seen+210-start,0,dt);
      this.weight=clamp(clamp(this.weight+hold/190)-(dt-hold)/300);
      if(!this.target)return;
      const k=-Math.expm1(-dt/74);
      for(const [key,value] of Object.entries(this.target))this.value[key]=(this.value[key]??value)+(value-(this.value[key]??value))*k;
      // A hand tip can leave the frame while the wrist is still visible.
      if('wrist' in this.value&&!('wrist' in this.target))this.value.wrist*=1-k;
    }
    stop(){this.valid=false;this.seen=-Infinity;}
    read(){return this.weight&&this.value?{...this.value,weight:this.weight}:null;}
  }
  class Tracker {
    constructor(){
      this.groups={torso:true,arms:true};this.rest={yaw:0,roll:0,pitch:0};
      this.parts=Object.fromEntries(channels.map(k=>[k,new Channel()]));
      this.raw={};this.last=null;
    }
    get active(){return channels.some(k=>this.parts[k].weight||this.parts[k].valid);}
    tick(now){
      for(const part of Object.values(this.parts)){
        part.tick(this.last??now,now);
        if(now-part.seen>=210)part.valid=false;
      }
      this.last=now;
    }
    setGroups(groups={},now=performance.now()){
      this.tick(now);
      for(const k of ['torso','arms'])if(k in groups)this.groups[k]=!!groups[k];
      if(!this.groups.torso){this.parts.torso.stop();this.parts.lean.stop();}
      if(!this.groups.arms)for(const k of channels.slice(2))this.parts[k].stop();
    }
    targets(now){
      const t=this.groups.torso&&this.raw.torso,l=this.groups.torso&&this.raw.lean;
      this.parts.torso.set(t?{yaw:clamp((t.yaw-this.rest.yaw)/42,-1,1),roll:clamp((t.roll-this.rest.roll)/24,-1,1)}:null,now);
      this.parts.lean.set(l?{pitch:clamp((l.pitch-this.rest.pitch)/34,-1,1)}:null,now);
      for(const k of channels.slice(2))this.parts[k].set(this.groups.arms&&this.raw[k],now);
    }
    push(points,options={},now=performance.now()){
      this.tick(now);this.raw=observe(points,options);this.targets(now);
      const s=this.status(now);return s.torso||s.arms;
    }
    status(now=performance.now()){
      const seen=k=>this.parts[k].valid&&now-this.parts[k].seen<210;
      const far=seen('farUpper'),near=seen('nearUpper');
      return {torso:seen('torso'),arms:far||near,far,near};
    }
    calibrate(now=performance.now()){
      this.tick(now);
      const state=this.status(now);
      if(this.groups.torso) {
        if(!state.torso)return false;
        this.rest={yaw:this.raw.torso.yaw,roll:this.raw.torso.roll,pitch:this.raw.lean?.pitch??this.rest.pitch};
        this.targets(now);
        return true;
      }
      return state.arms;
    }
    sample(now=performance.now()){
      this.tick(now);
      if(!channels.some(k=>this.parts[k].weight))return null;
      return Object.fromEntries(channels.map(k=>[k,this.parts[k].read()]));
    }
    stop(now=performance.now()){
      this.tick(now);for(const p of Object.values(this.parts))p.stop();
      this.raw={};this.rest={yaw:0,roll:0,pitch:0};
    }
  }
  window.PortraitBodyTracking={Tracker};
})();
