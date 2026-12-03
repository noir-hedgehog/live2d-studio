'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
let now=0;
const scope={window:{},performance:{now:()=>now},console,URL,URLSearchParams,CustomEvent:class {constructor(type,options){this.type=type;Object.assign(this,options);}}};
vm.createContext(scope);
for(const file of ['model/character','cloth','spine','arms','posture','actions','rig','live-face','microphone'])
  vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),scope);
const {PortraitRig,PortraitLiveFace,PortraitMicrophone}=scope.window;
const motion=new PortraitRig.Motion(23);motion.setIdle(true);
const active=[];
for(let i=0;i<1500;i++)active.push(motion.step(1/120));
assert(Math.max(...active.map(p=>Math.abs(p.joints.waistYaw)))>.025);
assert(active.every(p=>{const b=p.spine.balance;return b.comX>=b.supportRange[0]&&b.comX<=b.supportRange[1];}));
// The amplitude setting is independent from overall strength and reaches the manual roll endpoints.
for(const amount of [0,.35,1])for(const sign of [-1,1]) {
  const idle=new PortraitRig.Motion(42);idle.setIdle(true);idle.setIdleAmplitude(amount);idle.strength=.1;
  idle.nextIdle=Infinity;idle.idleTarget={waistRoll:sign};
  let pose;for(let i=0;i<960;i++) {
    pose=idle.step(1/120);
    const b=pose.spine.balance;assert(b.comX>=b.supportRange[0]-.001&&b.comX<=b.supportRange[1]+.001);
  }
  assert(Math.abs(pose.joints.waistRoll-sign*amount)<.002, JSON.stringify({amount,sign,roll:pose.joints.waistRoll}));
  idle.setPosture('support',0);assert.equal(idle.idleAmplitude,amount);
  assert.throws(()=>idle.setIdleAmplitude(NaN));assert.throws(()=>idle.setIdleAmplitude(1.1));
}
const cloned=motion.clone();
for(let i=0;i<1500;i++)assert.equal(motion.step(1/120).joints.waistYaw,cloned.step(1/120).joints.waistYaw);
motion.captureActive=true;
for(let i=0;i<700;i++)motion.step(1/120);
assert(Math.abs(motion.step(0).joints.waistYaw)<1e-7);
motion.captureActive=false;
for(let i=0;i<700;i++)motion.step(1/120);
assert(Math.abs(motion.step(0).joints.waistYaw)>.001);
motion.setIdle(false);
for(let i=0;i<700;i++)motion.step(1/120);
assert(Math.abs(motion.step(0).joints.waistYaw)<1e-7);

const face=new PortraitLiveFace.LiveFace();
const base={blink:.1,wink:0,smile:.2,mouthOpen:.3};
const frame=()=>face.apply(base,now+=16);
face.setExpression('wink',{duration:.5});
for(let i=0;i<25;i++)frame();
assert(frame().leftClosed>.9);
for(let i=0;i<100;i++)frame();
assert.equal(face.expression,null);assert.equal(face.active,false);assert.equal(frame().smile,.2);
face.setExpression('happy');
assert.throws(()=>face.setExpression('happy',{parameters:{mouthOpen:NaN}}));assert.equal(face.expression.name,'happy');
assert.throws(()=>face.setExpression('toString'));
for(let i=0;i<40;i++){face.setSpeech({open:0,round:0,width:0});frame();}
assert(frame().mouthOpen<.001);assert(frame().smile>.8);
for(let i=0;i<100;i++)frame();
assert(Math.abs(frame().mouthOpen-.23)<.001);
face.clear();for(let i=0;i<100;i++)frame();assert.equal(face.active,false);

const samples=new Float32Array(1024),spectrum=new Float32Array(512).fill(-100);
assert.equal(PortraitMicrophone.measure(samples,spectrum,48000,1024).open,0);
samples.fill(.2);assert.equal(PortraitMicrophone.measure(samples,spectrum,48000,1024).open,0,'DC offset opens mouth');
for(let i=0;i<samples.length;i++)samples[i]=.1*Math.sin(i*.1);
spectrum.fill(-90);for(let i=6;i<18;i++)spectrum[i]=-15;
const rounded=PortraitMicrophone.measure(samples,spectrum,48000,1024);
spectrum.fill(-90);for(let i=40;i<70;i++)spectrum[i]=-15;
const spread=PortraitMicrophone.measure(samples,spectrum,48000,1024);
assert(rounded.open>.5&&rounded.round>.7&&spread.width>.7);
assert.equal(rounded.open,spread.open);

