// The near flounce catches the key light while the sleeve behind the chest
// loses light. Compositing in UV space preserves the independent sleeve alpha.
(() => {
  'use strict';
  const clamp=v=>Math.max(0,Math.min(1,v));
  // Polar sections of the hanging and lifted sleeve, measured in the
  // humerus plane. The envelope runs behind the forearm. The painting's
  // alpha preserves the real opening and individual scallops of the hem.
  const radiusRatio=[
    1.176,1.283,1.344,1.408,1.499,1.532,1.404,1.245,1.187,1.248,1.322,1.328,
    1.276,1.132,1.025,.948,.893,.843,.784,.737,.741,.705,.667,.681,
    .730,.738,.737,.745,.774,.783,.771,.742,.733,.700,.688,.730,
    .788,.820,.831,.829,.771,.717,.696,.725,.846,.946,1.015,1.099
  ];
  function sleevePoint(x,y,out,i=0) {
    const dx=x-289,dy=y-458,n=radiusRatio.length;
    const phase=(Math.atan2(dy,dx)/(Math.PI*2)+1)*n;
    const ix=Math.floor(phase),t=phase-ix;
    const scale=radiusRatio[ix%n]*(1-t)+radiusRatio[(ix+1)%n]*t;
    // Lifted study coordinates; its upper arm is at a different angle.
    out[i]=298.024+scale*(1.61018*dx-.77780*dy);
    out[i+1]=638.107+scale*(.77311*dx+1.61302*dy);
  }
  function registeredSleeve(original,raised,front) {
    if(!original||!raised) return null;
    const dst=document.createElement('canvas');
    dst.width=original.width;dst.height=original.height;
    const ctx=dst.getContext('2d'),pixels=ctx.createImageData(dst.width,dst.height);
    let source=raised.ctx;
    if(front) {
      const cloth=document.createElement('canvas');cloth.width=raised.width;cloth.height=raised.height;
      source=cloth.getContext('2d');
      // Raised painting, local pixels. Trace the lip where the front white
      // flounce curls over the grey lining. The latter stays behind the arm.
      const lip=new Path2D('M0 0H228V211Q218 224 202 224Q200 212 197 199Q190 185 171 175Q150 164 137 163Q132 165 141 177Q153 194 132 186Q105 182 93 164Q84 151 99 141Q84 124 59 116Q43 108 34 117L15 139L0 120Z');
      source.clip(lip);source.drawImage(raised.surface,0,0);
    }
    const src=source.getImageData(0,0,raised.width,raised.height).data,xy=[0,0];
    for(let y=0;y<dst.height;y++) for(let x=0;x<dst.width;x++) {
      sleevePoint(original.x+x+.5,original.y+y+.5,xy);
      const u=xy[0]-raised.x-.5,v=xy[1]-raised.y-.5,ax=Math.floor(u),ay=Math.floor(v);
      if(ax<0||ay<0||ax>=raised.width-1||ay>=raised.height-1) continue;
      const fx=u-ax,fy=v-ay,k=(ay*raised.width+ax)*4,target=(y*dst.width+x)*4;
      const taps=[k,k+4,k+raised.width*4,k+(raised.width+1)*4];
      const weights=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy];
      let alpha=0;
      for(let j=0;j<4;j++) {weights[j]*=src[taps[j]+3];alpha+=weights[j];}
      if(!alpha)continue;
      for(let c=0;c<3;c++) {
        let pigment=0;
        for(let j=0;j<4;j++) pigment+=src[taps[j]+c]*weights[j];
        pixels.data[target+c]=pigment/alpha;
      }
      pixels.data[target+3]=alpha;
    }
    ctx.putImageData(pixels,0,0);
    return dst;
  }
  function contour(canvas) {
    const w=canvas.width,h=canvas.height;
    const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data,n=w*h;
    // Chamfer distances retain nearest paint for texels exposed as the cuff
    // changes shape. A moving narrow edge stays antialiased and opaque inside.
    function spread(inside) {
      const d=new Float32Array(n),nearest=new Int32Array(n);
      for(let i=0;i<n;i++){d[i]=(rgba[4*i+3]>=128)===inside?0:1e5;nearest[i]=i;}
      function visit(i,j,cost) {
        if(d[j]+cost<d[i]){d[i]=d[j]+cost;nearest[i]=nearest[j];}
      }
      for(const direction of [1,-1]) {
        const end=direction===1?n:-1;
        for(let i=direction===1?0:n-1;i!==end;i+=direction) {
          if(!d[i])continue;
          const x=i%w,prior=i-direction*w;
          const prev=direction>0?x>0:x<w-1,next=direction>0?x<w-1:x>0;
          if(prev)visit(i,i-direction,1);
          if(prior>=0&&prior<n){
            visit(i,prior,1);
            if(prev)visit(i,prior-direction,Math.SQRT2);
            if(next)visit(i,prior+direction,Math.SQRT2);
          }
        }
      }
      return {d,nearest};
    }
    const fill=spread(true),paper=spread(false),distance=new Float32Array(n),paint=new Uint8ClampedArray(n*3);
    for(let i=0;i<n;i++){
      const a=rgba[4*i+3]/255;
      distance[i]=a>.02&&a<.98?a-.5:a>=.5?paper.d[i]-.5:.5-fill.d[i];
      const base=4*(a>.26?i:fill.nearest[i]);
      for(let c=0;c<3;c++)paint[3*i+c]=rgba[base+c];
    }
    const top=new Float32Array(w),bottom=new Float32Array(w);
    for(let x=0;x<w;x++){
      let first=h,last=-1;
      for(let y=0;y<h;y++)if(rgba[4*(y*w+x)+3]>=96){first=Math.min(first,y);last=y;}
      top[x]=first;bottom[x]=last;
    }
    // The sharp reversals at the folded lip are pigment boundaries. Let the
    // surrounding cloth carry them smoothly through the intermediate poses.
    function smoothEdge(edge) {
      return Float32Array.from(edge,(value,x)=>{
        if(bottom[x]<=top[x])return value;
        let total=0,sum=0;
        for(let k=Math.max(0,x-4);k<=Math.min(w-1,x+4);k++){
          if(bottom[k]<=top[k])continue;
          const weight=5-Math.abs(k-x);total+=weight;sum+=weight*edge[k];
        }
        return sum/total;
      });
    }
    return {distance,paint,top:smoothEdge(top),bottom:smoothEdge(bottom)};
  }
  function morphCuff(ctx,source,goal,pixels,weight,garment,fromPaint=source,toPaint=goal) {
    const data=pixels.data,w=pixels.width,h=pixels.height;
    for(let x=0;x<w;x++){
      const oldTop=fromPaint.top[x],newTop=toPaint.top[x];
      const oldHeight=fromPaint.bottom[x]-oldTop,newHeight=toPaint.bottom[x]-newTop;
      const warp=oldHeight>3&&newHeight>3;
      const top=oldTop+(newTop-oldTop)*weight,height=oldHeight+(newHeight-oldHeight)*weight;
      for(let y=0;y<h;y++){
        const i=y*w+x,k=i*4;
        // Register both painted hems at the current opening before sampling
        // their folds. This moves a crisp lip instead of smearing its pigment
        // into the strip of material that opens between the endpoint poses.
        const v=warp?(y-top)/height:0;
        // A sleeve rolls from top to hem. The chest has a sewn-on shoulder
        // strap: its ink stays fixed above the seam as the front gathers move.
        const chest=garment&&(garment.id==='bodice'||garment.id==='neckline');
        const fabric=chest?clamp((y+garment.y-411)/33):1;
        const oy=warp?Math.max(0,Math.min(h-1,y+fabric*(oldTop+v*oldHeight-y))):y;
        const ny=warp?Math.max(0,Math.min(h-1,y+fabric*(newTop+v*newHeight-y))):y;
        const oi=Math.floor(oy)*w+x,ni=Math.floor(ny)*w+x;
        const oj=Math.min(oi+w,(h-1)*w+x),nj=Math.min(ni+w,(h-1)*w+x);
        const of=oy-Math.floor(oy),nf=ny-Math.floor(ny);
        const from=source.distance[oi]+(source.distance[oj]-source.distance[oi])*of;
        const to=goal.distance[ni]+(goal.distance[nj]-goal.distance[ni])*nf;
        const d=from+(to-from)*weight;
        const alpha=clamp(d+.5);
        data[k+3]=Math.round(alpha*255);
        if(!alpha)continue;
        // The upper gathers turn first, then the lip rolls over the lining.
        // Paint the folds from one side of this roll at a time. Inside an
        // opening only the state containing cloth can supply its local pigment.
        const row=y/h,column=x/w;
        const local=clamp((weight-.20-.29*row-.12*(1-column))/.18);
        let ink=local*local*(3-2*local);
        const insideOld=fromPaint.distance[oi]+(fromPaint.distance[oj]-fromPaint.distance[oi])*of;
        const insideNew=toPaint.distance[ni]+(toPaint.distance[nj]-toPaint.distance[ni])*nf;
        if(insideOld<0)ink=1-(1-ink)*clamp(1+insideOld/2);
        if(insideNew<0)ink*=clamp(1+insideNew/2);
        for(let c=0;c<3;c++){
          const a=fromPaint.paint[oi*3+c]+(fromPaint.paint[oj*3+c]-fromPaint.paint[oi*3+c])*of;
          const b=toPaint.paint[ni*3+c]+(toPaint.paint[nj*3+c]-toPaint.paint[ni*3+c])*nf;
          data[k+c]=a+(b-a)*ink;
        }
      }
    }
    ctx.putImageData(pixels,0,0);
  }
  // The two skin caps, neckline and flounces meet in the same illustration
  // coordinates. Share one light field there so it crosses the cut seams.
  const lightLeft=244,lightTop=316;
  function shoulderLight(ctx,yaw) {
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    if(!yaw)return;
    const strength=clamp(Math.abs(yaw)*2.4);
    ctx.save();ctx.translate(-lightLeft,-lightTop);
    function glaze(x,y,rx,ry,color,opacity) {
      ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
      const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
      gradient.addColorStop(0,'rgba('+color+','+opacity+')');
      gradient.addColorStop(.43,'rgba('+color+','+opacity*.77+')');
      gradient.addColorStop(1,'rgba('+color+',0)');
      ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }
    for(const side of [-1,1]) {
      const near=side*yaw<0,capX=side<0?321:534;
      if(near) {
        glaze(capX+side*(4+8*strength),367,37,31,'255,250,227',.23*strength);
        glaze(capX-side*16,403,34,35,'143,102,111',.12*strength);
      } else {
        glaze(capX+side*(13+8*strength),378,49,48,'133,101,129',.27*strength);
        glaze(capX-side*12,357,35,22,'255,245,227',.10*strength);
      }
    }
    ctx.restore();
  }
  function sleeveShadow(part,far) {
    const top=(far?453:482)-part.y,bottom=Math.min(part.height,(far?601:641)-part.y);
    const strip=()=>{
      const canvas=document.createElement('canvas');canvas.width=part.width;canvas.height=bottom-top;
      return canvas;
    };
    const plates=new Map();
    function lit(source,drawn=false){
      if(plates.has(source))return plates.get(source);
      const result=strip(),ctx=result.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(source,0,-top);
      const pixels=ctx.getImageData(0,0,result.width,result.height),d=pixels.data;
      for(let y=0;y<result.height;y++){
        const zone=clamp(y/29)*clamp((result.height-y)/27);
        // The flexed elbow has its own painted crease and already receives
        // light outside the lifted cuff.
        const underCuff=drawn?1-clamp((part.y+top+y-512)/38):1;
        for(let x=0;x<result.width;x++){
          const i=4*(y*result.width+x);
          if(!d[i+3])continue;
          const pigment=clamp((d[i]-d[i+1]-15)/39)*clamp((d[i]-165)/58);
          const gain=.86*zone*pigment*underCuff;
          d[i]+=gain*Math.max(0,254-d[i]);d[i+1]+=gain*Math.max(0,234-d[i+1]);
          d[i+2]+=gain*Math.max(0,230-d[i+2]);
        }
      }
      ctx.putImageData(pixels,0,0);plates.set(source,result);return result;
    }
    const original=strip(),exposed=strip();
    let oldKey=null,oldLevel=0;
    return (lift,weight)=>{
      const t=clamp((lift-29)/46),level=Math.round(24*t*t*(3-2*t)*weight);
      const key=part.offerArt?.revision??0;
      if(level===oldLevel&&(level===0||oldKey===key))return;
      if(oldKey!==key) {
        const backup=original.getContext('2d');
        backup.clearRect(0,0,original.width,original.height);backup.drawImage(part.surface,0,-top);
        // Cache the four endpoint paintings, so a moving camera elbow never
        // needs a pixel readback for an intermediate skin tone.
        const c=exposed.getContext('2d'),art=part.offerArt;
        c.clearRect(0,0,exposed.width,exposed.height);c.drawImage(lit(art?.base||part.surface),0,0);
        if(art){
          c.save();c.globalCompositeOperation='source-atop';
          if(art.key){c.globalAlpha=art.key/48;c.drawImage(lit(art.offer),0,0);}
          if(art.elbowLevel){
            c.globalAlpha=Math.abs(art.elbowLevel)/48;
            c.drawImage(lit(art.elbowLevel>0?art.elbowUp:art.elbowDown,true),0,0);
          }
          c.restore();
        }
        oldKey=key;
      }
      const ctx=part.ctx;
      ctx.save();ctx.clearRect(0,top,part.width,bottom-top);
      ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1-level/24;ctx.drawImage(original,0,top);
      ctx.globalAlpha=level/24;ctx.drawImage(exposed,0,top);ctx.restore();
      oldLevel=level;part.dirty=true;
    };
  }
  function create(parts) {
    const light=document.createElement('canvas');light.width=366;light.height=124;
    const lightCtx=light.getContext('2d');
    let lastLight=0;
    const sleeve=parts.find(p=>p.id==='sleeveFar'),raisedArt=parts.find(p=>p.id==='greetSleeve');
    const fabrics=parts.filter(p=>p.id.startsWith('sleeve')||p.id==='bodice'||p.id==='neckline').map(p=>{
      const base=document.createElement('canvas');
      base.width=p.width;base.height=p.height;base.getContext('2d').drawImage(p.surface,0,0);
      let target=p.id.startsWith('sleeveFar')?registeredSleeve(sleeve,raisedArt,p.id==='sleeveFar'):null;
      if(p.liftImage){
        target=document.createElement('canvas');target.width=p.width;target.height=p.height;
        target.getContext('2d').drawImage(p.liftImage,0,0);
      }
      let bind=null;
      if(p.bindImage){
        bind=document.createElement('canvas');bind.width=p.width;bind.height=p.height;
        const ctx=bind.getContext('2d');
        if(p.clipPath){
          ctx.translate(-p.x,-p.y);ctx.clip(new Path2D(p.clipPath));ctx.translate(p.x,p.y);
        }
        ctx.drawImage(p.bindImage,...(p.bindOffset||[0,0]));
      }
      const ink=document.createElement('canvas');ink.width=p.width;ink.height=p.height;
      return {p,base,bind,ink,shape:null,last:null,target,goal:target?contour(target):null,
        bindContour:bind?contour(bind):null,contour:bind||target?contour(base):null,
        pixels:bind||target?p.ctx.createImageData(p.width,p.height):null};
    });
    // The skin layer is independent of the garment atlas. Cache just its
    // top strip; a chest turn never re-rasterizes the wrist or fingers.
    const capIds=new Set(['armFar','armNear','axillaFar','axillaNear','greetShoulder']);
    const skinCaps=parts.filter(p=>capIds.has(p.id)&&p.y<429).map(p=>{
      const ink=document.createElement('canvas');ink.width=p.width;
      ink.height=Math.min(p.height,439-p.y);
      ink.getContext('2d').drawImage(p.surface,0,0);
      return {p,ink,last:0};
    });
    const elbowSkin=parts.filter(p=>['armFar','armNear','forearmFarFront','forearmNearFront'].includes(p.id))
      .map(p=>({side:p.id.includes('Far')?'farUpper':'nearUpper',draw:sleeveShadow(p,p.id.includes('Far'))}));
    // Both passes depict one piece of fabric. Use the full sleeve to
    // register the paint; its front cut controls only which side of the arm
    // a texel occupies. Separate registrations create duplicate fold lines.
    const byId=new Map(fabrics.map(f=>[f.p.id,f]));
    for(const f of fabrics)f.fabric=byId.get(f.p.id+'Inner')||f;
    return pose=>{
      for(const skin of elbowSkin){
        const segment=pose.gesture?.capture?.[skin.side];
        skin.draw(segment?.lift||0,segment?.weight||0);
      }
      const yaw=pose.spine?.chestSin||0;
      const lightStep=Math.round(yaw*32);
      if(lightStep!==lastLight) {
        shoulderLight(lightCtx,lightStep/32);
        lastLight=lightStep;
      }
      for(const cap of skinCaps) {
        const revision=cap.p.offerArt?.revision||0;
        if(cap.last===lightStep&&(!lightStep||cap.revision===revision))continue;
        cap.last=lightStep;cap.revision=revision;
        const {p,ink}=cap,ctx=p.ctx;
        ctx.save();ctx.clearRect(0,0,ink.width,ink.height);ctx.drawImage(ink,0,0);
        ctx.beginPath();ctx.rect(0,0,ink.width,ink.height);ctx.clip();
        ctx.globalCompositeOperation='source-atop';
        if(lightStep)ctx.drawImage(light,lightLeft-p.x,lightTop-p.y);
        ctx.restore();p.dirty=true;
      }
      // The original three scored pieces meet exactly in the held drawing.
      // As either arm leaves that pose, roll the folds onto the articulated
      // sleeve and its lining before the upper arm enters the cuff opening.
      const arms=pose.bones?.arms;
      const joints=pose.joints||{};
      const travel=clamp(Math.max(pose.release||0,(arms?.far?.raise||0)*3,
        Math.abs(arms?.far?.du||0)*1.7,Math.abs(arms?.near?.du||0)*1.7,
        Math.abs(joints.clavicleFar||0),Math.abs(joints.clavicleNear||0),
        Math.abs(joints.shoulderTwistFar||0),Math.abs(joints.shoulderTwistNear||0)));
      const split=Math.round(travel*travel*(3-2*travel)*32)/32;
      for(const fabric of fabrics){
        const {p,base}=fabric,far=p.id.startsWith('sleeveFar'),sleeve=p.id.startsWith('sleeve');
        const inner=p.id.endsWith('Inner'),arm=pose.bones?.arms[far?'far':'near'];
        const lift=sleeve?clamp(Math.abs(arm?.du||0)/.72):0;
        const side=far?1:-1;
        const signed=side*yaw;
        const raised=fabric.target?Math.round(128*(far?window.PortraitRig.greetingWeight(pose):(arm?.sleeveMix||0)))/128:0;
        const shape=(fabric.bind?split:1)+'/'+raised;
        const key=Math.round(yaw*32)+'/'+Math.round(lift*24)+'/'+shape;
        if(key===fabric.last)continue;
        fabric.last=key;
        const ctx=p.ctx,w=p.width,h=p.height;
        ctx.save();ctx.setTransform(1,0,0,1,0,0);
        ctx.clearRect(0,0,w,h);
        if(fabric.shape!==shape){
          const c=fabric.ink.getContext('2d');
          c.clearRect(0,0,w,h);
          if(raised===1)c.drawImage(fabric.target,0,0);
          else if(raised>0)morphCuff(c,fabric.contour,fabric.goal,fabric.pixels,raised,p,fabric.fabric.contour,fabric.fabric.goal);
          else if(!fabric.bind||split===1)c.drawImage(base,0,0);
          else if(split===0)c.drawImage(fabric.bind,0,0);
          else morphCuff(c,fabric.bindContour,fabric.contour,fabric.pixels,split,p,fabric.fabric.bindContour,fabric.fabric.contour);
          fabric.shape=shape;
        }
        ctx.drawImage(fabric.ink,0,0);
        ctx.globalCompositeOperation='source-atop';
        if(sleeve){
          const gradient=ctx.createLinearGradient(far?0:w,h*.25,far?w:0,h*.86);
          // A lifted sleeve exposes its dim back rim. The convex outside
          // retains a narrow highlight towards the light-facing shoulder.
          const rear=clamp(-signed*1.65);
          gradient.addColorStop(0,'rgba(255,251,244,'+clamp(.13*Math.max(0,signed)+.055*lift)+')');
          gradient.addColorStop(.44,'rgba(123,119,141,'+clamp(rear*.09)+')');
          gradient.addColorStop(1,'rgba(87,85,112,'+clamp(rear*.25+lift*(inner?.21:.07))+')');
          ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
        }else if(Math.abs(yaw)>.005){
          const g=ctx.createLinearGradient(yaw>0?68:320,0,yaw>0?320:68,0);
          const strength=Math.abs(yaw);
          g.addColorStop(0,'rgba(255,252,241,'+strength*.20+')');
          g.addColorStop(.52,'rgba(151,138,149,0)');
          g.addColorStop(1,'rgba(109,97,124,'+strength*.38+')');
          ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
        }
        if(lightStep)ctx.drawImage(light,lightLeft-p.x,lightTop-p.y);
        ctx.restore();p.dirty=true;
      }
    };
  }
  window.PortraitGarment={create,sleevePoint};
})();
