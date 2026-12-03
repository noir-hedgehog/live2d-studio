(() => {
  'use strict';
  const protocol='virtualink.live2d.v1';
  function install(engine,{changed=()=>{}}={}) {
    const allowed=new Set([location.origin].filter(x=>x!=='null'));
    for(const value of new URLSearchParams(location.search).getAll('apiOrigin')) {
      try { const url=new URL(value);if(['https:','http:'].includes(url.protocol)&&url.origin===value)allowed.add(value); } catch {}
    }
    const capabilities=()=>({version:1,actions:Object.keys(engine.rig.clips),
      expressions:Object.keys(window.PortraitLiveFace.presets),expressionParameters:window.PortraitLiveFace.limits,
      methods:['capabilities','state','action','expression','clearExpression','idle','idleAmplitude','stopActions']});
    const state=()=>({ready:!engine.disposed,playing:engine.playing,view:engine.viewName,idle:engine.idleEnabled,idleAmplitude:engine.idleAmplitude,
      capture:engine.captureActive,expression:engine.liveFace.expression?.name??null,
      actions:[...engine.motion.player.active.keys()]});
    function execute(method,args={}) {
      if(engine.disposed)throw new Error('Player was destroyed');
      if(!args||typeof args!=='object'||Array.isArray(args))throw new TypeError('args must be an object');
      switch(method) {
        case 'capabilities': return capabilities();
        case 'state': return state();
        case 'action':
          if(typeof args.name!=='string'||!Object.hasOwn(engine.rig.clips,args.name))throw new RangeError('Unknown action');
          engine.trigger(args.name);engine.setPlaying(true);break;
        case 'stopActions': engine.stopActions();break;
        case 'expression':
          engine.setExpression(args.name,{weight:args.weight,duration:args.duration,parameters:args.parameters});break;
        case 'clearExpression': engine.clearExpression();break;
        case 'idleAmplitude': engine.setIdleAmplitude(args.value);break;
        case 'idle':
          if(typeof args.enabled!=='boolean')throw new TypeError('enabled must be boolean');
          engine.setIdle(args.enabled);break;
        default: throw new RangeError('Unknown method');
      }
      changed();
      return state();
    }
    const publicApi=Object.freeze({version:1,capabilities,state,execute,
      playAction:name=>execute('action',{name}),
      stopActions:()=>execute('stopActions'),
      setExpression:(name,options={})=>execute('expression',{...options,name}),
      clearExpression:()=>execute('clearExpression'),
      setIdle:enabled=>execute('idle',{enabled}),
      setIdleAmplitude:value=>execute('idleAmplitude',{value})});
    const receive=event=>{
      const request=event.data;
      if(!allowed.has(event.origin)||!event.source||
        !(event.source===window.parent||event.source===window.opener||event.source===window))return;
      if(!request||request.protocol!==protocol||request.type!=='request'||typeof request.id!=='string'||request.id.length>128)return;
      let response;
      try { response={ok:true,result:execute(request.method,request.args)}; }
      catch(error){response={ok:false,error:{code:error.name,message:error.message}};}
      event.source.postMessage({protocol,type:'response',id:request.id,...response},event.origin);
    };
    window.addEventListener('message',receive);
    window.Live2D=publicApi;
    window.dispatchEvent(new CustomEvent('live2d-ready',{detail:publicApi}));
    const dispose=()=>{window.removeEventListener('message',receive);if(window.Live2D===publicApi)delete window.Live2D;};
    return {api:publicApi,dispose};
  }
  window.PortraitAPI={install,protocol};
})();
