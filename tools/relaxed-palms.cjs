// The first two paintings in the shared hand study are the lowered hands.
// Their wrist centres and diameters are registered independently. The painted
// finger lengths, overlaps and distal curves retain the study's proportions.
const path=require('node:path');
const fs=require('node:fs/promises');
const sharp=require('sharp');
const width=120,height=164,density=3;
const views=[
  {id:'farRelax',left:120,right:590,cx:262.5,cy:165,wristScale:4.04,scale:5.00,forearmSlope:.036,cuffTaper:.0032},
  {id:'nearRelax',left:618,right:1028,cx:894,cy:160,wristScale:3.63,scale:4.97,forearmSlope:-.103,cuffTaper:.0137}
];
const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
function ease(lo,hi,v) {
  const t=clamp((v-lo)/(hi-lo));
  return t*t*(3-2*t);
}
function sample(image,x,y,feather,pixels,dst) {
  const left=Math.floor(x),top=Math.floor(y),{width:w,height:h}=image.info;
  if(left<0||top<0||left+1>=w||top+1>=h)return;
  const fx=x-left,fy=y-top,data=image.data;
  let a=0,r=0,g=0,b=0;
  for(let row=0;row<2;row++)for(let col=0;col<2;col++) {
    const p=4*((top+row)*w+left+col);
    // Discard only the nearly transparent matte outside the watercolour edge.
    const alpha=clamp((data[p+3]-5)/248)*(col?fx:1-fx)*(row?fy:1-fy);
    if(!alpha)continue;
    const skin=ease(155,244,data[p]);
    r+=(data[p]+2.2*skin)*alpha;
    g+=(data[p+1]+6.6*skin)*alpha;
    b+=(data[p+2]+5.1*skin)*alpha;
    a+=alpha;
  }
  if(!a)return;
  pixels[dst]=Math.round(clamp(r/a,0,255));
  pixels[dst+1]=Math.round(clamp(g/a,0,255));
  pixels[dst+2]=Math.round(clamp(b/a,0,255));
  pixels[dst+3]=Math.round(255*a*feather);
}
async function render(view,image,dir) {
  const w=width*density,h=height*density,pixels=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++) {
    const v=(y+.5)/density-22,feather=ease(-20,-7,v);
    if(!feather)continue;
    const sy=view.cy+v*view.scale;
    const follow=ease(0,34,v);
    const cross=view.wristScale*(1+view.cuffTaper*Math.max(0,-v-3))
      +(view.scale-view.wristScale)*follow;
    // Match the existing forearm taper within the wrist overlap, then return
    // to the original painting's undistorted hand coordinate system.
    const centre=view.cx+view.forearmSlope*(sy-view.cy)*(1-follow);
    for(let x=0;x<w;x++) {
      const sx=centre+((x+.5)/density-60)*cross;
      if(sx<view.left||sx>view.right)continue;
      sample(image,sx,sy,feather,pixels,4*(y*w+x));
    }
  }
  const art=sharp(pixels,{raw:{width:w,height:h,channels:4}});
  await Promise.all([
    art.clone().png().toFile(path.join(dir,view.id+'Detail.png')),
    art.resize(width,height).png().toFile(path.join(dir,view.id+'.png'))
  ]);
}
async function buildRelaxed(root,name) {
  const active=name===undefined?views:views.filter(view=>view.id===name);
  if(!active.length)throw Error('Unknown relaxed hand: '+name);
  const dir=path.join(root,'model','hands');
  const filename=path.join(root,'artwork','slender-hand-study.png');
  const [image]=await Promise.all([
    sharp(filename).ensureAlpha().raw().toBuffer({resolveWithObject:true}),
    fs.mkdir(dir,{recursive:true})
  ]);
  await Promise.all(active.map(view=>render(view,image,dir)));
}
module.exports={buildRelaxed};
