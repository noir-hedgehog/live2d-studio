// Evaluate the same player and transport used by the studio. No DOM is
// required to compare complete motion, contact and bracelet states.
const assert=require('node:assert/strict');
const path=require('node:path');
global.window={};
for(const id of ['model/character','cloth','spine','arms','posture','actions','rig','engine']){
  require(path.resolve(__dirname,'..',id+'.js'));
}
const {PortraitRig:rig,PortraitActions:actions,PortraitEngine:Engine}=window;
function player() {
  const motion=new rig.Motion(19047);
  const engine=Object.assign(Object.create(Engine.prototype),{
    motion,rig,viewName:'full',accumulated:0,last:null,playing:true,suspend(){},render(){}
  });
  engine.advance(.28);
  return engine;
}
function state(e){
  const p=e.pose,b=p.spine.balance;
  return [...p.charmAnchor,p.charm,...Object.values(p.spine.angles),...Object.values(p.face),
    p.bones.arms.far.wristX,p.bones.arms.near.wristY,b.comX,...b.far.sole,...b.near.sole,p.brim,p.tail];
}
function same(a,b,label){
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<1e-7,label+' channel '+i);
}
for(const id of Object.keys(actions.clips)){
  const engine=player(),expected=new Map();
  engine.trigger(id);
  for(const {frame} of actions.clips[id].markers){
    engine.seekFrame(frame);
    expected.set(frame,state(engine));
  }
  const order=[...expected.keys()].reverse();
  for(const frame of [...order,...order.reverse()]){
    engine.seekFrame(frame);
    same(state(engine),expected.get(frame),id+' rewind '+frame);
  }
}
const greeting=player();greeting.trigger('hello');
greeting.advance(30/24);
const live=state(greeting);
greeting.seekFrame(30);same(state(greeting),live,'live vs scrub');
const motion=greeting.motion;
for(let i=0;i<600;i++)motion.step(1/120);
motion.strength=0;motion.look.active=false;motion.nextGlance=Infinity;motion.glance={x:0,y:0};
for(let i=0;i<1200;i++)motion.step(1/120);
const settled=motion.step(0),clasp=[],tip=[],pin=[];
rig.landmark('charm',settled,clasp);
rig.deform({id:'wristCharm'},135,735,settled,pin,0);
rig.deform({id:'wristCharm'},135,776,settled,tip,0);
same(pin,clasp,'tether at clasp');
assert.ok(tip[1]-pin[1]>40.8 && Math.abs(tip[0]-pin[0])<.5,'resting pendant follows gravity');
const shot=new actions.Player();shot.trigger('hello',0);
const slope=(shot.at(16/24+.001).raise-shot.at(16/24-.001).raise)/.002;
assert.ok(slope>1,'the rising arm stopped at a passing pose');
const step=player();step.trigger('step');
for(const f of [39,43,47]){
  step.seekFrame(f);
  const leg=step.pose.spine.balance.near;
  assert.equal(leg.contactMode,'toe');
  assert.ok(leg.heelAngle>10 && leg.clearance<.12);
}
console.log('All 13 action timelines replay identically in both directions. Greeting, pendant gravity and planted toe holds verified.');
