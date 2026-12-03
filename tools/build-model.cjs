// Compile the illustration to independent HD mesh textures. Requires sharp only
// at build time. The preview loads the precompiled PNGs and the plain JS manifest.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const {cut, backing, layers} = require('./hd-contours.cjs');
const {finishLeg,finishHem}=require('./hd-legs.cjs');
const {reconstructHand}=require('./hd-hands.cjs');
const {classifyAnatomy,createAnatomyPass}=require('./hd-anatomy.cjs');

const width = 736, height = 1863, count = width*height;
const root = path.resolve(__dirname, '..');
const parts = layers.map(([id,pivot,mesh],index) => ({id,pivot,mesh,index}));
const byId = Object.fromEntries(parts.map(p => [p.id,p.index]));
const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
function interpolate(keys,v) {
  for (let i=1;i<keys.length;i++) if(v<=keys[i][0]) {
    const [a,x]=keys[i-1],[b,y]=keys[i];
    return x+(y-x)*clamp((v-a)/(b-a),0,1);
  }
  return keys.at(-1)[1];
}

async function raster(paths) {
  if(!paths) return null;
  const geometry=[].concat(paths).map(d=>'<path fill="white" d="'+d+'"/>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+geometry+'</svg>';
  return sharp(Buffer.from(svg)).ensureAlpha().extractChannel('alpha').raw().toBuffer();
}

// Four-connected wavefronts retain the coordinates of the nearest known sample.
function flood(w,h,seed) {
  const n=w*h, owner=new Int32Array(n).fill(-1), distance=new Uint16Array(n);
  const queue=new Int32Array(n);
  let end=0;
  function add(q,p) {
    if(owner[q]>=0) return;
    owner[q]=owner[p]; distance[q]=distance[p]+1; queue[end++]=q;
  }
  for(let p=0;p<n;p++) if(seed[p]) {owner[p]=p;queue[end++]=p;}
  for(let i=0;i<end;i++) {
    const p=queue[i],x=p%w;
    if(x) add(p-1,p);
    if(x+1<w) add(p+1,p);
    if(p>=w) add(p-w,p);
    if(p+w<n) add(p+w,p);
  }
  return {owner,distance};
}

function connected(seed,canAdd) {
  const queue=new Int32Array(count), seen=new Uint8Array(count);
  let end=0;
  function add(p) {
    if(p<0 || p>=count || seen[p] || !canAdd(p)) return;
    seen[p]=1;queue[end++]=p;
  }
  seed.forEach(add);
  for(let i=0;i<end;i++) {
    const p=queue[i], x=p%width;
    if(x) add(p-1);
    if(x<width-1) add(p+1);
    add(p-width); add(p+width);
  }
  return seen;
}

function matte(rgb) {
  const ink = new Uint8Array(count), seeds=[];
  for(let i=0;i<count;i++) ink[i]=255-Math.min(rgb[3*i],rgb[3*i+1],rgb[3*i+2]);
  for(let x=0;x<width;x++) seeds.push(x,(height-1)*width+x);
  for(let y=0;y<height;y++) seeds.push(y*width,y*width+width-1);
  for(const [x,y] of [[520,632],[472,592],[377,290],[366,284],[287,190],[564,224],[475,308],[460,307],[461,298],[462,299],[503,580],[508,579]]) seeds.push(y*width+x);
  const paper=connected(seeds,p=>ink[p]<18);
  const body=connected([421+130*width],p=>!paper[p]);
  const toBody=flood(width,height,body),toPaper=flood(width,height,body.map(v=>1-v));
  const alpha=new Uint8Array(count), color=new Uint8Array(rgb.length);
  for(let p=0;p<count;p++) {
    const outside=!body[p];
    let a=outside?0:1;
    if(toBody.distance[p]<=2 && toPaper.distance[p]<=2) {
      const center=toBody.owner[p], cx=center%width, cy=Math.floor(center/width);
      let peak=33;
      for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
        if(Math.abs(dx)+Math.abs(dy)>3 || cy+dy<0 || cy+dy>=height || cx+dx<0 || cx+dx>=width) continue;
        peak=Math.max(peak,ink[center+dx+dy*width]);
      }
      a=Math.min(1,ink[p]/peak);
      if(outside) a=ink[p]<3?0:Math.min(a,toBody.distance[p]===1?.53:.12);
    }
    alpha[p]=Math.round(a*255);
    if(a) for(let c=0;c<3;c++) color[p*3+c]=Math.max(0,Math.round(255-(255-rgb[p*3+c])/a));
  }
  return {alpha,color};
}

