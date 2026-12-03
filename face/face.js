// The measurements and contours in this file belong to the 736 × 1863 portrait.
(() => {
  "use strict";
  const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
  const mix = (a, b, t) => a + (b - a) * t;
  function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  function sampleCurve(points, x) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (x < b[0]) return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0])));
    }
    return points[points.length - 1][1];
  }
  const makeCanvas = (w, h) => Object.assign(document.createElement("canvas"), {width:w, height:h});
  let art;

  // top and bottom track the rest opening, in image coordinates. The fringe
  // boundary keeps individual bang tips in front of the eyelids during a wink.
  const left = {
    rect:[344,157,67,55], span:[349.7,405.9], lid:[194.05,192.35,3.7],
    top:[[349,181.7],[354,179.3],[363,177.4],[373,176.6],[382,177.2],[390,178.1],[398,181.2],[406,184.4]],
    bottom:[[349,182.8],[354,196.5],[361,202.5],[369,204.5],[379,205.3],[388,203.6],[398,197.1],[406,184.6]],
    fringe:[[345,163],[388,163],[393,164.3],[397,166.2],[399.6,168.9],[403,170.3],[406.7,171.9],[410,173.7]],
    cheekEdge:[[158,356.0],[166,353.0],[175,350.9],[184,349.4],[192,348.1],[203,347.9],[212,349.9],[216,351.6]],
    cheekRow:212, lowerFade:[203,209.4], outer:"left"
  };
  const right = {
    rect:[437,159,66,50], span:[443.2,498.3], lid:[190.9,190.6,3.9],
    top:[[442,183.5],[450,179.7],[459,177.6],[468,176.8],[478,176.5],[488,176.2],[494,176.5],[499,178]],
    bottom:[[442,183.5],[450,193.4],[458,199.1],[469,201.6],[480,201.8],[488,199.7],[495,195.7],[499,178.5]],
    fringe:[[438,176.4],[443,175.1],[447,176.1],[448,173.0],[451,172.6],[455.7,174.9],[454.3,171.4],
      [458.4,172.5],[457.7,169.1],[461.5,171.0],[460.2,168.0],[465.7,170.0],[464.7,167.8],
      [471.7,169.3],[470,166.9],[475.5,169.0],[474.3,166.3],[480.8,168.5],[481.6,167.5],
      [486,169.0],[484.9,166.6],[490.6,165.2],[496,165.3],[501,166.8]],
    cheekEdge:[[159,496.3],[167,497.4],[177,498.2],[186,498.2],[199,497.0],[209,496.0],[216,494.5]],
    cheekRow:212, lowerFade:[200.6,206.7], outer:"right"
  };

  // Use a polygon for the fringe because the ends of the hair strands can
  // double back. A simple height field would erase those fine points.
  function fringeMask(config) {
    const [x,y,w,h] = config.rect;
    const canvas = makeCanvas(w,h);
    const ctx = canvas.getContext("2d");
    ctx.translate(-x,-y);
    ctx.beginPath();
    ctx.moveTo(x,config.fringe[0][1]);
    for (const p of config.fringe) ctx.lineTo(...p);
    ctx.lineTo(x+w,y+h);
    ctx.lineTo(x,y+h);
    ctx.closePath();
    ctx.fill();
    return ctx.getImageData(0,0,w,h).data;
  }

  function createEye(config, pixel) {
    const [x,y,w,h] = config.rect;
    const canvas = makeCanvas(w,h);
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(w,h);
    const pigment = new Uint8ClampedArray(w*h*3);
    const weights = new Float32Array(w*h);
    const gazeWeights = new Float32Array(w*h);
    const original = new Uint8ClampedArray(w*h*3);
    const cols = [];
    const fringe = fringeMask(config);
    const smoothPixel = (sx,sy,k) =>
      (pixel(sx-1,sy,k)+2*pixel(sx,sy,k)+pixel(sx+1,sy,k))*.25;
    for (let col=0; col<w; col++) {
      const px=x+col+.5, [a,b]=config.span;
      const u=clamp((px-a)/(b-a));
      const bulge=Math.sin(u*Math.PI);
      const atEdge=smooth(a-1.6,a+2.8,px)*(1-smooth(b-2.4,b+2.2,px));
      const limit=sampleCurve(config.top,px);
      const base=sampleCurve(config.bottom,px);
      const shut=mix(config.lid[0],config.lid[1],u)-bulge*config.lid[2];
      const taper=Math.pow(Math.max(0,bulge),.63);
      cols.push({limit,base,shut,taper});
      for (let row=0; row<h; row++) {
        const py=y+row+.5, i=row*w+col;
        const cheekX=sampleCurve(config.cheekEdge,py);
        const atHair=config.outer==="left" ? px-cheekX : cheekX-px;
        const insideFace=smooth(-.75,1,atHair);
        const atTip=config.outer==="left" ? 1-smooth(b-.2,b+3,px) : smooth(a-3.5,a+.8,px);
        const lower=1-smooth(config.lowerFade[0],config.lowerFade[1],py);
        const browFade=smooth(limit-13.8,limit-8.2,py);
        weights[i]=fringe[i*4+3]/255*insideFace*atTip*lower*browFade;
        gazeWeights[i]=atEdge*smooth(limit-.5,limit+5.7,py)*(1-smooth(base-1.7,base+1.6,py));
        // Follow the silhouette into the lower cheek when sampling skin.
        // This carries the original shadow alongside the hair edge up to the lid.
        const offset = sampleCurve(config.cheekEdge,config.cheekRow)-cheekX;
        const cheekSample=px+offset;
        const edgeShadow=1-smooth(2,10,atHair);
        for (let k=0;k<3;k++) {
          let cheek=0;
          for (const [dy,weight] of [[-3,1],[0,2],[3,1]]) {
            const rowY=config.cheekRow+dy;
            const guideX=px+sampleCurve(config.cheekEdge,rowY)-cheekX;
            cheek+=smoothPixel(guideX,rowY,k)*weight*.25;
          }
          const forehead=config.outer==="left" ? smoothPixel(clamp(px+3,356,389),162.5,k) :
            mix(smoothPixel(442,188.5,k),smoothPixel(489,161.5,k),smooth(452,485,px));
          const skin=mix(forehead,cheek,.22+.78*smooth(165,config.cheekRow,py));
          const grain=(pixel(cheekSample,config.cheekRow+((row+col)%3),k)-cheek)*.07;
          pigment[i*3+k]=mix(skin,cheek,edgeShadow*.85)+grain;
          original[i*3+k]=pixel(px,py,k);
        }
      }
    }
    return {config, canvas,ctx,pixels,pigment,original,weights,gazeWeights,cols};
  }

  window.createFaceArt = function createFaceArt(image, headRect = {x:0,y:0,width:736,height:1863}) {
    // Work from a small immutable reference, independent of the mutable head texture.
    const region={x:330,y:146,w:181,h:132};
    const canvas=makeCanvas(region.w,region.h);
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(image,headRect.x-region.x,headRect.y-region.y,headRect.width,headRect.height);
    const data=ctx.getImageData(0,0,region.w,region.h).data;
    const pixel=(x,y,k) => data[(clamp(Math.floor(y)-region.y,0,region.h-1)*region.w+
      clamp(Math.floor(x)-region.x,0,region.w-1))*4+k];
    return {left:createEye(left,pixel),right:createEye(right,pixel),mouth:createMouth(pixel)};
  };

  window.initFace = (image,headRect) => {art=window.createFaceArt(image,headRect);};

  function renderEye(ctx,eye,close,gazeX,gazeY,smile) {
    const hasGaze=Math.abs(gazeX)+Math.abs(gazeY)>.002;
    if (!hasGaze && close<.001 && smile<.001) return;
    const t=smooth(0,1,close), repair=smooth(0,.23,close);
    const {config,pixels,pigment,original,weights,gazeWeights,cols}=eye;
    const [x,y,w,h]=config.rect, bytes=pixels.data;
    // A single tapered lash approaches the moving aperture. At full closure
    // there is no lower stroke or iris rim left beneath it.
    for(let col=0;col<w;col++) {
      const {limit,base,shut,taper}=cols[col];
      const upper=mix(limit,shut,t), lower=mix(base,shut,t*.8+t*t*.2);
      const thickness=(.18+2.15*taper)*(1+.95*(1-t));
      const cheekLift=smile*1.23*taper*(1-t);
      for(let row=0;row<h;row++) {
        const i=row*w+col, wgt=weights[i], destination=i*4;
        if(wgt<.001) {bytes[destination+3]=0;continue;}
        const py=y+row+.5, source=i*3;
        const gaze=hasGaze ? gazeWeights[i] : 0;
        // As the smile lifts the cheek, the painted lower lid rises a fraction
        // without dragging the upper lash down across the eye.
        const lift=cheekLift*smooth(base-12,base-3,py)*(1-smooth(base+1,base+6,py));
        if(repair<.0001 && gaze<.001 && lift<.001) {bytes[destination+3]=0;continue;}
        const u=clamp(col-gazeX*3.15*gaze,0,w-1);
        const v=clamp(row-gazeY*1.35*gaze+lift,0,h-1);
        const sx=Math.floor(u),sy=Math.floor(v),fx=u-sx,fy=v-sy;
        const s00=(sy*w+sx)*3, s10=(sy*w+Math.min(w-1,sx+1))*3;
        const s01=(Math.min(h-1,sy+1)*w+sx)*3, s11=(Math.min(h-1,sy+1)*w+Math.min(w-1,sx+1))*3;
        const aperture=smooth(-.5,.55,py-upper)*(1-smooth(-.55,.65,py-lower))*
          smooth(.12,1.4,lower-upper);
        const distance=Math.abs(py-(upper-.36*thickness))-.5*thickness;
        const core=(1-smooth(-.32,.63,distance))*smooth(0,.09,taper);
        const shadow=(1-smooth(-.15,1.22,distance))*.23*smooth(0,.12,taper);
        const lowerShade=(1-smooth(0,1.5,Math.abs(py-lower-.4)))*Math.sin(t*Math.PI)*.14*taper;
        for(let k=0;k<3;k++) {
          const o=gaze>.001 || lift>.001 ? mix(mix(original[s00+k],original[s10+k],fx),
            mix(original[s01+k],original[s11+k],fx),fy) : original[source+k];
          let color=mix(pigment[source+k],o,aperture);
          color=mix(color,[167,120,126][k],lowerShade);
          color=mix(color,[129,90,95][k],shadow);
          color=mix(color,mix([49,34,47][k],[63,44,51][k],t),core);
          bytes[destination+k]=mix(o,color,repair);
        }
        bytes[destination+3]=Math.round(wgt*255);
      }
    }
    eye.ctx.putImageData(pixels,0,0);
    ctx.drawImage(eye.canvas,x,y);
  }

  // The neutral illustration has a two-pixel painted lip seam, darker at its
  // corners. Keep that ink and the warm lip colours as a pair of movable lips.
  // Each channel is sampled from the immutable source, never last frame's mouth.
  function createMouth(pixel) {
    const x=395, y=228, width=61, height=44;
    const canvas=makeCanvas(width,height);
    const context=canvas.getContext("2d");
    const surface=context.createImageData(width,height);
    const source=new Uint8ClampedArray(width*height*3);
    for (let row=0; row<height; row++) {
      for (let col=0; col<width; col++) {
        const index=3*(row*width+col);
        for (let k=0; k<3; k++) source[index+k]=pixel(x+col,y+row,k);
      }
    }
    return {x,y,width,height,canvas,context,surface,source};
  }

  // Render a shaded oral cavity only inside the opening between the lips.
  // The tongue rises towards its middle and recedes behind the mouth corners.
  const roof=[105,61,69], cavityFloor=[150,88,94];
  const tongueLight=[213,148,145], tongueShadow=[184,111,119], enamel=[241,215,205];
  function mouth(ctx,model,smile,open,round=0,spread=0) {
    if (Math.max(smile,open)<.001) return;
    const {width,height,source,surface}=model;
    const bytes=surface.data;
    const restX=424.75, restY=246.88, halfRest=14.9;
    const grin=smooth(0,1,smile);
    const jaw=mix(open,smooth(0,1,open),.32);
    const center=restX+.24*grin-.13*jaw;
    // Rounding the lips for a vowel narrows the mouth. A smile gently widens it.
    const halfWidth=halfRest+2.0*grin-3.0*jaw+1.3*jaw*grin+4*spread*jaw-4.6*round*jaw;
    const gap=jaw*(15.5-.8*grin+2*round-2*spread);
    for (let col=0; col<width; col++) {
      const x=model.x+col;
      const u=(x-center)/halfWidth, absU=Math.abs(u);
      const crossSection=Math.max(0,1-u*u);
      const jawShape=Math.pow(crossSection,.67+.23*grin)*(1+.07*u);
      const lipShape=Math.pow(crossSection,.78)*(1-.14*Math.exp(-12*u*u)+.04*u);
      const nearMouth=1-smooth(1.12,1.86,absU);
      const corner=clamp(u,-1,1);
      // The screen-right corner lifts a little more than its counterpart.
      const lift=grin*(.40-3.14*corner*corner-.48*corner)
        +jaw*(.56+.32*Math.abs(corner));
      const upperTravel=-gap*(.31-.14*grin)*lipShape;
      const lowerTravel=gap*(.69+.14*grin)*jawShape;
      const upper=restY+lift+upperTravel, lower=restY+lift+lowerTravel;
      const opening=lower-upper, tapered=1-smooth(.78,1,absU);
      const tongueRidge=.51+.48*clamp(Math.abs(u+.07))**1.5+.03*Math.exp(-30*u*u);
      const toothDepth=.075+(.065+.075*grin)*crossSection;
      const revealTeeth=smooth(.39,.86,jaw)*(.20+.65*grin)*tapered;
      for (let row=0; row<height; row++) {
        const y=model.y+row, dest=4*(row*width+col);
        const area=nearMouth*smooth(229,238,y)*(1-smooth(264,271,y));
        if (area<=.001) {bytes[dest+3]=0; continue;}
        const above=y<(upper+lower)*.5;
        const anchor=above ? upper : lower;
        const influence=1-smooth(2,above?13:12,Math.abs(y-anchor));
        const sx=clamp(x-model.x+((restX+u*halfRest)-x)*influence*nearMouth,0,width-1);
        let motion=above?upperTravel:lowerTravel;
        // The upper lip retains most of the painted parting line. The lower
        // edge rolls forwards, exposing the softer pigment below that line.
        if (!above) motion-=.48*jaw*crossSection;
        const sy=clamp(row-(lift+motion)*influence*nearMouth,0,height-1);
        const ax=Math.floor(sx), ay=Math.floor(sy);
        const bx=Math.min(width-1,ax+1), by=Math.min(height-1,ay+1);
        const i00=3*(ay*width+ax), i10=3*(ay*width+bx);
        const i01=3*(by*width+ax), i11=3*(by*width+bx);
        const fx=sx-ax, fy=sy-ay;
        const cover=smooth(-.52,.54,y-upper)*(1-smooth(-.54,.60,y-lower))*
          smooth(0,1.25,opening);
        const depth=clamp((y-upper)/Math.max(.01,opening));
        const sideShadow=1-.16*smooth(.57,1,absU);
        const tongue=smooth(tongueRidge-.045,tongueRidge+.12,depth)*smooth(2.8,8,opening);
        const teeth=revealTeeth*(1-smooth(toothDepth-.04,toothDepth+.08,depth))*
          (.72+.28*smooth(0,.12,depth));
        for (let k=0; k<3; k++) {
          const skin=mix(mix(source[i00+k],source[i10+k],fx),
            mix(source[i01+k],source[i11+k],fx),fy);
          let interior=mix(roof[k],cavityFloor[k],smooth(0,.94,depth))*sideShadow;
          const tongueColor=mix(tongueShadow[k],tongueLight[k],smooth(tongueRidge-.10,.95,depth))
            *(1-.06*smooth(.45,1,absU));
          interior=mix(interior,tongueColor,tongue*.93);
          interior=mix(interior,enamel[k],teeth);
          bytes[dest+k]=mix(skin,interior,cover);
        }
        bytes[dest+3]=Math.round(area*255);
      }
    }
    model.context.putImageData(surface,0,0);
    ctx.drawImage(model.canvas,model.x,model.y);
  }

  window.drawFace=function drawFace(ctx,p={},material=art) {
    if(!material) return;
    const blink=clamp(p.blink || 0),wink=clamp(p.wink || 0);
    const gx=clamp(p.gazeX || 0,-1,1),gy=clamp(p.gazeY || 0,-1,1);
    const smile=clamp(p.smile || 0);
    renderEye(ctx,material.left,clamp(p.leftClosed??(1-(1-wink)*(1-blink))),gx,gy,smile);
    renderEye(ctx,material.right,clamp(p.rightClosed??blink),gx,gy,smile);
    mouth(ctx,material.mouth,smile,clamp(p.mouthOpen || 0),clamp(p.mouthRound||0),clamp(p.mouthWidth||0,-1,1));
  };
})();
