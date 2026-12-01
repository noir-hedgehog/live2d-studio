// Bake a hanging skirt into the held skirt's UV domain. Run after build-model.cjs.
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
function ramp(a,b,x) {
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}

// Generated transparency can contain isolated pencil-coloured flecks. A median
// support mask and the largest connected component retain the attached ruffles.
async function cleanSource(image,keepEdge=false) {
  const {width:w,height:h}=image.info, rgba=image.data;
  let mask=sharp(rgba,{raw:{width:w,height:h,channels:4}}).extractChannel(3);
  if(!keepEdge) mask=mask.median(5);
  const support=await mask.threshold(keepEdge?2:85).raw().toBuffer();
  const seen=new Int32Array(w*h), queue=new Int32Array(w*h);
  let largest=0,largestSize=0,label=0;
  for(let i=0;i<support.length;i++) {
    if(!support[i]||seen[i]) continue;
    let take=0,add=1;
    label++;queue[0]=i;seen[i]=label;
    while(take<add) {
      const at=queue[take++], x=at%w, y=Math.floor(at/w);
      for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++) {
        for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++) {
          const next=yy*w+xx;
          if(support[next]&&!seen[next]) {seen[next]=label;queue[add++]=next;}
        }
      }
    }
    if(add>largestSize) {largestSize=add;largest=label;}
  }
  if(largestSize<w*h*.33) throw Error('Hanging skirt has no continuous silhouette');
  if(keepEdge) {
    for(let i=0;i<seen.length;i++) if(seen[i]!==largest) rgba[i*4+3]=0;
    return;
  }
  const main=Buffer.from(seen.map(v=>v===largest?255:0));
  const feather=await sharp(main,{raw:{width:w,height:h,channels:1}}).blur(.78).greyscale().raw().toBuffer();
  for(let i=0;i<w*h;i++) {
    const edge=clamp((feather[i]-15)/225);
    rgba[i*4+3]=Math.round(rgba[i*4+3]*edge);
  }
}

// Use the longest horizontal run so a fine accessory or disconnected ink speck
// cannot set the waist width. Its seam is inherited from the neutral painting.
function spanRows(image) {
  const {width:w,height:h}=image.info;
  const rows=[];
  for(let y=0;y<h;y++) {
    let start=0,left=0,right=0;
    for(let x=0;x<=w;x++) {
      if(x<w&&image.data[(y*w+x)*4+3]>90) continue;
      if(x-start>right-left){left=start;right=x;}
      start=x+1;
    }
    rows.push([left,right]);
  }
  return rows;
}

function sampleRGBA(image,x,y,out) {
  const {width:w,height:h}=image.info, data=image.data;
  if(x<0||y<0||x>=w-1||y>=h-1) {out.fill(0);return;}
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const i0=(iy*w+ix)*4, i1=i0+4, i2=i0+w*4, i3=i2+4;
  const a0=(1-fx)*(1-fy)*data[i0+3], a1=fx*(1-fy)*data[i1+3];
  const a2=(1-fx)*fy*data[i2+3], a3=fx*fy*data[i3+3];
  const sum=a0+a1+a2+a3;
  for(let k=0;k<3;k++) out[k]=sum ? (data[i0+k]*a0+data[i1+k]*a1+data[i2+k]*a2+data[i3+k]*a3)/sum : 0;
  out[3]=sum;
}

async function main() {
  const env={window:{}};
  vm.runInNewContext(await fs.readFile(path.join(root,'cloth.js'),'utf8'),env);
  vm.runInNewContext(await fs.readFile(path.join(root,'model/character.js'),'utf8'),env);
  const skirt=env.window.CHARACTER_MODEL.parts.find(p=>p.id==='skirt');
  const read=file=>sharp(path.join(root,file)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const [held,dropped]=await Promise.all([read(skirt.src),read('artwork/skirt-released-source.png')]);
  await cleanSource(dropped);
  const heldEdges=spanRows(held), newEdges=spanRows(dropped);
  const bake=Buffer.alloc(skirt.width*skirt.height*4);
  const offset=new Float64Array(2), color=new Float64Array(4);
  for(let row=0;row<skirt.height;row++) for(let col=0;col<skirt.width;col++) {
    const x=col+skirt.x, y=row+skirt.y, index=(row*skirt.width+col)*4;
    env.window.PortraitCloth.drop(x+.5,y+.5,offset,0);
    const wx=x+offset[0],wy=y+offset[1];
    // Fit the released art to the waist angle, hip line and knee-length hem.
    const gy=(wy-525)/.55;
    const centre=mix(385,366,ramp(555,1130,wy));
    const width=mix(.565,.572,ramp(565,1040,wy));
    let gx=579+(wx-centre)/width;
    const [a,b]=heldEdges[row], [c,d]=newEdges[clamp(Math.floor(gy),0,newEdges.length-1)];
    if(b-a>45&&d-c>45&&y<766) {
      const registered=c+(col-a)*(d-c)/(b-a);
      gx=mix(registered,gx,ramp(640,762,y));
    }
    sampleRGBA(dropped,gx,gy,color);
    // White silk in the original has bright highlights and cooler dark rolls.
    // Expand the broad mid-tones slightly while keeping the generated linework.
    const luma=.23*color[0]+.65*color[1]+.12*color[2];
    const tone=(luma-219)*.14+1.3-3.0*(1-ramp(158,205,luma));
    for(let k=0;k<3;k++) color[k]=clamp(color[k]+tone,0,255);
    const t=ramp(589,690,y), prevAlpha=held.data[index+3], nextAlpha=color[3];
    const alpha=mix(prevAlpha,nextAlpha,t);
    for(let k=0;k<3;k++) bake[index+k]=alpha ? Math.round(mix(held.data[index+k]*prevAlpha,color[k]*nextAlpha,t)/alpha) : 0;
    bake[index+3]=Math.round(alpha);
  }
  await cleanSource({info:{width:skirt.width,height:skirt.height},data:bake},true);
  const target=path.join(root,'model/cloth/skirt-release.png');
  await fs.mkdir(path.dirname(target),{recursive:true});
  await sharp(bake,{raw:{width:skirt.width,height:skirt.height,channels:4}})
    .png({compressionLevel:9}).toFile(target);
  console.log(path.relative(root,target),skirt.width,skirt.height);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