function classify(masks,alpha,rgb) {
  const labels=new Uint8Array(count).fill(byId.bodice);
  const order=['skirt','legNear','legFar','armFar','handFar','fingerFarB','fingerFarA','wristCharm',
    'armNear','handNear','fingerNearB','fingerNearA','sleeveFar','sleeveNear','bagRearStrap','bag',
    'head','bobFar','bobNear','ribbonFar','ribbonNear','choker','braid','braidTip'];
  for(const id of order) {
    const layer=masks[id], own=byId[id];
    for(let p=0;p<count;p++) if(layer[p]>115) labels[p]=own;
  }
  // The high-contrast pink edge at the hem resolves individual skirt folds
  // touching the legs. Track the connected skin on each side, then attach the
  // subpixel edge using the local skin/cloth color rather than a straight cut.
  const skinSeed=[249+1201*width,422+1191*width];
  const skin=connected(skinSeed,p=>{
    const y=Math.floor(p/width),x=p%width,i=3*p;
    return y>=1100 && y<=1215 && x>210 && x<490 && alpha[p]>25 &&
      rgb[i]-rgb[i+1]>8 && rgb[i]-rgb[i+2]>1;
  });
  const skinEdge=flood(width,height,skin);
  for(let y=1095;y<=1210;y++) for(let x=214;x<513;x++) {
    const p=y*width+x, i=3*p;
    const blueCast=rgb[i+2]-rgb[i], red=rgb[i]-rgb[i+1];
    const isEdge=skinEdge.distance[p]<=1 && blueCast<7 && red>2;
    if(skin[p] || isEdge) labels[p]=x<353 ? byId.legFar : byId.legNear;
    else if(labels[p]===byId.legFar || labels[p]===byId.legNear) labels[p]=byId.skirt;
  }
  // Both ankles and sandals are fully visible. A connected assignment below the
  // hem follows their fine straps right down to the toes without a dividing line.
  const far=connected([280+1260*width],p=>Math.floor(p/width)>=1210 && alpha[p]>20);
  for(let p=1210*width;p<count;p++) if(alpha[p]) labels[p]=far[p]?byId.legFar:byId.legNear;
  // Fine anti-aliased ink on dark accessories, immediately outside the spline.
  for(const id of ['ribbonFar','ribbonNear','choker','wristCharm','braid','braidTip']) {
    const own=byId[id],dist=flood(width,height,masks[id].map(v=>v>110?1:0)).distance;
    for(let p=0;p<count;p++) {
      if(!alpha[p] || !dist[p] || dist[p]>2 || labels[p]===own) continue;
      const light=Math.max(rgb[3*p],rgb[3*p+1],rgb[3*p+2]);
      if(light<128 && [byId.bodice,byId.skirt,byId.armFar,byId.handFar,byId.sleeveNear].includes(labels[p])) labels[p]=own;
    }
  }
  // Paint the complete wrist-to-elbow arm silhouette into the arm. The outer
  // edge almost coincides with the bag on white paper; source chroma is the
  // reliable separator when the hand lifts substantially.
  for(let y=550;y<722;y++) for(let x=118;x<278;x++) {
    const p=y*width+x, i=p*3;
    if(!alpha[p] || labels[p]===byId.bag || labels[p]===byId.handFar || labels[p]===byId.wristCharm) continue;
    if(x<interpolate([[550,303],[572,287],[593,265],[620,229],[658,203],[688,183],[721,167]],y)) labels[p]=byId.armFar;
  }
  for(let y=716;y<747;y++) for(let x=126;x<155;x++) {
    const p=y*width+x;
    if(labels[p]===byId.skirt || labels[p]===byId.bodice) labels[p]=byId.handFar;
  }
  // Reassign the entire fine cord, including its antialiased edge. Keep skin
  // between the two cords on the torso when the wearer turns.
  for(let y=319;y<=374;y++) for(let x=389;x<=438;x++) {
    const p=y*width+x, i=p*3;
    const farX=interpolate([[319,412],[323,412],[337,407.8],[348,405],[356,402.8],[365,399.9],[371,398.8]],y);
    const nearX=interpolate([[319,421.7],[324,423.7],[337,425.6],[355,427.4],[366,428.4],[373,428.8]],y);
    const left=Math.abs(x-farX)<5.5, right=Math.abs(x-nearX)<5.5;
    if(y<=322 && labels[p]===byId.choker) continue;
    const dark=Math.max(rgb[i],rgb[i+1],rgb[i+2])<175 || (rgb[i]-rgb[i+2]<12 && rgb[i]<202);
    if((left||right) && dark) labels[p]=left?byId.ribbonFar:byId.ribbonNear;
    else if(labels[p]===byId.ribbonFar||labels[p]===byId.ribbonNear) labels[p]=byId.bodice;
  }
  for(const id of ['choker','ribbonFar','ribbonNear']) {
    const own=byId[id],seed=new Uint8Array(count);
    for(let p=0;p<count;p++) if(labels[p]===own && Math.max(rgb[p*3],rgb[p*3+1],rgb[p*3+2])<135) seed[p]=1;
    const distance=flood(width,height,seed).distance;
    for(let y=281;y<375;y++) for(let x=378;x<467;x++) {
      const p=y*width+x, was=labels[p]===own;
      if(was && distance[p]>1) labels[p]=byId.bodice;
      if(!was && distance[p]===1 && labels[p]===byId.bodice) labels[p]=own;
    }
  }
  classifyAnatomy(labels,alpha,rgb,byId);
  const solid=flood(width,height,alpha.map(a=>a>205?1:0));
  for(let p=0;p<count;p++) if(alpha[p]<160) labels[p]=labels[solid.owner[p]];
  return labels;
}

