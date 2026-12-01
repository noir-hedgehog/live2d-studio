// Register the two profile views and the raised hand directly from their
// original character paintings. Their native samples are also the render atlas.
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const width=120,height=164;
const offer={width:140,height:196,wrist:[67,62],fade:[2,15]};
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
function smooth(a,b,v) {
  const t=clamp((v-a)/(b-a));
  return t*t*(3-2*t);
}
const profile={src:'offer-study.png',wrist:[155,1228],axis:[-.37,.929],
  span:60,length:1.63,bounds:[74,1193,199,1420],underlap:0};
const greeting={src:'greeting-study.png',wrist:[139,539],axis:[.039,-.999],
  span:62.5,length:1.87,bounds:[40,302,253,555],underlap:-3};
const paintings={farTurn:profile,nearTurn:{...profile,mirror:true},farWave:greeting};

function keepWristComponent(rgba) {
  const visited=new Uint8Array(width*height),queue=[22*width+60];
  visited[queue[0]]=1;
  for(let n=0;n<queue.length;n++) {
    const at=queue[n],y=Math.floor(at/width),x=at%width;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
      const xx=x+dx,yy=y+dy;
      if(xx<0 || yy<0 || xx>=width || yy>=height)continue;
      const index=yy*width+xx;
      if(visited[index] || rgba[index*4+3]<12)continue;
      visited[index]=1;queue.push(index);
    }
  }
  for(let i=0;i<visited.length;i++)if(!visited[i])rgba[i*4+3]=0;
}
async function restore(name,directory) {
  const p=paintings[name],rgba=Buffer.alloc(width*height*4);
  const source=await sharp(path.join(directory,'artwork',p.src)).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const [left,top,right,bottom]=p.bounds;
  const mag=Math.hypot(...p.axis),ax=p.axis[0]/mag,ay=p.axis[1]/mag;
  const crossScale=p.span/30.5,ss=5;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    let rr=0,gg=0,bb=0,aa=0;
    for(let sy=0;sy<ss;sy++)for(let sx=0;sx<ss;sx++) {
      const u=(x+(sx+.5)/ss-60)*(p.mirror?-1:1),v=y+(sy+.5)/ss-22;
      const along=Math.max(p.underlap,v)*p.length,cross=u*crossScale;
      const nx=p.wrist[0]+ax*along+ay*cross,ny=p.wrist[1]+ay*along-ax*cross;
      if(nx<left || nx>right || ny<top || ny>bottom)continue;
      // The dress touches the profile at this traced edge.
      if(p!==greeting && ny>=1237 && ny<1277 && nx>181.6-.242*(ny-1240))continue;
      const offset=3*(Math.round(ny)*source.info.width+Math.round(nx));
      const r=source.data[offset],g=source.data[offset+1],b=source.data[offset+2];
      const a=smooth(0,6.2,Math.min(r-g-7,(r-b-11)*.85));
      if(!a)continue;
      const light=smooth(136,245,r);
      rr+=(r+.7*light)*a;
      gg+=(g+(2.3+1.8*(1-smooth(5,32,v)))*light)*a;
      bb+=(b+3.4*light)*a;
      aa+=a;
    }
    if(aa<.001)continue;
    const i=(y*width+x)*4;
    rgba[i]=clamp(Math.round(rr/aa),0,255);
    rgba[i+1]=clamp(Math.round(gg/aa),0,255);
    rgba[i+2]=clamp(Math.round(bb/aa),0,255);
    rgba[i+3]=Math.round(255*aa/(ss*ss)*smooth(2,15,y+.5));
  }
  keepWristComponent(rgba);
  await sharp(rgba,{raw:{width,height,channels:4}}).png().toFile(path.join(directory,'model','hands',name+'.png'));
}
async function buildPalm(name,directory=root) {
  await fs.mkdir(path.join(directory,'model','hands'),{recursive:true});
  if(Object.hasOwn(paintings,name))return restore(name,directory);
  if(name==='nearOffer')return require('./offered-palm.cjs').buildOffered(directory);
  if(name==='farRelax' || name==='nearRelax')return require('./relaxed-palms.cjs').buildRelaxed(directory,name);
  throw new Error('Unknown hand pose '+name);
}
async function buildAll(directory=root) {
  await fs.mkdir(path.join(directory,'model','hands'),{recursive:true});
  await Promise.all([...Object.keys(paintings).map(name=>restore(name,directory)),
    require('./offered-palm.cjs').buildOffered(directory),require('./relaxed-palms.cjs').buildRelaxed(directory)]);
}
module.exports={buildAll,buildPalm,offer};
if(require.main===module)buildAll().catch(error=>{console.error(error);process.exitCode=1;});
