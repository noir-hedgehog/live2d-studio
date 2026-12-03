// Load this file in the host application. Use one client per iframe or popup.
(() => {
  'use strict';
  const protocol='virtualink.live2d.v1';
  class Live2DClient {
    constructor(targetWindow,targetOrigin) {
      const origin=new URL(targetOrigin);
      if(!['http:','https:'].includes(origin.protocol)||origin.origin!==targetOrigin)
        throw new TypeError('Provide an exact HTTP(S) origin');
      if(!targetWindow)throw new TypeError('Provide iframe.contentWindow or the opened window');
      this.target=targetWindow;this.origin=targetOrigin;this.pending=new Map();this.sequence=0;
      this.session=crypto.randomUUID();this.disposed=false;
      this.receive=event=>{
        const data=event.data;
        if(event.source!==this.target||event.origin!==this.origin||data?.protocol!==protocol||data.type!=='response')return;
        const item=this.pending.get(data.id);if(!item)return;
        clearTimeout(item.timer);this.pending.delete(data.id);
        if(data.ok)item.resolve(data.result);
        else item.reject(Object.assign(new Error(data.error?.message||'API error'),{name:data.error?.code||'Error'}));
      };
      window.addEventListener('message',this.receive);
    }
    request(method,args={},timeout=10000) {
      if(this.disposed)return Promise.reject(new Error('Client is closed'));
      const id=this.session+'/'+(++this.sequence);
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('API request timed out: '+method));},timeout);
        this.pending.set(id,{resolve,reject,timer});
        try{this.target.postMessage({protocol,type:'request',id,method,args},this.origin);}
        catch(error){clearTimeout(timer);this.pending.delete(id);reject(error);}
      });
    }
    async ready(timeout=30000) {
      const until=Date.now()+timeout;
      do {
        try{return await this.request('capabilities',{},Math.max(1,Math.min(1000,until-Date.now())));}
        catch(error){if(this.disposed||Date.now()>=until)throw error;}
      } while(Date.now()<until);
    }
    playAction(name){return this.request('action',{name});}
    stopActions(){return this.request('stopActions');}
    setExpression(name,options={}){return this.request('expression',{...options,name});}
    clearExpression(){return this.request('clearExpression');}
    setIdleAmplitude(value){return this.request('idleAmplitude',{value});}
    setIdle(enabled){return this.request('idle',{enabled});}
    state(){return this.request('state');}
    destroy(){
      this.disposed=true;window.removeEventListener('message',this.receive);
      for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(new Error('Client is closed'));}
      this.pending.clear();
    }
  }
  window.Live2DClient=Live2DClient;
})();
