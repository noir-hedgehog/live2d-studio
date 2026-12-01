// Optional diagnostic overlay. All marks read the same solved pose as the meshes.
(() => {
  'use strict';
  const button=document.getElementById('support-toggle');
  const canvas=document.getElementById('support-overlay');
  const status=document.getElementById('support-caption');
  const ctx=canvas.getContext('2d');
  const edit=document.getElementById('handle-toggle');
  const panel=document.getElementById('handle-panel');
  const select=document.getElementById('handle-select');
  const axes=['x','y'].map(axis=>document.getElementById('handle-'+axis));
  const clear=document.getElementById('handle-clear');
  const hint=document.getElementById('handle-hint');
  const hints={
    pelvis:'双脚保留落点。上提到支撑腿伸直时会停住。',
    chest:'胸骨带动头颈、双肩与手臂，腰部随之弯曲。',
    wristFar:'手腕带动肘和前臂，伸直到臂长时会停住。',
    wristNear:'提裙时手腕带着裙角移动，松裙后可伸得更远。',
    ankleFar:'落地受鞋底限制，游脚可抬离地面。',
    ankleNear:'落地受鞋底限制，游脚可抬离地面。'
  };
  const points={};
  let drag=null;
  let reflected=null;
  function syncEditor(engine) {
    const key=select.value,limits=engine.rig.handles[key];
    const offset=engine.motion.handles[key]||{x:0,y:0};
    if(reflected && reflected.key===key && reflected.x===offset.x && reflected.y===offset.y)return;
    reflected={key,...offset};
    for(const input of axes) {
      const axis=input.id.slice(-1);
      [input.min,input.max]=limits[axis];
      input.value=offset[axis];
      input.style.setProperty('--fill',100*(offset[axis]-Number(input.min))/(input.max-input.min)+'%');
      input.nextElementSibling.value=(offset[axis]>0?'+':'')+Math.round(offset[axis])+' px';
    }
    clear.disabled=!offset.x && !offset.y;
    hint.textContent='拖动圆环或用滑杆微调。'+hints[key];
  }
  function draw(engine) {
    if(canvas.hidden || !engine?.pose) return;
    const {view,pose}=engine;
    if(canvas.width!==view.width) canvas.width=view.width;
    if(canvas.height!==view.height) canvas.height=view.height;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const px=canvas.width/Math.max(1,canvas.clientWidth);
    const screen=p=>[view.x+p[0]*view.scale,view.y+p[1]*view.scale];
    function line(points,color,width,dash=[]) {
      ctx.beginPath();ctx.lineWidth=px*width;ctx.lineCap='round';ctx.lineJoin='round';
      ctx.strokeStyle=color;ctx.setLineDash(dash.map(n=>n*px));
      for(let i=0;i<points.length;i++) {
        const [x,y]=screen(points[i]);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
      }
      ctx.stroke();ctx.setLineDash([]);
    }
    function dot(p,color,r=3) {
      const [x,y]=screen(p);ctx.beginPath();ctx.arc(x,y,r*px,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();ctx.lineWidth=px;ctx.strokeStyle='#fffff0';ctx.stroke();
    }
    const b=pose.spine.balance,front=b.frontLeg==='legFar'?'far':'near';
    const center=[(b.far.hip[0]+b.near.hip[0])*.5,(b.far.hip[1]+b.near.hip[1])*.5];
    const back=front==='far'?'near':'far';
    const bearing=b.far.load>b.near.load?b.far:b.near;
    const floor=b.far.groundY*b.far.load+b.near.groundY*b.near.load;
    line([[b.comX,center[1]],[b.comX,floor]],'#9c6422',1.4,[5,4]);
    dot([b.comX,floor],'#a66521',4);
    line([b.far.hip,b.near.hip],'#385958',2.7);
    const project=(id,x,y)=>{const out=[];engine.rig.deform({id},x,y,pose,out,0);return out;};
    const waist=project('bodice',386,620),neck=project('bodice',422,322);
    points.pelvis=center;
    points.chest=project('bodice',422,365);
    const shoulders=[];
    for(const [side,id] of [['far','armFar'],['near','armNear']]) {
      const arm=pose.bones.arms[side];
      const shoulder=project(id,arm.sx,arm.sy);
      shoulders.push(shoulder);
      const elbow=project(id,arm.cx,arm.cy);
      const wrist=project(id,arm.wx,arm.wy);
      points[side==='far'?'wristFar':'wristNear']=wrist;
      line([neck,shoulder],'#385958',1.8);
      line([shoulder,elbow,wrist],'#537877',1.65);
      for(const p of [shoulder,elbow,wrist])dot(p,'#537877',2.5);
    }
    line(shoulders,'#537877',1,[3,3]);
    if(Math.abs(b.support)>.8) {
      line([[bearing.ankle[0],bearing.hip[1]],bearing.ankle],'#438a76',1,[2,4]);
    }
    line([center,waist,points.chest,neck],'#385958',2.5);
    dot(waist,'#385958');dot(neck,'#385958');
    for(const side of [back,front]) {
      const leg=b[side],toe=leg.contactMode==='toe',heel=leg.contactMode==='heel';
      points[side==='far'?'ankleFar':'ankleNear']=leg.ankle;
      const color=toe||heel?'#ab7132':leg.contact?'#265f57':'#746184';
      line([leg.hip,leg.knee,leg.ankle,leg.heel,leg.sole],color,1.8+1.5*leg.load,leg.contact?[]:[4,3]);
      for(const p of [leg.hip,leg.knee,leg.ankle])dot(p,color,3.5);
      const contactY=heel?leg.heelGroundY:leg.groundY;
      if(leg.contact)line([[leg.contactRange[0],contactY],[leg.contactRange[1],contactY]],color,3);
      if(heel) {
        line([leg.sole,[leg.sole[0],leg.sole[1]+leg.toeClearance]],color,1.2,[2,3]);
        dot(leg.heel,color,3);
      }
      if(toe||leg.clearance>1) {
        line([[leg.heel[0],leg.heelGroundY],leg.heel],color,1.2,[2,3]);
        dot(leg.sole,color,3);
      }
    }
    if(!panel.hidden) {
      for(const [name,p] of Object.entries(points)) {
        const selected=name===select.value,[x,y]=screen(p);
        const radius=(selected?8:6)*px;
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
        ctx.fillStyle=selected?'#275c54':'#fffdf1';ctx.fill();
        ctx.lineWidth=1.8*px;ctx.strokeStyle=selected?'#fffdf1':'#35665c';ctx.stroke();
        dot(p,selected?'#fffdf1':'#35665c',1.7);
      }
      syncEditor(engine);
    }
    const free=bearing===b.far?b.near:b.far;
    let contact=free.contactMode==='toe'?'另一脚尖点地':!free.contact?'另一脚离地':'双脚着地';
    const heels=[b.far,b.near].map(leg=>leg.contactMode==='heel');
    if(heels.some(Boolean))contact=(heels.every(Boolean)?'双':heels[0]?'画面左':'画面右')+'脚跟着地';
    const side=bearing===b.far?'画面左腿':'画面右腿';
    const load=Math.round(100*bearing.load);
    const weight=load===50?'双腿均分重量':side+'承重 '+load+'% · 承重膝屈 '+Math.round(bearing.kneeFlex)+'°';
    const info=contact+' · '+weight+' · '+(front==='far'?'画面左脚在前':'画面右脚在前')+' · 金线为重心';
    if(status.textContent!==info)status.textContent=info;
  }
  function attach(engine) {
    button.disabled=edit.disabled=false;
    for(const [name,entry] of Object.entries(engine.rig.handles))select.add(new Option(entry.label,name));
    function endDrag() {
      if(!drag) return;
      const id=drag.id;
      drag=null;
      if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      canvas.style.cursor='';
    }
    function showOverlay(show) {
      canvas.hidden=status.hidden=!show;
      button.setAttribute('aria-pressed',String(show));
      if(!show) setEditing(false);
      draw(engine);
    }
    function setEditing(active) {
      endDrag();
      panel.hidden=!active;
      canvas.classList.toggle('editing',active);
      edit.setAttribute('aria-pressed',String(active));
      if(active) {
        engine.setPlaying(false);
        showOverlay(true);
      } else draw(engine);
    }
    function hit(event) {
      const {x,y}=engine.point(event);
      const rect=canvas.getBoundingClientRect();
      let nearest=null,best=(event.pointerType==='touch'?21:14)*canvas.width/rect.width/engine.view.scale;
      for(const [name,point] of Object.entries(points)) {
        const d=Math.hypot(x-point[0],y-point[1]);
        if(d<best){nearest=name;best=d;}
      }
      return nearest;
    }
    button.addEventListener('click',()=>showOverlay(canvas.hidden));
    edit.addEventListener('click',()=>setEditing(panel.hidden));
    select.addEventListener('change',()=>draw(engine));
    for(const input of axes)input.addEventListener('input',()=>{
      engine.setHandle(select.value,Number(axes[0].value),Number(axes[1].value));
    });
    clear.addEventListener('click',()=>engine.setHandle(select.value,0,0));
    canvas.addEventListener('pointerdown',event=>{
      if(panel.hidden || drag || !event.isPrimary || event.button!==0)return;
      const name=hit(event);
      if(!name)return;
      engine.setPlaying(false);
      select.value=name;
      const offset=engine.motion.handles[name]||{x:0,y:0};
      drag={id:event.pointerId,name,origin:engine.point(event),offset};
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor='grabbing';draw(engine);
      event.preventDefault();
    });
    canvas.addEventListener('pointermove',event=>{
      if(!drag) {canvas.style.cursor=hit(event)?'grab':'';return;}
      if(event.pointerId!==drag.id)return;
      const point=engine.point(event);
      engine.setHandle(drag.name,Math.round(drag.offset.x+point.x-drag.origin.x),
        Math.round(drag.offset.y+point.y-drag.origin.y));
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture']) {
      canvas.addEventListener(event,e=>{if(e.pointerId===drag?.id)endDrag();});
    }
  }
  window.PortraitSupportView={attach,draw};
})();