function sampler(rgb,x,y,c) {
  x=clamp(x,0,width-2); y=clamp(y,0,height-2);
  const px=Math.floor(x),py=Math.floor(y),s=x-px,t=y-py,p=(py*width+px)*3+c;
  return (1-t)*((1-s)*rgb[p]+s*rgb[p+3])+t*((1-s)*rgb[p+width*3]+s*rgb[p+width*3+3]);
}

const neckline=[[425,417],[457,413.9],[478,412.8],[499,416],[516,403],[526,395.2],[535,397.8],[545,402],[552,399.4],[561,391]];
const cuff=[[433,504],[450,503.9],[463,507],[475,511],[490,521],[502,535],[511,545.3],[521,552.4],[530,557],[537,557],[548,560.2],[553,558.1],[572,547.1],[587,543]];
const edge=[[504,447],[526,458],[546,472],[568,482],[584,477],[594,471],[604,478],[618,484],[643,499],[674,514],[705,532],[743,561],[783,594]];

// Place clean garment color below the braid. Shape the facing ruffle with its
// own neckline and hem coordinates so pulling the braid aside reveals folds.
function belowHair(id,x,y,rgb) {
  if(y<328 || y>610) return;
  const neck=interpolate(neckline,x),hem=interpolate(cuff,x),side=interpolate(edge,y);
  const ruffle=y<=hem+.6;
  if(id==='skirt' && !ruffle && x<=side+.7) {
    const sy=Math.max(620,y+64);
    return [x+interpolate(edge,sy)-side,sy,clamp(side+1-x,0,1)];
  }
  if(id==='bodice' && !ruffle && x<=side+.7 && y<565) {
    return [x-27,y+5,clamp(side+1-x,0,1)];
  }
  if(id!=='bodice' && id!=='sleeveNear') return;
  if(!ruffle) return [0,0,0];
  if(y<neck-3) {
    if(id==='sleeveNear') return [0,0,0];
    // The shoulder slopes down from behind the top knot to the sleeve.
    const skinStart=interpolate([[458,305],[474,318],[495,325],[520,330],[537,338],[548,352]],x);
    if(y<skinStart) return [0,0,0];
    return [438+(x-490)*.15,clamp(y-3,334,407),1];
  }
  const sx=539.3+clamp((514-x)*.32,0,17);
  const t=(y-neck)/(hem-neck);
  return [sx,interpolate(neckline,sx)+t*(interpolate(cuff,sx)-interpolate(neckline,sx)),1];
}

