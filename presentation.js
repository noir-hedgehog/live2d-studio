(() => {
  'use strict';
  function attach(engine) {
    const byId=id=>document.getElementById(id),canvas=engine.canvas,stage=canvas.closest('.stage');
    const color=byId('scene-color'),move=byId('scene-move'),axes=['x','y'];
    const storage='live2d.presentation';
    let background=null,moving=false,drag=null;
    const options={signal:engine.events.signal};
    const persist=()=>{try{localStorage.setItem(storage,JSON.stringify({background,position:engine.position}));}catch{}};
    function setBackground(value) {
      background=/^#[0-9a-f]{6}$/i.test(value)?value:null;
      stage.classList.toggle('custom-background',!!background);
      stage.style.setProperty('--scene-color',background||'#f1efdf');
      color.value=background||'#f1efdf';
    }
    function reflect() {
      for(const axis of axes) {
        const value=Math.round(engine.position[axis]*100);
        byId('scene-'+axis).value=value;
        byId('scene-'+axis+'-value').value=(value>0?'+':'')+value+'%';
      }
    }
    function position(x,y) {engine.setPosition(x,y);reflect();persist();}
    try {
      const saved=JSON.parse(localStorage.getItem(storage)||'null');
      if(saved) {
        setBackground(saved.background);
        if(Number.isFinite(saved.position?.x)&&Number.isFinite(saved.position?.y))engine.setPosition(saved.position.x,saved.position.y);
      }
    } catch {}
    reflect();byId('scene-controls').disabled=false;
    color.addEventListener('input',()=>{setBackground(color.value);persist();},options);
    byId('scene-background-reset').addEventListener('click',()=>{setBackground(null);persist();},options);
    function finish() {
      const id=drag?.id;drag=null;stage.classList.remove('dragging-character');
      if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    }
    move.addEventListener('click',()=>{
      finish();moving=!moving;move.setAttribute('aria-pressed',String(moving));stage.classList.toggle('moving-character',moving);
      engine.press=null;engine.motion.look.active=false;
      if(moving&&byId('handle-toggle').getAttribute('aria-pressed')==='true')byId('handle-toggle').click();
    },options);
    byId('scene-center').addEventListener('click',()=>position(0,0),options);
    for(const axis of axes)byId('scene-'+axis).addEventListener('input',event=>{
      const next={...engine.position,[axis]:Number(event.target.value)/100};position(next.x,next.y);
    },options);
    const capture={...options,capture:true};
    canvas.addEventListener('pointerdown',event=>{
      if(!moving)return;
      event.stopImmediatePropagation();event.preventDefault();
      if(!event.isPrimary||event.button!==0)return;
      const rect=canvas.getBoundingClientRect();
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,position:{...engine.position},width:rect.width,height:rect.height};
      canvas.setPointerCapture(event.pointerId);stage.classList.add('dragging-character');
    },capture);
    canvas.addEventListener('pointermove',event=>{
      if(!moving)return;
      event.stopImmediatePropagation();event.preventDefault();
      if(!drag||event.pointerId!==drag.id)return;
      position(drag.position.x+(event.clientX-drag.x)/Math.max(1,drag.width),drag.position.y+(event.clientY-drag.y)/Math.max(1,drag.height));
    },capture);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,event=>{
      if(!moving)return;event.stopImmediatePropagation();
      if(event.pointerId===drag?.id)finish();
    },capture);
    canvas.addEventListener('click',event=>{if(moving){event.stopImmediatePropagation();event.preventDefault();}},capture);
    window.addEventListener('blur',finish,options);
  }
  window.PortraitPresentation={attach};
})();
