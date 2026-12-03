// Bind coordinates are native pixels of the 736 × 1863 illustration (positive Y is down).
(() => {
  'use strict';

  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  function ramp(from, to, value) {
    const t = clamp((value-from)/(to-from));
    return t*t*(3-2*t);
  }
  const controls = ['hair','hands','fingers','legs','choker','skirt','hairBob','hairBraid',
    'handFar','handNear','fingerFarA','fingerFarB','fingerNearA','fingerNearB',
    'legFar','legNear','ribbonFar','ribbonNear','drift','mouthOpen','nearOffer','nearOpen','nearTurn'];
  const leftPalm=['nearOffer','nearOpen','nearTurn'];
  const views = {
    full: {cx:368, cy:925, width:936, height:1998},
    upper: {cx:370, cy:439, width:1008, height:988},
    face: {cx:419, cy:215, width:410, height:530},
    hands: {cx:137, cy:702, width:360, height:420},
    grip: {cx:609, cy:801, width:344, height:460},
    feet: {cx:378, cy:1487, width:475, height:832}
  };

  class Spring {
    constructor(position=0) {
      this.position=position;
      this.velocity=0;
    }
    step(target, frequency, damping, dt) {
      const substeps=Math.max(1,Math.ceil(dt*100));
      const h=dt/substeps;
      for (let i=0; i<substeps; i++) {
        this.velocity+=((target-this.position)*frequency*frequency-2*damping*frequency*this.velocity)*h;
        this.position+=this.velocity*h;
      }
      return this.position;
    }
  }

  // Offsets use pixels on the 736 × 1863 illustration, independently of zoom.
  const handles={
    pelvis:{label:'骨盆中心',x:[-90,90],y:[-48,90]},
    chest:{label:'胸骨',x:[-80,80],y:[-60,60]},
    wristFar:{label:'画面左腕',x:[-135,135],y:[-145,100]},
    wristNear:{label:'画面右腕',x:[-135,135],y:[-145,100]},
    ankleFar:{label:'画面左踝',x:[-120,120],y:[-120,55]},
    ankleNear:{label:'画面右踝',x:[-120,120],y:[-120,55]}
  };
  class Motion {
    constructor(seed=Math.floor(Math.random()*4294967296)) {
      this.randomState=seed>>>0;
      this.pendant=null;
      this.time=0;
      this.strength=.65;
      this.look={x:0,y:0,active:false};
      this.channels=new Map();
      this.channels.set('strength',new Spring(this.strength));
      this.local=Object.fromEntries(controls.map(name=>[name,0]));
      this.joints=window.PortraitPosture.zero();
      this.handles={};
      this.posture={release:0,lowerFar:0,lowerNear:0,support:0};
      this.player=new window.PortraitActions.Player();
      this.previous={head:0,waist:0,raise:0};
      this.blinkStart=-5;
      this.nextBlink=2.1+this.random()*1.1;
      this.glance={x:0,y:0};
      this.nextGlance=.7;
      this.idleEnabled=false;
      this.idleAmplitude=.35;
      this.captureActive=false;
      this.idleTarget={};
      this.nextIdle=1.2;
    }
    random() {
      this.randomState=(Math.imul(1664525,this.randomState)+1013904223)>>>0;
      return this.randomState/4294967296;
    }
    clone() {
      const springs=new Map();
      for(const [name,spring] of this.channels) springs.set(name,Object.assign(new Spring(),spring));
      return Object.assign(Object.create(Motion.prototype),this,{
        look:{...this.look},channels:springs,local:{...this.local},joints:{...this.joints},
        handles:{...this.handles},posture:{...this.posture},player:this.player.clone(),previous:{...this.previous},
        glance:{...this.glance},idleTarget:{...this.idleTarget},pendant:this.pendant && {...this.pendant}
      });
    }
    swingPendant(pose,dt) {
      const pin=[0,0];
      landmark('charm',pose,pin);
      const [x,y]=pin;
      let p=this.pendant;
      if(!p || (!dt && Math.hypot(x-p.x,y-p.y)>.05)) {
        p=this.pendant={x,y,vx:0,vy:0,angle:0,speed:0};
      }
      if(dt>0) {
        // The clasp accelerates with the forearm. Gravity acts in screen space,
        // independently of all shoulder, forearm and torso rotations.
        const filter=1-Math.exp(-15*dt);
        const vx=p.vx+filter*((x-p.x)/dt-p.vx),vy=p.vy+filter*((y-p.y)/dt-p.vy);
        const ax=clamp((vx-p.vx)/dt,-1800,1800),ay=clamp((vy-p.vy)/dt,-1200,1200);
        const count=Math.ceil(dt*120),h=dt/count;
        for(let n=0;n<count;n++) {
          const acceleration=-(1650-ay)*Math.sin(p.angle)/38-ax*Math.cos(p.angle)/38-6.4*p.speed;
          p.speed+=h*acceleration;
          p.angle+=h*p.speed;
          if(Math.abs(p.angle)>.91) {p.angle=Math.sign(p.angle)*.91;p.speed*=.35;}
        }
        Object.assign(p,{x,y,vx,vy});
      }
      pose.charmAnchor=pin;
      pose.charm=p.angle;
    }
    trigger(name) {
      this.player.trigger(name,this.time);
    }
    setIdle(value) { this.idleEnabled=Boolean(value); }
    setIdleAmplitude(value) {
      if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)
        throw new RangeError('Idle amplitude must be between 0 and 1');
      this.idleAmplitude=value;
    }
    setPart(name,value,immediate=false) {
      if (!Object.hasOwn(this.local,name)) return;
      this.local[name]=clamp(value);
      if(this.local[name]>0 && leftPalm.includes(name)) this.setPosture('release',1,immediate);
      if (immediate) this.channels.set('local/'+name,new Spring(this.local[name]));
    }
    setJoint(name,value,immediate=false) {
      if (!Object.hasOwn(this.joints,name)) return;
      this.joints[name]=clamp(value,-1,1);
      if (immediate) this.channels.set('joint/'+name,new Spring(this.joints[name]));
    }
    setHandle(name,x,y) {
      const limits=handles[name];
      if(!limits || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if(x===0 && y===0) delete this.handles[name];
      else this.handles[name]={x:clamp(x,...limits.x),y:clamp(y,...limits.y)};
    }
    setPosture(name,value,immediate=false) {
      if (!Object.hasOwn(this.posture,name)) return;
      if (name==='support' && Number(value)===0) {
        const strength=this.strength,source=new Motion(this.randomState);
        source.strength=source.channels.get('strength').position=strength;
        source.idleEnabled=this.idleEnabled;source.idleAmplitude=this.idleAmplitude;source.captureActive=this.captureActive;
        Object.assign(this,source);
        return;
      }
      this.posture[name]=name==='support'?Math.round(clamp(value,-1,1)):Number(value>=.5);
      if (name==='support' && this.posture.support) {
        this.posture.release=1;
        this.posture.lowerFar=this.posture.lowerNear=1;
      }
      if (name==='lowerNear' && this.posture.lowerNear) this.posture.release=1;
      if (name==='release' && !this.posture.release) {
        this.posture.lowerNear=0;
        for(const key of leftPalm)this.setPart(key,0,immediate);
      }
      if (immediate) for (const [key,v] of Object.entries(this.posture)) {
        this.channels.set('posture/'+key,new Spring(v));
      }
    }
    step(dt) {
      const t=this.time+=dt;
      const follow=(name,target,hz,damping=.88)=>{
        if (!this.channels.has(name)) this.channels.set(name,new Spring());
        return this.channels.get(name).step(target,hz,damping,dt);
      };
      const local={};
      for (const name of controls) local[name]=follow('local/'+name,this.local[name],16);
      const joints={},posture={};
      for (const [key,v] of Object.entries(this.joints)) joints[key]=follow('joint/'+key,v,14);
      for (const [key,v] of Object.entries(this.posture)) {
        const signed=key==='support';
        // Crossing all the way to the other leg first replants the raised
        // shoe. Limit the balance target's lead so that contact transition
        // has time to finish before the opposite foot leaves the floor.
        const current=signed?(this.channels.get('posture/support')?.position||0):0;
        const target=signed?clamp(v,current-.52,current+.52):v;
        posture[key]=clamp(follow('posture/'+key,target,signed?5.7:key==='release'?6.4:8.2,.94),signed?-1:0,1);
      }
      const perf=this.player.at(t);
      if(t>=this.nextIdle) {
        const lean=clamp((this.random()-.5)*2.4,-1,1),turn=(this.random()-.5)*1.1;
        this.idleTarget={waistRoll:lean,waistYaw:turn,chestYaw:-turn*.38,
          waistPitch:(this.random()-.5)*.24,headYaw:-turn*.32,headRoll:-lean*.25,
          clavicleFar:(this.random()-.5)*.60,clavicleNear:(this.random()-.5)*.60,
          shoulderFar:(this.random()-.5)*.36};
        this.nextIdle=t+3.8+this.random()*4.6;
      }
      const amplitude=clamp(follow('idle/amplitude',this.idleAmplitude,2.2,.98));
      const idleWeight=clamp(follow('idle/enabled',this.idleEnabled&&!this.captureActive?1:0,4.5))
        *amplitude*(1-perf.body);
      for(const [key,target] of Object.entries(this.idleTarget)) {
        const offset=follow('idle/'+key,target,1.8-.4*amplitude,.98);
        joints[key]=clamp(joints[key]+offset*idleWeight*(1-Math.abs(joints[key])),-1,1);
      }
      const track=k=>perf[k]||0;
      const spineAxes=['headYaw','headPitch','headRoll','waistYaw','waistPitch','waistRoll','chestYaw'];
      for(const key of spineAxes) joints[key]=clamp(joints[key]*(1-(perf.axisWeights[key]||0))+track(key),-1,1);
      const raise=clamp(track('raise')), nearOffer=clamp(Math.max(local.nearOffer,track('nearOffer')));
      for (const name of ['shoulder','elbow','wrist']){
        joints[name+'Far']*=1-.92*raise;
        joints[name+'Near']*=1-.92*nearOffer;
      }
      posture.release=Math.max(posture.release,clamp(track('release')));
      const head=joints.headYaw+.6*joints.headRoll+.36*joints.headPitch;
      const waist=joints.waistYaw+.6*joints.waistRoll+.34*joints.waistPitch;
      const rate=(value,old)=>dt>0?clamp((value-old)/dt,-3,3):0;
      const velocity=key=>clamp(this.channels.get(key)?.velocity||0,-4,4);
      const turn=.36*rate(head,this.previous.head),twist=.31*rate(waist,this.previous.waist)+.13*velocity('posture/support');
      const releaseSpeed=.25*velocity('posture/release');
      this.previous={head,waist,raise};
      const power=follow('strength',this.strength,9);
      if (t>=this.nextGlance) {
        this.glance={x:(this.random()-.5)*.9,y:(this.random()-.5)*.52};
        this.nextGlance=t+1.6+this.random()*3.0;
      }
      const wink=clamp(track('wink'));
      // A deliberate wink leaves the other eye open through the hold.
      if (wink>.02) this.nextBlink=Math.max(this.nextBlink,t+.58);
      if (t>=this.nextBlink) {
        this.blinkStart=t;
        this.nextBlink=t+(this.random()<.085 ? .38 : 2.9+this.random()*3.8);
      }
      const age=t-this.blinkStart;
      const blink=ramp(0,.075,age)*(1-ramp(.092,.239,age));
      const greet=raise,smile=clamp(track('smile')),wind=track('wind'),lifting=track('lift');
      const stepping=track('stepLift'),fingerBeat=track('curl');
      const gx=clamp(track('gazeX')+(this.look.active?this.look.x:this.glance.x*power)*(1-.82*perf.body),-1,1);
      const gy=clamp(track('gazeY')+(this.look.active?this.look.y:this.glance.y*power)*(1-.82*perf.body),-1,1);
      const lookX=follow('lookX',gx,6.1), lookY=follow('lookY',gy,5.8);
      const breath=Math.sin(1.49*t+.12*Math.sin(.65*t))*power;
      const air=(.68*Math.sin(1.28*t)+.32*Math.sin(2.14*t+.15))*power;
      const fidgetPhase=t%9.8;
      const fidget=ramp(2.1,2.9,fidgetPhase)*(1-ramp(3.25,4.53,fidgetPhase))*power;
      const weight=follow('weight',stepping,6.5,.83);
      const sway=follow('sway',power*(.78*Math.sin(.94*t)+.22*Math.sin(1.55*t))
        +.30*lookX-.34*greet+.32*wind,4.4);
      const neck=follow('neck',.34*sway+.72*lookX+.62*greet-.12*smile-.48*wink+
        .22*Math.sin(1.32*t)*power,6.8);
      const wave=clamp(track('wave'),-1,1);
      const bob=follow('bob',.34*air+.80*wind-.31*neck-.33*turn,6.8,.63);
      const backLock=follow('backLock',.31*air+.76*wind-.26*neck-.27*turn,5.25,.58);
      const plait=follow('plait',.44*air+1.12*wind-.33*sway+.37*neck+.42*turn,5,.64);
      const tail=follow('tail',plait+.26*air+.21*turn,4.4,.58);
      const cloth=follow('cloth',.48*air+1.30*wind-.23*sway+.28*weight+.35*twist-.36*releaseSpeed,4.5,.72);
      const hem=follow('hem',cloth+.15*air,3.9,.64);
      const lift=follow('lift',lifting,6.0,.69);
      const brim=follow('brim',lift-.24*releaseSpeed,4.8,.62);
      const ribbonLeft=follow('cord1',.43*neck-.26*sway+.74*wind+.21*air+.30*turn,6.0,.52);
      const ribbonRight=follow('cord2',.35*neck-.29*sway+.86*wind+.24*air+.23*turn,7.5,.62);
      const earlyCurl=follow('curl1',fingerBeat+.17*fidget,14);
      const lateCurl=follow('curl2',fingerBeat+.36*fidget,7.1,.71);
      const curl=(id,base)=>clamp(local.fingers+local[id]+base,0,1.24);

      const puff=clamp(lift+local.skirt,-.1,1.13);
      const heldWrist=clamp(local.hands*.66+local.handNear);
      const pose={
        phase:t,power,wind,sway,breath,lookX,lookY,neck,wave,weight,stepLoad:track('stepLoad'),
        stepLift:stepping,stepReach:track('stepReach'),heelRise:track('heelRise'),stepTouch:track('stepTouch'),
        performance:perf,joints,handles:this.handles,
        release:posture.release,support:posture.support,jointWaist:clamp(joints.waistYaw+.52*joints.waistRoll+.27*joints.waistPitch+joints.waist,-1,1),
        bob:clamp(bob+clamp(local.hair+local.hairBob),-1.05,1.28),
        backLock:clamp(backLock+clamp(local.hair+local.hairBob),-1.05,1.28),
        plait:clamp(plait+clamp(local.hair+local.hairBraid),-1.0,1.21),
        tail:clamp(tail+clamp(local.hair+local.hairBraid),-1.08,1.30),
        puff, lift, brim:clamp(brim+local.skirt,-.1,1.15),
        drift:cloth+local.drift, hem:hem+local.drift,
        flutter:power*.22*Math.sin(1.57*t)+wind+.76*local.drift,
        handFar:clamp(local.hands+local.handFar+.10*fidget),
        handNear:heldWrist,
        fingerFarA:curl('fingerFarA',earlyCurl),
        fingerFarB:curl('fingerFarB',lateCurl),
        fingerNearA:curl('fingerNearA',.46*earlyCurl),
        fingerNearB:curl('fingerNearB',.51*lateCurl),
        choker:local.choker,
        cordFar:ribbonLeft+.56*local.choker+local.ribbonFar,
        cordNear:ribbonRight-.54*local.choker-local.ribbonNear,
        knee:clamp(stepping),
        toe:clamp(stepping),
        legFar:clamp(local.legs*.60+local.legFar),
        legNear:clamp(local.legs+local.legNear),
        holdX:6.2*heldWrist+6*lift-1.9*wind,
        holdY:-10.4*heldWrist-20*lift-3*wind,
        bag:follow('bag',-.51*sway+.26*wave+.44*wind+.21*air+.25*weight,4.9,.62),
        face:{wink,blink, gazeX:follow('eyeX',gx,32),gazeY:follow('eyeY',gy,32),
          smile,mouthOpen:clamp(Math.max(local.mouthOpen,track('mouth')))}
      };
      // With the cloth released, the resting palm pronates slightly as the
      // forearm settles. Its fingers loosen at a slower phase than the swaying wrist.
      const loose=power*posture.release*(1-perf.body);
      const restTurn=loose*(.10*Math.sin(.83*t)+.07*Math.sin(1.41*t+.6));
      const restOpen=loose*(.09+.065*Math.sin(.71*t-.4))+.14*fidget*posture.release;
      const gesture={raise,wave,open:clamp(track('open')),nearOffer,
        nearOpen:clamp(Math.max(local.nearOpen,track('nearOpen'))+restOpen),
        nearTurn:clamp(track('nearTurn')+local.nearTurn+restTurn,-1,1),handFar:pose.handFar,handNear:pose.handNear,
        fingerFarA:pose.fingerFarA,fingerFarB:pose.fingerFarB,fingerNearA:pose.fingerNearA,
        fingerNearB:pose.fingerNearB,gripLiftX:pose.holdX,gripLiftY:pose.holdY};
      pose.posture=posture;pose.gesture=gesture;
      pose.bones=window.PortraitPosture.prepare(joints,posture,gesture,pose);
      pose.spine=pose.bones.spine;
      this.swingPendant(pose,dt);
      return pose;
    }
  }

  // A fingertip bends increasingly towards its distal joint. The base of each
  // painted digit remains attached to its palm under wrist and elbow rotation.
  const digits={
    fingerFarA:{base:[81,741],tip:[2,749],angle:.22},
    fingerFarB:{base:[12,748],tip:[38,785],angle:-.33},
    fingerNearA:{base:[628,789],tip:[654,850],angle:.17},
    fingerNearB:{base:[653,802],tip:[678,839],angle:-.39}
  };
  function bendFinger(id,x,y,p,out) {
    const f=digits[id];
    const [bx,by]=f.base, tx=f.tip[0]-bx, ty=f.tip[1]-by;
    const dx=x-bx, dy=y-by;
    const u=(dx*tx+dy*ty)/(tx*tx+ty*ty);
    const grip=id==='fingerNearB'?1-ramp(.50,.96,u)*(1-p.release):1;
    const relax=id==='fingerNearB'?.37*p.release:id==='fingerNearA'?-.11*p.release:0;
    const angle=(f.angle*p[id]+relax)*ramp(-.06,.57,u)*grip;
    const sin=Math.sin(angle),cos=Math.cos(angle);
    out[0]=bx+dx*cos-dy*sin;
    out[1]=by+dx*sin+dy*cos;
  }
  const childPoint=new Float64Array(2);
  function breathing(x,y,p,out,i) {
    const chest=1-ramp(518,806,y);
    out[i]+=(1.15*p.sway+(x-410)*.0038*p.breath)*chest;
    out[i+1]-=3.4*p.breath*chest;
  }
  const anchorBind={hands:[79,739,'handFar'],grip:[644,816,'handNear'],charm:[135,735,'handFar']};
  function landmark(name,p,out) {
    const ref=anchorBind[name];
    if (!ref) return false;
    const [x,y,id]=ref;
    window.PortraitArms.anchor(name,p.bones.arms,out);
    // Sample breathing at the palm binding, as in the regular mesh pass.
    window.PortraitSpine.apply({id},x,y,p.spine,out,0);
    breathing(x,y,p,out,0);
    return true;
  }
  // Source drawing axes: shoulder (424,492), elbow (149,795), wrist (138,537).
  // Fit the length of each painted link to FK, retaining the transverse scale
  // of the original line-work. The curved elbow joins both coordinate frames.
  const greetUpper=[0,0],greetLower=[0,0],upperBind=[0,0],lowerBind=[0,0];
  function greetingLink(x,y,bx,by,len,ux,uy,vx,vy,girth,px,py,out) {
    const along=((x-149)*bx+(y-795)*by)*len;
    const cross=(-(x-149)*by+(y-795)*bx)*girth;
    out[0]=px+ux*along+vx*cross;out[1]=py+uy*along+vy*cross;
  }
  function greetingVertex(kind,x,y,p,out,i,elbow=0) {
    const a=p.bones.arms.far;
    const ux=275/409.187,uy=-303/409.187,fx=-11/258.234,fy=-258/258.234;
    // Upper link is measured from elbow towards shoulder; forearm towards wrist.
    const upper=(dx,dy,px,py,dest,scale=1)=>greetingLink(x,y,ux,uy,a.l1*scale/409.187,dx,dy,-dy,dx,.56,px,py,dest);
    const lower=(dx,dy,px,py,dest,scale=1)=>greetingLink(x,y,fx,fy,a.l2*scale/258.234,dx,dy,-dy,dx,.53,px,py,dest);
    upper(-a.worldUX,-a.worldUY,a.elbowX,a.elbowY,greetUpper,a.upperProjection);
    lower(a.worldVX,a.worldVY,a.elbowX,a.elbowY,greetLower,a.projection);
    upper(-a.ux,-a.uy,a.cx,a.cy,upperBind);
    lower(a.vx,a.vy,a.cx,a.cy,lowerBind);
    const humerus=kind==='sleeve'?1:ramp(157,220,x)*ramp(643,701,y);
    out[i]=greetLower[0]+(greetUpper[0]-greetLower[0])*humerus;
    out[i+1]=greetLower[1]+(greetUpper[1]-greetLower[1])*humerus;
    let bx=lowerBind[0]+(upperBind[0]-lowerBind[0])*humerus;
    let by=lowerBind[1]+(upperBind[1]-lowerBind[1])*humerus;
    if(elbow>0) {
      // The two painted elbow rims surround a single joint. Their inner turn
      // shares the affine triangle of shoulder, elbow and wrist; blending two
      // different link frames there can reverse the tiny innermost UV cell.
      const det=275*(-258)-(-303)*(-11);
      const dx=x-149,dy=y-795,upper=(-258*dx+11*dy)/det,lower=(275*dy+303*dx)/det;
      const U=upper*a.l1,L=lower*a.l2;
      out[i]+=(a.elbowX-U*a.upperProjection*a.worldUX+L*a.projection*a.worldVX-out[i])*elbow;
      out[i+1]+=(a.elbowY-U*a.upperProjection*a.worldUY+L*a.projection*a.worldVY-out[i+1])*elbow;
      bx+=(a.cx-U*a.ux+L*a.vx-bx)*elbow;
      by+=(a.cy-U*a.uy+L*a.vy-by)*elbow;
    }
    window.PortraitSpine.apply({id:'armFar'},bx,by,p.spine,out,i);
    breathing(bx,by,p,out,i);
  }
  const liftedSleeveUV=[0,0],liftedSleeveWorld=[0,0];
  function greetingWeight(p) {return ramp(.30,.86,p.bones.arms.far.raise);}
  function greetingArmWeight(p) {
    // A greeting can be interrupted while manual elbow/shoulder inputs still
    // apply. Only expose the folded-elbow painting at a matching flexion.
    const arm=p.bones.arms.far;
    return greetingWeight(p)*ramp(1.02,1.96,Math.abs(arm.v-arm.u));
  }
  const greetOriginal=[0,0],greetPosed=[0,0],originalArm={id:'armFar'};
  function greetingStrip(part,x,y,p,out,i) {
    const across=(x-10)/(part.width-20),t=(y-4)/16,rows=part.armStrip;
    // Texture gutters contain no arm. Extending the full squared elbow curve
    // into them can flip a boundary triangle on the coarser Canvas grid.
    const u=clamp(across,0,1)+(across-clamp(across,0,1))*.04;
    const j=clamp(Math.floor(t),0,rows.length-2),v=t-j,r=rows[j],s=rows[j+1];
    const at=k=>{
      const left=r[k]+(s[k]-r[k])*v,right=r[k+2]+(s[k+2]-r[k+2])*v;
      return left+(right-left)*u;
    };
    const weight=greetingArmWeight(p);
    if(weight<1)deform(originalArm,at(4),at(5),p,greetOriginal,0);
    if(weight>0){
      const elbow=ramp(6,10,t)*(1-ramp(15,19,t));
      greetingVertex('arm',at(0),at(1),p,greetPosed,0,elbow);
    }
    if(weight===0){out[i]=greetOriginal[0];out[i+1]=greetOriginal[1];}
    else if(weight===1){out[i]=greetPosed[0];out[i+1]=greetPosed[1];}
    else {
      out[i]=greetOriginal[0]+(greetPosed[0]-greetOriginal[0])*weight;
      out[i+1]=greetOriginal[1]+(greetPosed[1]-greetOriginal[1])*weight;
    }
  }
  const shoulderTorso={id:'bodice'};
  const deltoidOutline=[[289,394],[293,379],[297,361],[301,350],[307,340],[314,334],[321,331],[330,330],[339,329]];
  function raisedShoulder(x,y,arm) {
    const border=352-19.5*ramp(326,399,y)+8*ramp(410,451,y);
    const bind=.28+.72*ramp(329,361,y);
    // Past horizontal the hidden half of this deltoid revolves with its
    // cap. Spread the rotation across the acromion as it clears the braid.
    const overhead=arm.braidedSide?ramp(1.35,2,arm.du):0;
    const lift=bind+overhead*(.46+.54*ramp(325,365,y)-bind);
    const t=(1-ramp(border-53,border+4,x))*lift;
    const dx=x-arm.sx,dy=y-arm.sy,a=arm.du*t,c=Math.cos(a),s=Math.sin(a);
    const loss=(1-arm.upperProjection)*(dx*arm.ux+dy*arm.uy)*t;
    return [arm.sx+c*dx-s*dy-loss*arm.worldUX,arm.sy+s*dx+c*dy-loss*arm.worldUY];
  }
  function shoulderContour(arm) {
    // Round the painted outer deltoid into the clavicle with a tangent
    // continuous curve. At overhead angles a simple skin-weight gradient
    // folds the small inked edge back on itself above the shoulder joint.
    const src=deltoidOutline,d=[0],a=raisedShoulder(...src[0],arm),b=raisedShoulder(...src.at(-1),arm);
    for(let k=1;k<src.length;k++)d.push(d[k-1]+Math.hypot(src[k][0]-src[k-1][0],src[k][1]-src[k-1][1]));
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const crown=arm.braidedSide?.10*len*(1-ramp(1.55,2.2,arm.du)):0;
    const c1=[a[0]-.36*len*arm.worldUX,a[1]-.36*len*arm.worldUY-crown];
    const c2=[b[0]-.31*len,b[1]+.03*len-crown];
    return src.map(([x,y],k)=>{
      const t=d[k]/d.at(-1),q=1-t,point=raisedShoulder(x,y,arm);
      return [x,y,...point.map((v,i)=>q*q*q*a[i]+3*q*q*t*c1[i]+3*q*t*t*c2[i]+t*t*t*b[i]-v)];
    });
  }
  function shoulderSkin(part,restX,restY,p,out,i) {
    // The outer deltoid moves with the humerus, while the strap and base
    // of the axillary fold lie on the thorax. Both ends use the very same
    // FK and torso projection as their neighbours, in either chest view.
    const near=part.shoulderSkin==='near';
    const x=near?845-restX:restX,y=near?restY-2:restY;
    const side=near?p.bones.arms.near:p.bones.arms.far;
    // Use the same painted axillary fold in its registered shoulder frame.
    // The two humeri have distinct bind directions and projected lengths.
    const arm=near?(side.reflectedCap??={sx:845-side.sx,sy:side.sy-2,du:-side.du,raise:0,braidedSide:true,
      ux:-side.ux,uy:side.uy,worldUX:-side.worldUX,worldUY:side.worldUY,upperProjection:side.upperProjection}):side;
    const border=352-19.5*ramp(326,399,y)+8*ramp(410,451,y);
    const t=(1-ramp(border-53,border+4,x))*(.28+.72*ramp(329,361,y));
    const a=clamp(arm.du,-.37,.82);
    const ux=x-arm.sx,uy=y-arm.sy,c=Math.cos(a),sn=Math.sin(a);
    const dx=(c-1)*ux-sn*uy,dy=sn*ux+(c-1)*uy;
    // Across the ribs the deltoid compresses against the chest instead of
    // travelling through it. Project the resulting skin with one rib surface,
    // so turning the torso never shears two independently projected edges.
    let sx=x+(dx>0?12*Math.tanh(dx/12):dx)*t;
    // Near the lowered position the axillary skin closes against the ribs
    // before the cuff settles. Its fold rolls down under the shirring and
    // unfolds as the upper arm lifts away, keeping the strap's chest edge fixed.
    const lift=arm.raise,closing=ramp(.006,.12,lift)*(1-ramp(.16,.49,lift));
    const fold=ramp(301,317,x)*(1-ramp(320,336,x))*ramp(376,405,y);
    let sy=y+17*Math.tanh(dy/17)*t+11*closing*fold;
    const exposure=(near?1:(p.gesture?.capture?.farUpper?.weight||0))*ramp(.48,.96,arm.du);
    if(exposure){
      // Beyond the illustrated greeting the humerus clears the axilla.
      // Carry the outer skin all the way to the raised sleeve, while the
      // chest-side fold stays on the ribs instead of leaving a pointed flap.
        const raised=raisedShoulder(x,y,arm);
        const rail=arm.raisedContour??=shoulderContour(arm);
        let nearest=42*42,ox=0,oy=0;
        for(let k=1;k<rail.length;k++){
          const l=rail[k-1],r=rail[k],dx=r[0]-l[0],dy=r[1]-l[1];
          const at=clamp(((x-l[0])*dx+(y-l[1])*dy)/(dx*dx+dy*dy));
          const dist=(x-l[0]-dx*at)**2+(y-l[1]-dy*at)**2;
          if(dist>=nearest)continue;
          nearest=dist;ox=l[2]+at*(r[2]-l[2]);oy=l[3]+at*(r[3]-l[3]);
        }
        const inside=1-ramp(2,42,Math.sqrt(nearest));
        sx+=(raised[0]+ox*inside-sx)*exposure;
        sy+=(raised[1]+oy*inside-sy)*exposure;
    }
    if(near){sx=845-sx;sy+=2;}
    out[i]=sx;out[i+1]=sy;
    window.PortraitSpine.apply(shoulderTorso,sx,sy,p.spine,out,i);
    breathing(restX,restY,p,out,i);
  }
  function deform(part,x,y,p,out,i) {
    if(part.shoulderSkin){shoulderSkin(part,x,y,p,out,i);return;}
    if(part.armStrip){greetingStrip(part,x,y,p,out,i);return;}
    if(part.greeting) {greetingVertex(part.greeting,x,y,p,out,i);return;}
    part=part.parentArt||part;
    const id=part.id;
    if (id==='wristCharm') {
      const charmBase=p.charmAnchor,a=-p.charm;
      const c=Math.cos(a),s=Math.sin(a),u=x-135,v=y-735;
      out[i]=charmBase[0]+c*u-s*v;
      out[i+1]=charmBase[1]+s*u+c*v;
      return;
    }
    let dx=0,dy=0;

    if (id==='head'||id==='bobFar'||id==='bobNear'||id==='braid'||id==='braidTip') {
      if (id==='head') {
        const fringe=ramp(75,149,y)*(1-ramp(159,176,y))*ramp(337,377,x)*(1-ramp(476,521,x));
        dx+=2.85*p.bob*fringe;
        dy-=.95*Math.abs(p.bob)*fringe;
      }
      const braid=id==='braid'||id==='braidTip';
      if (id==='bobFar'||id==='bobNear'||braid) {
        const far=id==='bobFar';
        const reach=ramp(143,305,braid?Math.min(y,283):y);
        const bend=far?p.bob:p.backLock;
        dx+=reach*(far?12.8:9.0)*bend;
        dy-=reach*(far?3.1:2.0)*Math.abs(bend);
      }
      if (braid) {
        const upper=ramp(277,419,y), lower=ramp(418,603,y);
        dx+=9.2*p.plait*upper+(10.6*p.plait+17.1*p.tail)*lower;
        dy-=2.3*Math.abs(p.plait)*upper+(2.1*Math.abs(p.plait)+4.5*Math.abs(p.tail))*lower;
        dx+=lower*lower*.15*(x-496)*p.tail;
        dy-=lower*lower*(1-ramp(479,509,x))*2.4*Math.abs(p.tail);
      }
    }

    if (id==='choker'||id==='ribbonFar'||id==='ribbonNear') {
      // The band moves a little with the neck. Both freely hanging cords share
      // that attachment but have different stiffness, length and release times.
      const angle=.012*p.neck+.052*p.choker;
      const nx=x-420, ny=y-311;
      dx-=Math.sin(angle)*ny;
      dy+=Math.sin(angle)*nx-.9*p.choker;
      if (id!=='choker') {
        const bend=ramp(318,370,y);
        const swing=id==='ribbonFar'?p.cordFar:p.cordNear;
        dx+=bend*(id==='ribbonFar'?15.2:13.2)*swing;
        dy-=bend*2.9*Math.abs(swing);
      }
    }

    if (digits[id]) {
      bendFinger(id,x,y,p,childPoint);
      dx+=childPoint[0]-x;dy+=childPoint[1]-y;
    }

    if (id==='skirt') {
      const drop=ramp(545,1164,y);
      const hem=ramp(910,1182,y);
      // Loft changes width and raises pleats. Wind primarily carries folds along
      // the hem. The held patch is pinned to the same displacement as the grip.
      const pleat=Math.sin((x-68)*.019-1.95*p.phase);
      const spread=(x-354)*(.099*p.puff+.047*p.brim*hem)*drop;
      const lateral=drop*(15*p.drift+13.8*p.hem*hem);
      const bell=drop*(27*p.puff+22*p.brim*hem)+hem*(7+5*Math.sin(x*.015))*p.puff;
      const flutter=(3.5+4.8*hem)*p.flutter*pleat*drop;
      const pin=(1-p.release)*(1-ramp(33,179,Math.hypot((x-644)*.93,(y-823)*1.13)));
      if (p.release) {
        window.PortraitCloth.drop(x,y,childPoint,0);
        dx+=childPoint[0]*p.release;
        dy+=childPoint[1]*p.release;
      }
      dx+=(spread+lateral)*(1-pin);
      dy+=(-bell+flutter+drop*(x-380)*.012*p.drift)*(1-pin);
    }
    if (id.startsWith('sleeve')) {
      const far=id.startsWith('sleeveFar');
      const drop=ramp(406,far?544:560,y);
      dx+=drop*(2.5*p.wind+.5*p.sway+(far?-1.6*p.wave:1.0*p.lift));
      dy+=drop*(.8*p.breath+(far?-1.7*p.wave:-1.4*p.lift));
    }
    if (id==='bag'||id==='bagRearStrap') {
      const reach=ramp(325,727,y);
      dx+=8.8*p.bag*reach*reach;
      dy-=2.2*Math.abs(p.bag)*reach;
    }
    out[i]=x+dx;
    out[i+1]=y+dy;
    if(id==='farCuff'||id==='farWaveCuff') {
      window.PortraitArms.apply(part,x,y,p.bones.arms,out,i);
      window.PortraitSpine.apply({id:'handFar'},135,735,p.spine,out,i);
      breathing(135,735,p,out,i);
      return;
    }
    window.PortraitPosture.apply(part,x,y,p.bones,out,i);
    breathing(x,y,p,out,i);
    if((id==='sleeveFar'||id==='sleeveFarInner')&&window.PortraitGarment?.sleevePoint) {
      const w=greetingWeight(p);
      if(w>0) {
        window.PortraitGarment.sleevePoint(x,y,liftedSleeveUV);
        greetingVertex('sleeve',liftedSleeveUV[0],liftedSleeveUV[1],p,liftedSleeveWorld,0);
        out[i]+=(liftedSleeveWorld[0]-out[i])*w;
        out[i+1]+=(liftedSleeveWorld[1]-out[i+1])*w;
      }
    }
  }

  function opacity(id,p) {
    if(id==='nape')return ramp(.2,3,Math.abs(p.spine.angles.faceYaw)+Math.abs(p.spine.angles.facePitch));
    const greeting=greetingWeight(p),armWeight=greetingArmWeight(p),useArm=armWeight>0;
    if(id==='axillaFar')return 1;
    if(id==='greetSleeve')return Number(greeting>=.995);
    if(id==='sleeveFar'||id==='sleeveFarInner')return Number(greeting<.995);
    if(id==='greetArm')return armWeight;
    if(id==='greetArmBase')return Number(useArm&&armWeight<1);
    // Between the poses the humerus belongs inside the cuff. Only the distal
    // forearm can cross the cloth. The full illustrated silhouette returns
    // to its exact original front layer as the native sleeve takes over.
    if(id==='greetArmPeak')return armWeight*ramp(.976,1,armWeight);
    if(id==='greetArmFront')return armWeight*(1-ramp(.976,1,armWeight));
    if(id==='greetArmBaseFront')return Number(useArm&&armWeight<1);
    if(id==='greetShoulder')return Number(useArm);
    if(id==='greetHumerus')return useArm?1-ramp(.77,1,armWeight):0;
    if(id==='armFar')return Number(!useArm);
    if(id==='forearmFarFront'||id==='forearmNearFront'){
      // An acutely flexed elbow brings the forearm in front of the cuff.
      // Feather the pass between elbow and bracelet in the original arm UVs.
      const arm=id==='forearmFarFront'?p.bones.arms.far:p.bones.arms.near;
      const camera=p.gesture?.capture?.[arm.far?'farLower':'nearLower'];
      const front=camera?1-camera.weight*(1-ramp(-.24,.14,camera.depth)):1;
      return ramp(1.53,2.17,Math.abs(arm.v-arm.u))*front*(arm.far?Number(!useArm):1);
    }
    return window.PortraitArms.opacity(id,p.bones.arms);
  }
  function withFaceTracking(base,capture) {
    if(!capture || !capture.weight)return base;
    const w=clamp(capture.weight),mix=(a,b)=>a+(b-a)*w;
    const joints={...base.joints};
    for(const key of ['headYaw','headPitch','headRoll']) {
      // Camera head angles are absolute. Discount the portion already carried
      // by a separately tracked torso so a whole-body turn is counted once.
      const carrier=base.cameraTorso?.[key]||0;
      joints[key]=mix(joints[key],clamp(capture[key]-carrier,-1,1));
    }
    for(const key of ['head','neck'])joints[key]*=1-w;
    const f=base.face;
    const face={...f,leftClosed:mix(1-(1-f.wink)*(1-f.blink),capture.leftClosed),
      rightClosed:mix(f.blink,capture.rightClosed),mouthOpen:mix(f.mouthOpen,capture.mouthOpen)};
    // Use the normal signed head keys, neck attachment and spine solver.
    // Body and gesture timelines continue independently under the live take.
    const arms=base.bones.arms;
    const spine=window.PortraitSpine.prepare(joints,base,{...base,arms,raise:arms.raise,
      lookX:base.lookX*(1-w),lookY:base.lookY*(1-w),neck:base.neck*(1-w)});
    const live={...base,joints,face,spine,bones:{...base.bones,spine},charmAnchor:[0,0]};
    landmark('charm',live,live.charmAnchor);
    return live;
  }
  function withBodyTracking(base,capture) {
    if(!capture)return base;
    const {torso,lean,farUpper,nearUpper}=capture;
    const fw=farUpper?.weight||0,nw=nearUpper?.weight||0;
    const mix=(a,b,w)=>a+(b-a)*w;
    const joints={...base.joints},posture={...base.posture},gesture={...base.gesture,capture};
    if(torso){
      joints.waistYaw=mix(joints.waistYaw,.60*torso.yaw,torso.weight);
      joints.chestYaw=mix(joints.chestYaw,.82*torso.yaw,torso.weight);
      joints.waistRoll=mix(joints.waistRoll,.94*torso.roll,torso.weight);
      joints.waist*=1-torso.weight;
    }
    if(lean)joints.waistPitch=mix(joints.waistPitch,.72*lean.pitch,lean.weight);
    if(nw) {
      // Open the held skirt before the right wrist travels. Both materials
      // remain attached to the very same solved fingertip during release.
      posture.release=mix(posture.release,1,ramp(0,.58,nw));
      posture.lowerNear=mix(posture.lowerNear,1,nw);
      joints.clavicleNear=mix(joints.clavicleNear,.35*ramp(40,100,nearUpper.lift),nw);
    }
    if(fw){
      posture.lowerFar=mix(posture.lowerFar,1,fw);
      // Retain the lifted sleeve and palm only for the illustrated, folded
      // greeting. A straight lateral reach uses the singleskin arm and cuff.
      const elbow=capture.farLower,matching=elbow?ramp(72,128,elbow.bend)*ramp(12,40,farUpper.lift)
        *(1-ramp(66,85,farUpper.lift))*elbow.weight:0;
      gesture.raise=mix(gesture.raise,matching,fw);
      joints.clavicleFar=mix(joints.clavicleFar,.35*ramp(40,100,farUpper.lift),fw);
    }
    const bones=window.PortraitPosture.prepare(joints,posture,gesture,base);
    const spine=bones.spine,old=base.spine.angles,now=spine.angles;
    const degrees=window.PortraitSpine.manualDegrees;
    const cameraTorso={headYaw:(now.waistYaw+now.chestJoint-old.waistYaw-old.chestJoint)/degrees.headYaw,
      headPitch:(now.waistPitch-old.waistPitch)/degrees.headPitch,
      headRoll:(now.waistRoll-old.waistRoll)/degrees.headRoll};
    const live={...base,joints,posture,gesture,bones,spine,cameraTorso,release:posture.release,
      jointWaist:clamp(joints.waistYaw+.52*joints.waistRoll+.27*joints.waistPitch+joints.waist,-1,1),charmAnchor:[0,0]};
    landmark('charm',live,live.charmAnchor);
    return live;
  }
  window.PortraitRig={Motion,handles,deform,landmark,opacity,greetingWeight,withFaceTracking,withBodyTracking,clips:window.PortraitActions.clips,views,layers:window.PortraitPosture.layers,gazeOrigin:{x:421,y:188}};
})();
