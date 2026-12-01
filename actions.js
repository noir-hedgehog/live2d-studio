// Times are seconds. Joint tracks are fractions of the corresponding manual range.
(() => {
  'use strict';
  const clips = {};
  function clip(name, duration, body, tracks) {
    const keyed = {};
    for (const [channel, values] of Object.entries(tracks)) {
      const keys = [[0, 0]];
      for (let i=0; i<values.length; i+=2) keys.push([values[i],values[i+1]]);
      keys.push([duration,0]);
      keyed[channel]=keys;
    }
    clips[name]={duration,body,tracks:keyed};
  }
  // A row is a drawn acting pose on a 24 fps exposure sheet. Only channels
  // keyed on that row change tangent; e.g. fingers can follow a moving elbow.
  const fps=24;
  function poses(name,endFrame,rows) {
    const tracks={};
    const markers=[{frame:0,label:'起始'}];
    for(const [frame,label,pose] of rows) {
      if(label) markers.push({frame,label});
      for(const [channel,value] of Object.entries(pose)) {
        (tracks[channel]??=[]).push(frame/fps,value);
      }
    }
    clip(name,endFrame/fps,true,tracks);
    clips[name].markers=[...markers,{frame:endFrame,label:'归位'}];
  }
  poses('hello',75,[
    [4,'看向来人',{gazeX:-.46,raise:0,open:0,headRoll:.06,waistRoll:-.04}],
    [10,null,{raise:.14,headYaw:-.18,waistYaw:-.08,waistRoll:.01,headPitch:.08,smile:.19,curl:.22}],
    [16,'抬肘',{raise:.60,open:.28,headRoll:-.32,headYaw:-.11,waistYaw:-.24,waistRoll:.11,gazeX:.03,mouth:.10}],
    [23,null,{raise:.96,open:.89,wave:.21,smile:.72,mouth:.48,headPitch:.06,curl:.04}],
    [30,'举手致意',{raise:1,open:1,wave:-.38,headRoll:-.95,waistRoll:.20,waistYaw:-.34,headYaw:.24,gazeX:.09,mouth:.56}],
    [37,null,{raise:.98,wave:.71,open:.92,mouth:.28,headRoll:-.92,smile:.87}],
    [44,'回摆',{raise:.99,wave:-.49,open:.98,headPitch:.09,curl:.04}],
    [50,null,{wave:.20,raise:.95,headRoll:-.77,waistYaw:-.29,mouth:.13}],
    [55,null,{wave:0,raise:.81,open:.80,gazeX:.12,smile:.70}],
    [62,'收手',{raise:.39,open:.42,headRoll:-.35,waistRoll:.08,waistYaw:-.12,curl:.23}],
    [70,null,{raise:.045,headRoll:-.04,smile:.24,curl:.08}]
  ]);
  poses('nearOffer',86,[
    [4,'松指',{release:.19,nearOffer:0,nearOpen:.035,nearTurn:0,gazeX:.20}],
    [11,null,{release:.92,nearOffer:.035,nearOpen:.12,gazeX:.52,gazeY:.30,headYaw:.13}],
    [17,'屈肘',{release:1,nearOffer:.24,nearOpen:.15,nearTurn:.055,headPitch:.18,waistYaw:.10,waistRoll:-.035}],
    [26,null,{nearOffer:.62,nearTurn:.32,nearOpen:.39,headYaw:.26,waistYaw:.23,gazeY:.46,smile:.29}],
    [37,'掌心翻开',{nearOffer:.95,nearTurn:.86,nearOpen:.87,headRoll:.15,headPitch:.06,gazeX:.18}],
    [45,'递掌停留',{nearOffer:1,nearOpen:1,nearTurn:1,waistYaw:.27,waistRoll:-.09,headYaw:.09,gazeX:-.07,gazeY:-.05,smile:.58}],
    [54,null,{nearOffer:.99,nearOpen:.97,nearTurn:.99,headRoll:.12,smile:.60}],
    [65,'收腕',{nearOffer:.68,nearOpen:.53,nearTurn:.54,headYaw:.15,waistYaw:.17}],
    [75,null,{nearOffer:.16,nearOpen:.18,nearTurn:.08,release:1,gazeX:.09}],
    [80,'回到裙边',{nearOffer:0,nearOpen:.04,nearTurn:0,release:.83}]
  ]);
  clip('nod',1.68,true,{headPitch:[.19,-.14,.53,.86,.71,.87,1.03,-.13,1.25,.04],
    waistPitch:[.29,-.03,.66,.13,.82,.14,1.21,-.015],gazeY:[.15,-.11,.43,.37,.80,.32,1.15,0]});
  clip('bow',2.84,true,{headPitch:[.29,.20,.76,.57,1.24,.53,1.65,.40,2.21,-.12],
    waistPitch:[.23,.04,.76,.57,1.07,1,1.43,1,1.86,.63,2.28,-.06],
    gazeY:[.22,.34,.79,.78,1.47,.76,1.99,.04],smile:[.42,.29,1.64,.34,2.31,.15]});
  clip('lookAround',3.85,true,{gazeX:[.22,-.90,.82,-.84,1.12,-.63,1.47,.93,2.30,.88,2.87,.19,3.25,-.04],
    headYaw:[.27,-.16,.68,-.83,1.16,-.80,1.55,-.13,1.99,.90,2.61,.88,3.20,.15],
    chestYaw:[.32,-.08,.81,-.56,1.18,-.55,1.73,0,2.18,.64,2.68,.60,3.24,.05],
    waistYaw:[.48,-.04,.93,-.28,1.28,-.27,1.91,.01,2.38,.33,2.76,.30,3.39,.035],
    headRoll:[.74,-.10,1.32,-.10,2.22,.13,2.80,.10],gazeY:[.40,-.13,1.16,-.08,2.14,.10]});
  clip('turn',3.18,true,{gazeX:[.24,.95,.86,.85,1.27,.54,2.02,.44,2.57,-.13],
    headYaw:[.31,.28,.83,.93,1.35,.95,2.09,.85,2.72,.10],waistYaw:[.42,.06,.96,.70,1.39,.93,2.11,.86,2.78,.12],
    headRoll:[.90,-.16,1.84,-.15],waistRoll:[1.04,.12,1.98,.13],headPitch:[.86,-.14,1.98,-.12],
    smile:[.74,.22,1.42,.60,2.16,.48]});
  poses('step',76,[
    [5,'准备',{stepLoad:.08,stepReach:0,stepLift:0,heelRise:0,gazeY:.15}],
    [14,'移重心',{stepLoad:.89,waistRoll:.07,headRoll:-.09,heelRise:.04,gazeY:.23}],
    [19,'提踵',{stepLoad:1,heelRise:.72,stepLift:0,stepReach:0,stepTouch:0}],
    [25,null,{stepLift:.72,stepReach:.26,heelRise:.91,headPitch:.12}],
    [33,'伸脚',{stepLift:.47,stepReach:.90,heelRise:.78}],
    [39,'脚尖触地',{stepLift:0,stepTouch:1,stepReach:1,heelRise:.62,headRoll:-.07,gazeY:.12}],
    [47,null,{stepLoad:1,stepLift:0,stepTouch:1,stepReach:1,heelRise:.62,headPitch:.04}],
    [52,null,{stepTouch:0,stepLift:.52,stepReach:.84,heelRise:.78}],
    [59,'收脚',{stepLift:.49,stepReach:.29,heelRise:.72,waistRoll:.05}],
    [66,'脚掌落稳',{stepReach:0,stepLift:0,heelRise:0,stepLoad:.94}],
    [72,null,{stepLoad:.28,gazeY:.01}]
  ]);
  clip('smile',2.53,false,{smile:[.45,.80,.81,1,1.65,.93],mouth:[.62,.16,1.13,.25,1.73,.17]});
  clip('wink',1.19,false,{wink:[.095,.04,.235,1,.66,1,.88,.16],smile:[.31,.34,.70,.40]});
  clip('mouth',1.95,false,{mouth:[.19,.34,.48,.92,.79,.76,1.07,.39,1.38,.70,1.65,.32]});
  clip('breeze',4.48,false,{wind:[.45,.22,1.16,1,1.62,.75,2.12,.91,3.12,.32],headRoll:[1.28,-.17,2.04,-.13,3.23,-.045]});
  clip('skirt',3.75,false,{lift:[.26,-.075,.90,.70,1.34,1,1.84,.93,2.38,.65,3.17,.08]});
  clip('fingers',2.23,false,{curl:[.35,.68,.68,1,.94,.27,1.28,.81,1.73,.19],
    nearOpen:[.39,.23,.77,.51,1.01,.14,1.44,.45,1.85,.10],nearTurn:[.76,.16,1.49,.11]});
  function smooth(t) {return t*t*(3-2*t);}
  const phaseMarks={
    nod:[[5,'抬眼'],[15,'点头'],[26,'回弹']],bow:[[7,'低头'],[25,'欠身'],[44,'起身']],
    lookAround:[[5,'目光先行'],[21,'看向左侧'],[51,'看向右侧']],turn:[[7,'回眸'],[32,'转体'],[64,'转回']],
    smile:[[11,'提起嘴角'],[26,'微微张口']],wink:[[6,'闭眼'],[17,'睁眼']],mouth:[[12,'张口'],[25,'收口'],[33,'再开口']],
    breeze:[[11,'起风'],[28,'迎风'],[75,'风息']],skirt:[[6,'蓄势'],[32,'裙摆扬起'],[60,'回落']],
    fingers:[[15,'屈指'],[23,'松开'],[32,'再屈指']]
  };
  for(const [name,marks] of Object.entries(phaseMarks)) {
    clips[name].markers=[{frame:0,label:'起始'},...marks.map(([frame,label])=>({frame,label})),
      {frame:Math.round(clips[name].duration*fps),label:'归位'}];
  }
  // Monotone Hermite curves retain velocity through a passing pose and come
  // to rest on holds and reversals. Tangents use the actual exposure spacing.
  for(const c of Object.values(clips)) for(const keys of Object.values(c.tracks)) {
    for(let i=0;i<keys.length;i++) {
      let slope=0;
      if(i>0 && i+1<keys.length) {
        const [a,x]=keys[i-1],[b,y]=keys[i],[d,z]=keys[i+1];
        const h=b-a,k=d-b,back=(y-x)/h,front=(z-y)/k;
        if(back*front>0) slope=3*(h+k)/((2*k+h)/back+(k+2*h)/front);
      }
      keys[i][2]=slope;
    }
  }
  function sample(keys,t) {
    for(let i=1;i<keys.length;i++) {
      const [b,y,dy]=keys[i],[a,x,dx]=keys[i-1];
      if(t<=b) {
        const h=b-a,u=Math.max(0,(t-a)/h),v=1-u;
        return x*v*v*(1+2*u)+y*u*u*(3-2*u)+h*(dx*u*v*v-dy*v*u*u);
      }
    }
    return 0;
  }
  class Player {
    constructor(){this.active=new Map();this.repeats=new Set();}
    clone() {
      const copy=new Player();
      copy.active=new Map([...this.active].map(([key,value])=>[key,{...value}]));
      copy.repeats=new Set(this.repeats);
      return copy;
    }
    trigger(name,t) {
      if(!clips[name]) return;
      const same=this.active.get(name);
      if(same && same.fade===null){this.repeats.add(name);return;}
      if(clips[name].body) for(const [other,entry] of this.active) {
        if(clips[other].body && entry.fade===null){entry.fade=t;this.repeats.delete(other);}
      }
      this.active.set(name,{start:t,fade:null});
    }
    at(t) {
      const result={body:0,axisWeights:{}};
      for(const [name,entry] of this.active) {
        const c=clips[name];
        let age=t-entry.start;
        const fade=entry.fade===null?1:1-smooth(Math.min(1,(t-entry.fade)/.32));
        if(age>=c.duration || fade<=0){
          if(this.repeats.delete(name) && fade>0){entry.start=t;age=0;}
          else{this.active.delete(name);continue;}
        }
        if(c.body) result.body=Math.min(1,result.body+fade*Math.min(1,age/.30,(c.duration-age)/.41));
        for(const [key,keys] of Object.entries(c.tracks)) {
          result[key]=(result[key]||0)+fade*sample(keys,age);
          if(c.body) result.axisWeights[key]=Math.min(1,(result.axisWeights[key]||0)+fade*Math.min(1,age/.30,(c.duration-age)/.41));
        }
      }
      return result;
    }
  }
  window.PortraitActions={clips,Player,fps};
})();
