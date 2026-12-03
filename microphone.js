(() => {
  'use strict';
  const clamp=x=>Math.max(0,Math.min(1,x));
  // A local spectral estimate. These bands describe broad lip shapes, not a transcript.
  function measure(samples,spectrum,sampleRate,fftSize,gain=1) {
    let mean=0,power=0;
    for(const x of samples)mean+=x;
    mean/=samples.length;
    for(const x of samples)power+=(x-mean)**2;
    const rms=Math.sqrt(power/samples.length);
    const open=clamp((rms*gain-.009)/.10);
    function band(low,high) {
      let total=0,count=0;
      for(let i=Math.ceil(low*fftSize/sampleRate);i<Math.min(spectrum.length,high*fftSize/sampleRate);i++) {
        total+=10**(spectrum[i]/10);count++;
      }
      return total/Math.max(1,count);
    }
    const low=band(250,850),middle=band(850,1800),high=band(1800,3500),sum=low+middle+high+1e-12;
    return {open:Math.sqrt(open)*.9,round:clamp((low/sum-.40)*1.8),
      width:clamp((high/sum-.16)*2),level:clamp(rms*gain*5)};
  }
  class Microphone {
    constructor(engine,onState=()=>{},onLevel=()=>{}) {
      this.engine=engine;this.onState=onState;this.onLevel=onLevel;this.gain=1;this.run=null;
    }
    setGain(value) {
      if(!Number.isFinite(value)||value<.5||value>3)throw new RangeError('Microphone gain must be 0.5–3');
      this.gain=value;
    }
    stop(message='麦克风已关闭。') {
      const run=this.run;this.run=null;
      if(run) {
        cancelAnimationFrame(run.frame);
        for(const track of run.stream?.getTracks()||[])track.stop();
        run.source?.disconnect();run.analyser?.disconnect();
        void run.context.close().catch(()=>{});
      }
      this.engine.setSpeech(null);this.onLevel(0);this.onState('idle',message);
    }
    async start() {
      this.stop();
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!navigator.mediaDevices?.getUserMedia||!Context) {
        this.onState('error','请使用支持麦克风的浏览器，并通过 HTTPS 或 localhost 打开。');return;
      }
      let run;
      try {
        const context=new Context();
        run={context,stream:null,frame:null,value:{open:0,round:0,width:0},time:null};this.run=run;
        this.onState('requesting','请允许使用麦克风。');
        // Resume during the click's user activation, including on mobile Safari.
        const resumed=context.resume();
        const acquired=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
        // Consume both outcomes even if permission is denied or cancellation wins.
        const results=await Promise.allSettled([resumed,acquired]);
        const stream=results[1].status==='fulfilled'?results[1].value:null;
        if(this.run!==run){stream?.getTracks().forEach(t=>t.stop());return;}
        run.stream=stream;
        const failure=results.find(r=>r.status==='rejected');
        if(failure)throw failure.reason;
        const analyser=context.createAnalyser();analyser.fftSize=1024;analyser.smoothingTimeConstant=.35;
        run.analyser=analyser;run.source=context.createMediaStreamSource(stream);run.source.connect(analyser);
        const track=stream.getAudioTracks()[0];
        if(!track||track.readyState==='ended')throw new Error('Ended microphone');
        track.addEventListener('ended',()=>{if(this.run===run)this.stop('麦克风已断开。');},{once:true});
        this.onState('listening','正在跟随声音 · 本机处理');
        const samples=new Float32Array(analyser.fftSize),spectrum=new Float32Array(analyser.frequencyBinCount);
        const tick=now=>{
          if(this.run!==run)return;
          analyser.getFloatTimeDomainData(samples);analyser.getFloatFrequencyData(spectrum);
          const target=measure(samples,spectrum,context.sampleRate,analyser.fftSize,this.gain);
          const dt=run.time===null?1/60:Math.min(.12,(now-run.time)/1000);run.time=now;
          for(const key of ['open','round','width']) {
            const seconds=key==='open'?(target.open > run.value.open ? .025 : .07):.075;
            run.value[key]+=(target[key]-run.value[key])*(1-Math.exp(-dt/seconds));
          }
          this.engine.setSpeech(run.value);this.onLevel(target.level);
          run.frame=requestAnimationFrame(tick);
        };
        run.frame=requestAnimationFrame(tick);
      }catch(error){
        if(run&&this.run!==run)return;
        this.stop();
        this.onState('error',error.name==='NotAllowedError'?'麦克风权限被拒绝，请在浏览器中允许后重试。':
          error.name==='NotFoundError'?'没有找到麦克风。':'麦克风无法启动，请检查设备后重试。');
      }
    }
  }
  window.PortraitMicrophone={Microphone,measure};
})();