function reconstruction(id,upper,x,y,rgb) {
  const hand=reconstructHand(id,upper,x,y);
  if(hand) return hand;
  if((upper==='braid' || upper==='braidTip') && (id==='bodice' || id==='sleeveNear' || id==='skirt')) {
    return belowHair(id,x,y,rgb);
  }
  if(id==='legFar') {
    const sx=clamp(x+(1215-y)*.10,248,324);
    return [sx,1220+Math.abs(1190-y)*.20,1];
  }
  if(id==='legNear') {
    const sx=clamp(x,382,462);
    return [sx,1215+Math.abs(1185-y)*.13,1];
  }
  if(id==='bodice' && (upper==='ribbonFar'||upper==='ribbonNear')) {
    return [x + (upper==='ribbonFar'?-7:7), y+1,1];
  }
  if(id==='bodice' && upper==='choker') {
    if(y<300) return [clamp(x,399,451),287+clamp((y-285)*.1,-2,2),1];
    return [clamp(x+8,384,452),326+(y-316)*.2,1];
  }
}

function compilePart(part,labels,masks,alpha,color,rgb) {
  const {id,index}=part, ext=masks[id];
  let x0=width,y0=height,x1=0,y1=0;
  const coveredAt=p=>ext && labels[p]>index && ext[p]>0 && alpha[p]>0;
  for(let p=0;p<count;p++) {
    if(!(labels[p]===index && alpha[p]) && !coveredAt(p)) continue;
    const x=p%width,y=Math.floor(p/width);
    x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
  }
  if(x1<x0) throw Error('Empty layer '+id);
  x0=Math.max(0,x0-2);y0=Math.max(0,y0-2);
  x1=Math.min(width-1,x1+2);y1=Math.min(height-1,y1+2);
  const w=x1-x0+1,h=y1-y0+1,n=w*h;
  const visible=new Uint8Array(n),covered=new Uint8Array(n),seeds=new Uint8Array(n);
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const p=(y0+j)*width+x0+i,k=j*w+i;
    visible[k]=labels[p]===index && alpha[p]>0;
    covered[k]=coveredAt(p)?ext[p]:0;
  }
  const inside=flood(w,h,visible.map(v=>1-v)).distance;
  const threshold=(id.startsWith('ribbon') || id==='wristCharm') ? 1 : 3;
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const p=(y0+j)*width+x0+i,k=j*w+i;
    seeds[k]=visible[k] && alpha[p]>210 && inside[k]>=threshold;
  }
  const source=flood(w,h,seeds).owner;
  const rgba=Buffer.alloc(n*4), filled=[];
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const x=x0+i,y=y0+j,p=y*width+x,k=j*w+i;
    let q=p,a=0;
    if(visible[k]) a=alpha[p];
    else if(covered[k]) {
      const donor=source[k];
      if(donor<0) continue;
      q=(y0+Math.floor(donor/w))*width+x0+donor%w;
      a=Math.round(alpha[p]*covered[k]/255);
      const sample=reconstruction(id,parts[labels[p]].id,x,y,rgb);
      if(sample) {
        if(sample[2]===0) continue;
        for(let c=0;c<3;c++) rgba[k*4+c]=Math.round(sampler(rgb,sample[0],sample[1],c));
        rgba[k*4+3]=Math.round(a*sample[2]); continue;
      }
      filled.push(k);
    } else continue;
    for(let c=0;c<3;c++) rgba[k*4+c]=color[q*3+c];
    rgba[k*4+3]=a;
  }
  // Smooth nearest-neighbour underpainting only inside the hidden region.
  for(let pass=0;pass<40;pass++) for(const k of filled) {
    if((k+Math.floor(k/w)+pass)%2) continue;
    const offsets=[k-1,k+1,k-w,k+w].filter(q=>q>=0 && q<n && (covered[q]||seeds[q])&&rgba[q*4+3]>120);
    if(!offsets.length) continue;
    for(let c=0;c<3;c++) rgba[k*4+c]=Math.round(offsets.reduce((v,q)=>v+rgba[q*4+c],0)/offsets.length);
  }
  return {rgba,w,h,x:x0,y:y0};
}

