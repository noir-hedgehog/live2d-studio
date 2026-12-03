(() => {
  'use strict';
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const presets={
    neutral:{smile:0,mouthOpen:0,leftClosed:0,rightClosed:0},
    smile:{smile:.65},
    happy:{smile:.92,mouthOpen:.23},
    surprised:{smile:0,mouthOpen:.68,mouthRound:.85},
    sleepy:{smile:.08,leftClosed:.65,rightClosed:.65},
    wink:{smile:.36,leftClosed:1,rightClosed:0}
  };
  const limits={smile:[0,1],mouthOpen:[0,1],mouthRound:[0,1],mouthWidth:[-1,1],
    leftClosed:[0,1],rightClosed:[0,1],gazeX:[-1,1],gazeY:[-1,1]};
  function finite(value,lo,hi,label) {
    if(typeof value!=='number'||!Number.isFinite(value)||value<lo||value>hi)
      throw new RangeError(label+' must be between '+lo+' and '+hi);
    return value;
  }
  class LiveFace {
    constructor() { this.channels=new Map();this.last=null;this.expression=null;this.speech=null;this.audioWeight=0; }
    setExpression(name,options={}) {
      const {weight=1,duration=0,parameters={}}=options;
      if(!Object.hasOwn(presets,name))throw new RangeError('Unknown expression: '+name);
      finite(weight,0,1,'weight');finite(duration,0,3600,'duration');
      if(!parameters||typeof parameters!=='object'||Array.isArray(parameters))throw new TypeError('parameters must be an object');
      const values={...presets[name]};
      for(const [key,value] of Object.entries(parameters)) {
        if(!Object.hasOwn(limits,key))throw new RangeError('Unknown expression parameter: '+key);
        values[key]=finite(value,...limits[key],key);
      }
      this.expression={name,values,weight,until:duration?performance.now()+duration*1000:Infinity};
      for(const key of Object.keys(values))if(!this.channels.has(key))this.channels.set(key,{value:values[key],weight:0});
    }
    clear() { this.expression=null; }
    setSpeech(value) {
      if(value===null){this.speech=null;return;}
      const open=finite(value.open,0,1,'open'),round=finite(value.round??0,0,1,'round');
      const width=finite(value.width??0,-1,1,'width');
      this.speech={open,round,width,time:performance.now()};
    }
    get active() { return !!this.expression||!!this.speech||this.audioWeight>.001||this.channels.size>0; }
    apply(face,now=performance.now()) {
      const dt=this.last===null?1/60:clamp((now-this.last)/1000,0,.12);
      this.last=now;
      const blend=1-Math.exp(-dt/ .11),result={...face};
      if(this.expression&&now>=this.expression.until)this.expression=null;
      for(const [key,channel] of this.channels) {
        const target=this.expression?.values[key];
        const weight=target===undefined?0:this.expression.weight;
        channel.weight+=(weight-channel.weight)*blend;
        if(target!==undefined)channel.value+=(target-channel.value)*blend;
        const base=key==='leftClosed'?(face.leftClosed??(1-(1-face.wink)*(1-face.blink))):
          key==='rightClosed'?(face.rightClosed??face.blink):(face[key]??0);
        result[key]=base+(channel.value-base)*channel.weight;
        if(!weight&&channel.weight<.001)this.channels.delete(key);
      }
      if(this.speech&&now-this.speech.time>250)this.speech=null;
      this.audioWeight+=((this.speech?1:0)-this.audioWeight)*(1-Math.exp(-dt/.07));
      for(const [key,input] of [['mouthOpen','open'],['mouthRound','round'],['mouthWidth','width']]) {
        result[key]=(result[key]??0)*(1-this.audioWeight)+(this.speech?.[input]??0)*this.audioWeight;
      }
      return result;
    }
  }
  window.PortraitLiveFace={LiveFace,presets,limits};
})();
