// Directional illumination shares one set of hair, lash and mouth ink.
(() => {
  'use strict';
  const directory='model/head-keys/';
  const ids=['head','bobFar','bobNear','braid'];
  const sources={};
  function path(id,side) {
    const file=directory+id+'-'+side+'.png';
    return window.PORTRAIT_HEAD_KEY_URLS?.[file] || file;
  }
  for(const id of ids) sources[id]=Object.fromEntries(['left','right','up','down'].map(k=>[k,path(id,k)]));
  const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  function material(part,image) {
    if(part.id!=='head') return {image};
    const surface=canvas(part.width,part.height);
    return {image,surface,ctx:surface.getContext('2d'),art:window.createFaceArt(image,part),face:null};
  }
  function init(part,left,right,up,down) {
    if(!sources[part.id]||!left||!right) return false;
    const set={rest:material(part,part.image),left:material(part,left),right:material(part,right),last:''};
    if(up&&down) {set.up=material(part,up);set.down=material(part,down);}
    part.headKeys=set;
    return true;
  }
  function paint(m,part,face,key) {
    if(!m.art) return m.image;
    if(m.face!==key) {
      m.face=key;
      const ctx=m.ctx;
      ctx.clearRect(0,0,part.width,part.height);
      ctx.drawImage(m.image,0,0);
      ctx.save();ctx.translate(-part.x,-part.y);
      window.drawFace(ctx,face,m.art);ctx.restore();
    }
    return m.surface;
  }
  function weight(angle,limit) {
    const t=Math.min(1,Math.max(0,(Math.abs(angle)-1.6)/(limit-1.6)));
    return t*t*(3-2*t);
  }
  function draw(part,pose) {
    const set=part.headKeys;
    if(!set) return false;
    const angles=pose.spine?.angles;
    const yaw=angles?.faceYaw ?? angles?.headYaw ?? 0;
    const pitch=angles?.facePitch ?? angles?.headPitch ?? 0;
    const yawBlend=weight(yaw,22),pitchBlend=set.up?weight(pitch,pitch<0?13:14):0;
    // Blend on the signed yaw/pitch plane. The centre and both cardinal
    // axes interpolate independently; diagonal poses use a convex mixture.
    const amount=1-(1-yawBlend)*(1-pitchBlend);
    const axis=yawBlend*yawBlend+pitchBlend*pitchBlend;
    const yw=axis?Math.round(amount*yawBlend*yawBlend/axis*128)/128:0;
    const pw=Math.min(1-yw,Math.round((amount-yw)*128)/128);
    const side=yaw<0?'left':'right',vertical=pitch<0?'up':'down';
    const face=pose.face || {};
    const expression=part.id==='head' ? Object.values(face).map(v=>Math.round(v*140)).join('/') : '';
    const key=side+yw+vertical+pw+'|'+expression;
    if(set.last===key) return true;
    set.last=key;
    const ctx=part.ctx;
    ctx.save();ctx.clearRect(0,0,part.width,part.height);
    for(const [m,w] of [[set.rest,1-yw-pw],[set[side],yw],[set[vertical],pw]]) {
      if(w<=0) continue;
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=w;
      ctx.drawImage(paint(m,part,face,expression),0,0);
    }
    ctx.restore();part.dirty=true;
    return true;
  }
  window.PortraitHeadKeys={sources,init,draw};
})();
