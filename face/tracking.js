// Normalized MediaPipe face landmarks from one unmirrored camera frame.
(() => {
  'use strict';
  const clamp=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const n=Math.hypot(...a);return n>1e-5?a.map(v=>v/n):null;};
  const eyeRight={corners:[33,133],lids:[[159,145],[158,153],[160,144]]};
  const eyeLeft={corners:[362,263],lids:[[386,374],[385,380],[387,373]]};
  const required=[10,152,13,14,61,291,...eyeRight.corners,...eyeLeft.corners,...eyeRight.lids.flat(),...eyeLeft.lids.flat()];
  function measure(points,options={}) {
    if(!points || points.length<468 || required.some(i=>{
      const p=points[i];return !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z);
    }))return null;
    const aspect=options.width/options.height;
    // X and Z use image width as unit. Convert Y from image heights before
    // constructing the skull axes, so portrait video behaves like landscape.
    const yScale=Number.isFinite(aspect)&&aspect>0?1/aspect:1;
    function vector(i,j) {
      const a=points[i],b=points[j];return [b.x-a.x,(b.y-a.y)*yScale,b.z-a.z];
    }
    const right=unit(vector(33,263)),vertical=unit(vector(10,152));
    if(!right||!vertical)return null;
    const back=unit(cross(right,vertical));
    if(!back||back[2]<.22)return null;
    const down=cross(back,right);
    function aperture(corners,lids) {
      const width=Math.abs(dot(vector(...corners),right));
      if(width<.002)return NaN;
      const height=lids.reduce((sum,pair)=>sum+Math.abs(dot(vector(...pair),down)),0)/lids.length;
      return height/width;
    }
    const eyeR=aperture(eyeRight.corners,eyeRight.lids);
    const eyeL=aperture(eyeLeft.corners,eyeLeft.lids);
    const mouth=aperture([61,291],[[13,14]]);
    if(![eyeR,eyeL,mouth].every(Number.isFinite))return null;
    return {right,down,back,eyeR,eyeL,mouth,mirrored:options.mirror!==false};
  }
  function baseline(m,confirmed=false) {
    // An unsolicited first frame might catch a blink. A deliberate
    // eyes-open calibration also accommodates naturally narrower lids.
    return {...m,eyeR:confirmed?m.eyeR:clamp(m.eyeR,.22,.45),
      eyeL:confirmed?m.eyeL:clamp(m.eyeL,.22,.45),mouth:confirmed?m.mouth:clamp(m.mouth,0,.07)};
  }
  function controls(m,rest) {
    const mirror=m.mirrored?-1:1;
    const h=dot(m.back,rest.right),v=dot(m.back,rest.down),depth=dot(m.back,rest.back);
    const degree=180/Math.PI;
    const yaw=mirror*Math.atan2(-h,depth)*degree;
    const pitch=Math.atan2(-v,Math.hypot(h,depth))*degree;
    const roll=mirror*Math.atan2(dot(m.right,rest.down),dot(m.right,rest.right))*degree;
    const close=(open,neutral)=>clamp((.89-open/neutral)/.73);
    const eyeR=close(m.eyeR,rest.eyeR),eyeL=close(m.eyeL,rest.eyeL);
    return {headYaw:clamp(yaw/28,-1,1),headPitch:clamp(pitch/19,-1,1),headRoll:clamp(roll/23,-1,1),
      leftClosed:m.mirrored?eyeL:eyeR,rightClosed:m.mirrored?eyeR:eyeL,
      mouthOpen:clamp((m.mouth-rest.mouth-.025)/.48)};
  }
  const responseMs={headYaw:64,headPitch:64,headRoll:64,leftClosed:15,rightClosed:15,mouthOpen:33};
  const holdMs=160;
  class Tracker {
    constructor() {
      this.weight=0;
      this.lastTick=null;
      this.seen=-Infinity;
      this.enabled=false;
      this.rest=this.raw=this.target=this.filtered=null;
    }
    get active(){return this.enabled||this.weight>0;}
    tick(now){
      const start=this.lastTick??now;
      this.lastTick=now;
      const dt=Math.max(0,now-start);
      const hold=this.enabled?clamp(this.seen+holdMs-start,0,dt):0;
      this.weight=clamp(clamp(this.weight+hold/140)-(dt-hold)/210);
      if(this.enabled && now>=this.seen+holdMs)this.enabled=false;
      if(!this.target)return;
      for(const key of Object.keys(responseMs)){
        const k=-Math.expm1(-dt/responseMs[key]);
        this.filtered[key]+=(this.target[key]-this.filtered[key])*k;
      }
    }
    push(points,options={},now=performance.now()) {
      this.tick(now);
      const raw=measure(points,options);
      if(!raw)return false;
      this.raw=raw;
      this.rest??=baseline(raw);
      this.target=controls(raw,this.rest);
      if(!this.filtered||!this.weight)this.filtered={...this.target};
      this.seen=now;
      this.enabled=true;
      return true;
    }
    calibrate(now=performance.now()) {
      this.tick(now);
      if(!this.enabled || !this.raw || Math.min(this.raw.eyeL,this.raw.eyeR)<.12 || this.raw.mouth>.19)return false;
      this.rest=baseline(this.raw,true);
      this.target=controls(this.raw,this.rest);
      return true;
    }
    stop(now=performance.now()){
      this.tick(now);this.enabled=false;this.rest=this.raw=null;
    }
    sample(now=performance.now()){
      this.tick(now);
      return this.weight>0&&this.filtered?{...this.filtered,weight:this.weight}:null;
    }
  }
  window.PortraitFaceTracking={Tracker};
})();
