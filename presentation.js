(() => {
  'use strict';
  function attach(engine) {
    const byId=id=>document.getElementById(id),canvas=engine.canvas,stage=canvas.closest('.stage');
    const color=byId('scene-color'),move=byId('scene-move'),axes=['x','y'];
    const storage='live2d.presentation';
    const presets=window.PortraitBackgrounds||[],gallery=byId('scene-backgrounds'),layer=byId('scene-backdrop'),fitControl=byId('scene-fit'),status=byId('scene-background-status');
    let background=null,backdrop=null,fit='cover',request=0,moving=false,drag=null;
    const options={signal:engine.events.signal};
    const persist=()=>{try{localStorage.setItem(storage,JSON.stringify({background,backdrop,fit,position:engine.position}));}catch{}};
    function reflectBackground() {
      for(const button of gallery.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.background===backdrop));
      fitControl.disabled=!backdrop;fitControl.value=fit;layer.style.objectFit=fit;
    }
    function setBackground(value) {
      request++;backdrop=null;layer.hidden=true;layer.removeAttribute('src');
      stage.dataset.background='';gallery.removeAttribute('aria-busy');
      background=/^#[0-9a-f]{6}$/i.test(value)?value:null;
      stage.classList.toggle('custom-background',!!background);
      stage.style.setProperty('--scene-color',background||'#f1efdf');
      color.value=background||'#f1efdf';
      status.textContent=background?'纯色背景':'默认背景';reflectBackground();
    }
    function setBackdrop(id) {
      const preset=presets.find(p=>p.id===id);if(!preset)return;
      const current=++request,image=new Image();
      gallery.setAttribute('aria-busy','true');status.textContent='正在加载 '+preset.name+'…';
      image.onload=()=>{
        if(current!==request||engine.disposed)return;
        backdrop=id;layer.src=image.src;layer.hidden=false;
        stage.dataset.background=id;stage.classList.add('custom-background');
        stage.style.setProperty('--scene-color',preset.color);
        gallery.removeAttribute('aria-busy');status.textContent=preset.name;
        reflectBackground();persist();
      };
      image.onerror=()=>{
        if(current!==request||engine.disposed)return;
        gallery.removeAttribute('aria-busy');status.textContent='背景加载失败，请再次选择。';
      };
      image.src=preset.src;
    }
    byId('scene-gallery-title').textContent='背景图库 · '+presets.length+' 款';
    const orientation=preset=>preset.orientation||'landscape';
    for(const filter of byId('scene-orientation').querySelectorAll('button')) {
      const group=filter.dataset.orientation,label={all:'全部',portrait:'竖版',landscape:'横版'}[group];
      filter.textContent=label+' '+presets.filter(p=>group==='all'||orientation(p)===group).length;
      filter.addEventListener('click',()=>{
        for(const button of gallery.querySelectorAll('button'))button.hidden=group!=='all'&&button.dataset.orientation!==group;
        for(const button of byId('scene-orientation').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===filter));
      },options);
    }
    for(const preset of presets) {
      const button=document.createElement('button'),thumb=document.createElement('img'),label=document.createElement('span');
      button.type='button';button.dataset.background=preset.id;button.dataset.orientation=orientation(preset);button.setAttribute('aria-pressed','false');
      thumb.src=preset.thumb;thumb.alt='';thumb.loading='lazy';thumb.width=preset.width||360;thumb.height=preset.height||203;
      label.textContent=preset.name;button.append(thumb,label);
      if(orientation(preset)==='portrait') {
        const badge=document.createElement('small');badge.textContent='竖版 9:16';button.append(badge);
      }
      gallery.append(button);
      button.addEventListener('click',()=>setBackdrop(preset.id),options);
    }
    fitControl.addEventListener('change',()=>{fit=fitControl.value==='contain'?'contain':'cover';reflectBackground();persist();},options);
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
        fit=saved.fit==='contain'?'contain':'cover';
        setBackground(saved.background);
        if(saved.backdrop)setBackdrop(saved.backdrop);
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
