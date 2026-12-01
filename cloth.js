// Canonical skirt coordinates are pixels on the original 736 × 1863 portrait.
(() => {
  'use strict';
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  function ramp(a,b,x) {
    const k=clamp((x-a)/(b-a));
    return k*k*(3-2*k);
  }

  // The lifted side of the garment has more slack to release. The waist stays
  // attached as the pinch travels down and inwards and the far hem settles last.
  function drop(x,y,out,i=0) {
    const lower=ramp(565,1148,y);
    const near=ramp(360,661,x);
    const gathered=ramp(578,815,y)*(1-ramp(915,1158,y));
    out[i]=(0.082*(365-x)-24*near)*lower-37*near*gathered
      +52*ramp(665,735,x)*ramp(738,941,y);
    out[i+1]=(52+79*near)*lower+46*near*gathered;
  }

  const models=new WeakMap();
  function makeCanvas(w,h) {
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=h;
    return canvas;
  }
  function blur(field,w,h) {
    const line=new Float32Array(field.length), result=new Float32Array(field.length);
    const weights=[1,4,6,4,1];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      let sum=0;
      for(let d=-2;d<=2;d++) sum+=field[y*w+clamp(x+d,0,w-1)]*weights[d+2];
      line[y*w+x]=sum/16;
    }
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      let sum=0;
      for(let d=-2;d<=2;d++) sum+=line[clamp(y+d,0,h-1)*w+x]*weights[d+2];
      result[y*w+x]=sum/16;
    }
    return result;
  }

  // Extract the slow changes in painted fold brightness. Normalized convolution
  // avoids treating the transparent space around the skirt as black fabric.
  // Each source is read once on initialization, at lighting-map resolution.
  function foldField(image,w,h) {
    const c=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});
    c.imageSmoothingQuality='high';
    c.drawImage(image,0,0,w,h);
    const rgba=c.getImageData(0,0,w,h).data;
    let light=new Float32Array(w*h), alpha=new Float32Array(w*h);
    for(let i=0;i<w*h;i++) {
      alpha[i]=rgba[4*i+3]/255;
      light[i]=alpha[i]*(.24*rgba[i*4]+.65*rgba[i*4+1]+.11*rgba[i*4+2]);
    }
    light=blur(light,w,h);
    alpha=blur(alpha,w,h);
    const fine=new Float32Array(w*h);
    for(let i=0;i<fine.length;i++) fine[i]=alpha[i]>.015 ? light[i]/alpha[i] : 234;
    for(let pass=0;pass<3;pass++) {
      light=blur(light,w,h);
      alpha=blur(alpha,w,h);
    }
    const broad=new Float32Array(w*h);
    for(let i=0;i<broad.length;i++) broad[i]=alpha[i]>.015 ? light[i]/alpha[i] : 234;
    return {fine,broad};
  }
  function sample(field,w,h,x,y) {
    x=clamp(x,0,w-1); y=clamp(y,0,h-1);
    const ix=Math.floor(x), iy=Math.floor(y);
    const right=Math.min(w-1,ix+1), below=Math.min(h-1,iy+1);
    return mix(mix(field[iy*w+ix],field[iy*w+right],x-ix),
      mix(field[below*w+ix],field[below*w+right],x-ix),y-iy);
  }
  // The ruffle seam rises towards the gripping fingers. Corresponding points
  // on the loose UV atlas sit lower. Register both this seam and the outside
  // silhouette before fading the fold ink, so the mid-pose is still solid silk.
  const ruffles=[
    [[4,1032],[52,1015],[105,1025],[165,1028],[203,1027],[245,1053],[300,1047],
      [358,1041],[406,1040],[459,1011],[484,1015],[506,974],[541,948],[581,915],
      [610,887],[642,834],[672,855],[704,920],[736,1028]],
    [[4,1050],[52,1013],[96,1010],[135,1027],[178,1025],[213,1040],[255,1047],
      [307,1040],[352,1045],[395,1047],[440,1030],[505,987],[548,984],[601,953],
      [646,932],[683,922],[706,917],[736,970]]
  ];
  function seamHeight(guide,x) {
    for(let i=1;i<guide.length;i++) {
      if(x<=guide[i][0]) {
        const [ax,ay]=guide[i-1], [bx,by]=guide[i];
        return mix(ay,by,clamp((x-ax)/(bx-ax)));
      }
    }
    return guide[guide.length-1][1];
  }
  function silhouette(alpha,w,h) {
    const top=new Int16Array(w),bottom=new Int16Array(w);
    let left=w,right=0;
    for(let x=0;x<w;x++) {
      let start=0,first=h,last=0,extent=0;
      for(let y=0;y<=h;y++) {
        if(y<h && alpha[y*w+x]>70) continue;
        if(y-start>extent) {first=start;last=y;extent=y-start;}
        start=y+1;
      }
      top[x]=first;bottom[x]=last;
      if(last-first>3) {left=Math.min(left,x);right=Math.max(right,x+1);}
    }
    return {top,bottom,left,right};
  }
  function knots(mask,part,x,index) {
    const col=clamp(Math.floor(x),mask.left,mask.right-1);
    const top=Math.max(0,mask.top[col]-2), bottom=Math.min(part.height,mask.bottom[col]+2);
    const seam=clamp(seamHeight(ruffles[index],part.x+x)-part.y,top+.1,bottom-.1);
    // Never warp the original waist seam into the folds below it.
    const waist=clamp(625-part.y,top,seam);
    return [top,waist,seam,bottom];
  }
  function strips(part,held,loose) {
    const output=[];
    const mapped=x=>x<58 ? mix(loose.left,58,clamp((x-held.left)/(58-held.left))) :
      x>650 ? mix(650,loose.right,clamp((x-650)/(held.right-650))) : x;
    for(let x=held.left;x<held.right;x+=2) {
      const next=Math.min(x+2,held.right), a=mapped(x),b=mapped(next);
      output.push({edges:[[x,next],[a,b]],bands:[
        knots(held,part,(x+next)*.5,0),knots(loose,part,(a+b)*.5,1)]});
    }
    return output;
  }
  function registrationFrame(part,m,step) {
    if(step===0) return part.image;
    if(step===16) return m.releasedImage;
    if(m.frames.has(step)) return m.frames.get(step);
    const t=step/16, canvas=makeCanvas(part.width,part.height);
    const c=canvas.getContext('2d');
    for(let side=0;side<2;side++) {
      const texture=side ? m.releasedImage : part.image;
      c.globalCompositeOperation=side ? 'lighter' : 'source-over';
      for(const strip of m.strips) {
        const [a,b]=strip.edges[side], bands=strip.bands[side];
        const dx=Math.round(mix(strip.edges[0][0],strip.edges[1][0],t));
        const dx2=Math.round(mix(strip.edges[0][1],strip.edges[1][1],t));
        if(dx2<=dx || b-a<.01) continue;
        // The tension disappears at the gripping side first and travels across
        // the silk. Fold ink clears locally as each trough turns away from light.
        const across=clamp((dx+.5)/part.width);
        const ink=ramp(.04+.46*(1-across),.46+.44*(1-across),t);
        c.globalAlpha=side ? ink : 1-ink;
        if(c.globalAlpha<=.001) continue;
        const shared=strip.bands[0].map((y,i)=>Math.round(mix(y,strip.bands[1][i],t)));
        for(let i=0;i<3;i++) {
          const srcHeight=bands[i+1]-bands[i], destHeight=shared[i+1]-shared[i];
          if(srcHeight<=.05 || destHeight<=0) continue;
          c.drawImage(texture,a,bands[i],b-a,srcHeight,dx,shared[i],dx2-dx,destHeight);
        }
      }
    }
    // Only the two neighbouring samples are needed for continuous playback.
    // Keep recent ones as well for a user reversing direction mid-release.
    if(m.frames.size>=5) m.frames.delete(m.frames.keys().next().value);
    m.frames.set(step,canvas);
    return canvas;
  }
  function init(part,releasedImage) {
    if(!part || !releasedImage) return;
    const w=100,h=Math.round(w*part.height/part.width);
    const canvas=makeCanvas(w,h), ctx=canvas.getContext('2d');
    const fields=[foldField(part.image,w,h),foldField(releasedImage,w,h)];
    const mask=(image,alpha)=>{
      if(!alpha) {
        const c=makeCanvas(part.width,part.height).getContext('2d',{willReadFrequently:true});
        c.drawImage(image,0,0,part.width,part.height);
        const rgba=c.getImageData(0,0,part.width,part.height).data;
        alpha=new Uint8Array(part.width*part.height);
        for(let i=0;i<alpha.length;i++) alpha[i]=rgba[i*4+3];
      }
      return silhouette(alpha,part.width,part.height);
    };
    const masks=[mask(part.image,part.alpha),mask(releasedImage,part.releaseAlpha)];
    models.set(part,{releasedImage,w,h,canvas,ctx,fields,pixels:ctx.createImageData(w,h),key:'',
      strips:strips(part,masks[0],masks[1]),frames:new Map()});
  }

  function movedLight(field,index,w,h,x,y,dx,dy) {
    const near=sample(field.fine,w,h,x-dx,y-dy)-field.fine[index];
    const wide=sample(field.broad,w,h,x-dx*1.8,y-dy*1.8)-field.broad[index];
    return .84*near+.40*wide;
  }
  function relight(part,model,pose,release) {
    const {w,h,fields,pixels}=model;
    const p=pose.puff||0, d=pose.drift||0, hem=pose.hem||0;
    const waist=pose.jointWaist||0, flutter=pose.flutter||0, time=pose.phase||0;
    // Under tension the main troughs shift diagonally across the front. Wind
    // pushes shadows sideways, while shorter undulations reach the ruffled hem.
    const dx=w/part.width, dy=h/part.height, bytes=pixels.data;
    const waves=new Float32Array(w);
    for(let x=0;x<w;x++) waves[x]=Math.sin(x*.135-time*2.35)*flutter;
    const field=fields[0], other=fields[1];
    for(let y=0;y<h;y++) {
      const height=y/(h-1), lower=ramp(.025,1,height), ruffle=ramp(.58,.91,height);
      for(let x=0;x<w;x++) {
        const i=y*w+x, side=x/(w-1)-.5;
        const horizontal=(13*d+13*hem*ruffle+13*p*(.32+side*1.2)+8*waist+8*waves[x]*ruffle)*lower*dx;
        const vertical=(-20*p*(.56+side*.65)-7*d*side-5*waist*side+5*waves[x]*ruffle)*lower*dy;
        const held=release<1 ? movedLight(field,i,w,h,x,y,horizontal,vertical) : 0;
        const loose=release>0 ? movedLight(other,i,w,h,x,y,horizontal,vertical) : 0;
        const luminance=mix(field.fine[i],other.fine[i],release);
        const delta=clamp(mix(held,loose,release),-30,27);
        const lighter=delta>0, k=4*i;
        bytes[k]=lighter?255:67; bytes[k+1]=lighter?254:67; bytes[k+2]=lighter?250:82;
        const distance=lighter ? Math.max(16,254-luminance) : Math.max(32,luminance-67);
        bytes[k+3]=Math.round(255*clamp(Math.abs(delta)/distance,0,lighter?.47:.29));
      }
    }
    model.ctx.putImageData(pixels,0,0);
  }

  function draw(part,pose) {
    const m=models.get(part);
    if(!m) return false;
    const release=clamp(pose.release||0);
    const signature=[Math.round(release*120), Math.round((pose.puff||0)*30),
      Math.round((pose.drift||0)*27),Math.round((pose.hem||0)*27),
      Math.round((pose.jointWaist||0)*28),Math.round((pose.flutter||0)*18),
      (pose.flutter||0)>.025?Math.floor((pose.phase||0)*20):0].join('/');
    if(m.key===signature) return false;
    m.key=signature;
    const ctx=part.ctx;
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,part.width,part.height);
    ctx.globalCompositeOperation='source-over';
    const frame=release*16;
    const near=Math.floor(frame), far=Math.ceil(frame), fraction=frame-near;
    ctx.globalAlpha=1-fraction;
    ctx.drawImage(registrationFrame(part,m,near),0,0,part.width,part.height);
    if(fraction>0) {
      // Add premultiplied contributions so common opaque cloth stays opaque.
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=fraction;
      ctx.drawImage(registrationFrame(part,m,far),0,0,part.width,part.height);
    }
    if(Math.abs(pose.puff||0)+Math.abs(pose.drift||0)+Math.abs(pose.hem||0)+
        Math.abs(pose.jointWaist||0)+Math.abs(pose.flutter||0)>.008) {
      relight(part,m,pose,release);
      ctx.globalCompositeOperation='source-atop';
      ctx.globalAlpha=1;
      ctx.imageSmoothingEnabled=true;
      ctx.drawImage(m.canvas,0,0,part.width,part.height);
    }
    ctx.restore();
    part.dirty=true;
    return true;
  }
  window.PortraitCloth={drop,init,draw};
})();