// A raised forearm reveals the opposite side of the bracelet. Register the
// painted ring in the greeting study at (108,599) to the same clasp UV as the
// original (135,735); its hanging stone is a separate, gravity-driven part.
async function greetingBracelet(dir) {
  const left=97,top=545,width=76,height=58;
  const buffer=await sharp(path.join(root,'artwork/greeting-study.png'))
    .extract({left,top,width,height}).removeAlpha().raw().toBuffer();
  const rgba=Buffer.alloc(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=y*width+x,sx=x+left,sy=y+top;
    const red=buffer[3*i],green=buffer[3*i+1],blue=buffer[3*i+2];
    const allowed=sy<600.2 && sy>545+(sx<135?7:0) && sx>=99 && sx<171;
    const ink=clamp((204-Math.min(red,.59*green+.41*blue))/53,0,1);
    rgba.set([red,green,blue,allowed?Math.round(255*ink):0],4*i);
  }
  await sharp(rgba,{raw:{width,height,channels:4}}).rotate(180).resize(38,29)
    .png().toFile(path.join(dir,'farWaveCuff.png'));
  return {id:'farWaveCuff',src:'model/hands/farWaveCuff.png',x:102.5,y:733,
    width:38,height:29,cols:5,rows:4,pivot:[135,735]};
}