const listeners=new Map(),answers=[],parent={postMessage:(data,origin)=>answers.push({data,origin})};
Object.assign(scope.window,{parent,opener:null,addEventListener:(type,fn)=>listeners.set(type,fn),
  removeEventListener:type=>listeners.delete(type),dispatchEvent(){}});
scope.location={origin:'https://model.example',search:'?apiOrigin=https%3A%2F%2Fhost.example'};
vm.runInContext(fs.readFileSync(path.join(root,'api.js'),'utf8'),scope);
let action=null;
const engine={disposed:false,rig:PortraitRig,motion:new PortraitRig.Motion(3),liveFace:face,
  trigger:n=>{action=n;},setPlaying(){},setExpression:(n,o)=>face.setExpression(n,o),clearExpression:()=>face.clear(),setIdle(){}};
const binding=scope.window.PortraitAPI.install(engine);
const request={protocol:'virtualink.live2d.v1',type:'request',id:'one',method:'action',args:{name:'hello'}};
const deliver=(origin,source=parent,data=request)=>listeners.get('message')({origin,source,data});
deliver('https://evil.example');assert.equal(action,null);
deliver('https://host.example',{});assert.equal(action,null);
deliver('https://host.example');assert.equal(action,'hello');assert.equal(answers[0].data.ok,true);
deliver('https://host.example',parent,{...request,id:'bad',method:'action',args:{name:'constructor'}});
assert.equal(answers.at(-1).data.ok,false);
assert.equal(action,'hello');assert.equal(answers.at(-1).origin,'https://host.example');
binding.dispose();assert(!listeners.has('message'));
console.log('Idle variation, clone replay, capture suppression, expression expiry, silent audio override, spectral lip shapes and API origin/source/error handling passed.');

async function checkMicrophoneLifecycle() {
  let resolvePermission,rejectPermission,stops=0,closes=0,disconnects=0;
  const states=[],audio=[],frames=new Map();let sequence=0,ended;
  const track={readyState:'live',stop(){stops++;},addEventListener(type,fn){if(type==='ended')ended=fn;}};
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  class AudioContext {
    sampleRate=48000;
    resume(){return Promise.resolve();}
    close(){closes++;return Promise.resolve();}
    createAnalyser(){return {frequencyBinCount:512,disconnect(){disconnects++;}};}
    createMediaStreamSource(){return {connect(){},disconnect(){disconnects++;}};}
  }
  const mock={window:{AudioContext},navigator:{mediaDevices:{getUserMedia:()=>new Promise((resolve,reject)=>{resolvePermission=resolve;rejectPermission=reject;})}},
    requestAnimationFrame:fn=>{frames.set(++sequence,fn);return sequence;},cancelAnimationFrame:id=>frames.delete(id)};
  vm.createContext(mock);vm.runInContext(fs.readFileSync(path.join(root,'microphone.js'),'utf8'),mock);
  const mic=new mock.window.PortraitMicrophone.Microphone({setSpeech:x=>audio.push(x)},s=>states.push(s));
  let pending=mic.start();mic.stop();resolvePermission(stream);await pending;
  assert.equal(mic.run,null);assert.equal(stops,1);assert.equal(closes,1);assert.equal(frames.size,0);
  pending=mic.start();rejectPermission(Object.assign(new Error('Denied'),{name:'NotAllowedError'}));await pending;
  assert.equal(states.at(-1),'error');assert.equal(closes,2);assert.equal(mic.run,null);
  pending=mic.start();resolvePermission(stream);await pending;
  assert.equal(states.at(-1),'listening');assert.equal(frames.size,1);
  ended();assert.equal(mic.run,null);assert.equal(stops,2);assert.equal(closes,3);assert.equal(frames.size,0);
  assert.equal(disconnects,2);assert.equal(audio.at(-1),null);
  console.log('Microphone pending-permission cancellation, permission denial, retry, device disconnect and resource release passed.');
}
checkMicrophoneLifecycle().catch(error=>{console.error(error);process.exitCode=1;});