async function palmCards(rgb,alpha) {
  // The wristband belongs to the retained reference hand in its original
  // pose. Preserve that same jewellery on the two replacement hand drawings.
  const dir=path.join(root,'model','hands');
  await fs.mkdir(dir,{recursive:true});
  const x=112,y=688,w=43,h=58,rgba=Buffer.alloc(w*h*4);
  const cuff=await raster('M 129 691 Q 121 701 118 705 L 115.5 722 L 121 723 L 121 717 L 123 726 L 121 736 L 126.5 737 L 127.8 733 Q 130 743 135.5 744.8 Q 141 742 143 737.5 L 146.7 737 L 146 722.1 L 141 722.7 L 138 730 Q 129 726 127 716 Q 124 702 131.7 690 Z');
  for(let row=0;row<h;row++) for(let col=0;col<w;col++) {
    const p=(y+row)*width+x+col,k=(row*w+col)*4;
    const r=rgb[p*3],g=rgb[p*3+1],b=rgb[p*3+2];
    const ink=clamp((226-Math.min(r*.53+g*.36+b*.11,r*.2+g*.5+b*.3))/48,0,1);
    const a=alpha[p]*cuff[p]/255*ink;
    rgba[k]=r; rgba[k+1]=g; rgba[k+2]=b; rgba[k+3]=Math.round(a);
  }
  await sharp(rgba,{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(dir,'farCuff.png'));
  return [
    ...['farRelax','farTurn','farWave','nearRelax','nearTurn','nearOffer'].map(id=>{
      const [wx,wy]=id.startsWith('near')?[609,768]:[131,714];
      if(id==='nearOffer'){
        const {width,height,wrist}=require('./build-offer-hand.cjs');
        return {id,src:'model/hands/'+id+'.png',detailSrc:'model/hands/nearOfferDetail.png',x:wx-wrist[0],y:wy-wrist[1],width,height,
          cols:18,rows:28,pivot:[wx,wy]};
      }
      const detail=id==='farRelax'||id==='nearRelax'?{detailSrc:'model/hands/'+id+'Detail.png'}:{};
      return {id,src:'model/hands/'+id+'.png',...detail,x:wx-60,y:wy-22,width:120,height:164,
        cols:12,rows:17,pivot:[wx,wy]};
    }),
    {id:'farCuff',src:'model/hands/farCuff.png',x,y,width:w,height:h,cols:4,rows:5,pivot:[131,714]},
    await greetingBracelet(dir)
  ];
}

// Tint just the contour toward the adjacent painted skin. Each pose has its
// own light and shadow, so sample its own drawing on each side of the arm.
async function softenForearmInk(arm) {
  const strengthByY = [[522, 0], [552, .14], [750, .14], [777, 0]];
  for (const source of [arm.src, arm.offerSrc, arm.elbowUpSrc, arm.elbowDownSrc]) {
    const file = path.join(root, source);
    const {data, info} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    for (let row = 0; row < info.height; row++) {
      const strength = interpolate(strengthByY, arm.y + row);
      if (!strength) continue;
      const start = row * info.width;
      const alpha = x => data[4 * (start + x) + 3];
      let left = 0, right = info.width - 1;
      while (left < right && alpha(left) < 128) left++;
      while (right > left && alpha(right) < 128) right--;
      if (right - left < 10) continue;
      for (const [edge, inward] of [[left, 1], [right, -1]]) {
        const skin = 4 * (start + edge + 5 * inward);
        for (let depth = -2; depth <= 2; depth++) {
          const x = edge + depth * inward, i = 4 * (start + x);
          if (x < 0 || x >= info.width || !alpha(x) || data[i + 1] >= data[skin + 1]) continue;
          const tint = strength * (1 - Math.max(0, depth) / 3);
          for (let c = 0; c < 3; c++) data[i + c] += Math.round((data[skin + c] - data[i + c]) * tint);
        }
      }
    }
    await sharp(data, {raw: info}).png().toFile(file);
  }
}

async function main() {
  const file=process.argv[2] || path.join(root,'artwork','reference-hd.png');
  const {info,data}=await sharp(file).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true});
  if(info.width!==width || info.height!==height) throw Error('Expected the 736 × 1863 HD reference.');
  const masks={},extensions={};
  for(const {id} of parts) { masks[id]=await raster(cut[id]); extensions[id]=await raster(backing[id]); }
  const {alpha,color}=matte(data);
  const labels=classify(masks,alpha,data);
  const applyOverlap=require('./hd-overlaps.cjs').createOverlapPass(data,alpha,labels,byId);
  const applyAnatomy=createAnatomyPass(data,alpha,labels,byId);
  const axilla=await require('./hd-axilla.cjs')(root);
  const assets=path.join(root,'model','hd'); await fs.mkdir(assets,{recursive:true});
  const entries=[];
  for(const part of parts) {
    const {rgba,w,h,x,y}=compilePart(part,labels,extensions,alpha,color,data);
    applyOverlap(part.id,{rgba,w,h,x,y});
    applyAnatomy(part.id,{rgba,w,h,x,y});
    if(part.id==='armFar'||part.id==='armNear') axilla.upperArm(part.id,{rgba,w,x,y});
    if(part.id === 'legFar' || part.id === 'legNear') {
      finishLeg(part.id,{rgba,w,h,x,y},data,labels,part.index,alpha);
    }
    if(part.id==='skirt') finishHem({rgba,w,h,x,y},data,alpha);
    await sharp(rgba,{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(assets,part.id+'.png'));
    const entry={id:part.id,src:'model/hd/'+part.id+'.png',x,y,width:w,height:h,cols:part.mesh[0],rows:part.mesh[1],pivot:part.pivot};
    if(part.id==='armFar' || part.id==='armNear') {
      // A closed waving elbow needs several vertices across the bend even on
      // the lower-density Canvas mesh.
      entry.cols=34; entry.rows=55;
    }
    if(part.id==='skirt') entry.releaseSrc='model/cloth/skirt-release.png';
    entries.push(entry);
  }
  await require('./hd-garment.cjs')(root,entries,data,axilla,alpha);
  entries.push(...await palmCards(data,alpha),...await require('./build-greeting.cjs')(root,entries.find(part=>part.id==='armFar')));
  await require('./build-feet.cjs')(root,entries);
  await require('./build-offer-arm.cjs')(root,entries);
  const nearArmKeys=await require('./build-elbow-keys.cjs')(root,entries);
  await softenForearmInk(entries.find(part => part.id === 'armNear'));
  await require('./build-palms.cjs').buildAll(root);
  await require('./build-nape.cjs')(root,entries);
  const manifest={width,height,parts:entries,nearArmKeys};
  await fs.writeFile(path.join(root,'model','character.js'),'window.CHARACTER_MODEL = '+JSON.stringify(manifest,null,2)+';\n');
  console.log(entries.length+' texture layers compiled at '+width+' × '+height+'.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
