// Register the generated toe study to each original shoe. Rows are keyed to
// ankle strap, heel counter, bow, toenails and outsole, with a separate fit for
// each foot. Preserve the original leg and subpixel matte above the ankle.
const fs=require('node:fs/promises');
const path=require('node:path');
const vm=require('node:vm');
const sharp=require('sharp');
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function smooth(a,b,v) {const t=clamp((v-a)/(b-a));return t*t*(3-2*t);}
function interp(rows,value,k=1) {
  if(value<=rows[0][0])return rows[0][k];
  for(let i=1;i<rows.length;i++){
    if(value<=rows[i][0]){
      const a=rows[i-1],b=rows[i];return a[k]+(b[k]-a[k])*(value-a[0])/(b[0]-a[0]);
    }
  }
  return rows.at(-1)[k];
}
const sourceBox={left:475,top:1530,width:185,height:305};
const outline=[
 [0,38,100],[26,49,105],[55,60,114],[62,62,121],[72,63,121],[86,63,122],
 [95,66,127],[104,67,133],[115,68,141],[124,68,147],[136,67,150],[149,65,151],
 [160,63,148],[170,61,143],[178,59,138],[185,58,128],[194,51,125],[205,49,124],
 [214,45,122],[223,39,122],[234,35,119],[244,33,116],[253,31,109],[261,30,104],
 [267,32,97],[273,33,87],[277,38,78],[280,51,67]
];
const registration={
  legNear:{origin:1526,flip:false,knots:[[0,45],[25,72],[47,91],[91,126],[132,158],[163,192],[190,215],[213,235],[242,256],[259,275],[267,280]],
    skin:[-25,-37,-34],fabric:[-10,-13,-15]},
  legFar:{origin:1601,flip:true,knots:[[0,43],[27,73],[45,91],[89,127],[130,165],[150,189],[177,215],[205,237],[234,258],[251,274],[261,280]],
    skin:[3,2,2],fabric:[1,0,0]}
};
function pixel(rgb,u,v,c) {
  const w=sourceBox.width,x=Math.floor(u),y=Math.floor(v),fx=u-x,fy=v-y;
  const i=(y*w+x)*3+c;
  return (rgb[i]*(1-fx)+rgb[i+3]*fx)*(1-fy)+(rgb[i+3*w]*(1-fx)+rgb[i+3*w+3]*fx)*fy;
}
async function buildFeet(root,parts) {
  const dir=path.join(root,'model','feet');await fs.mkdir(dir,{recursive:true});
  const src=await sharp(path.join(root,'artwork','toe-study.png')).extract(sourceBox).removeAlpha().toColourspace('srgb').raw().toBuffer();
  for(const part of parts.filter(p=>registration[p.id])){
    const map=registration[part.id],w=part.width,h=part.height;
    const original=await sharp(path.join(root,part.src)).ensureAlpha().raw().toBuffer(),output=Buffer.from(original);
    for(let y=Math.max(0,map.origin-part.y);y<h;y++) {
      const row=part.y+y-map.origin,sy=interp(map.knots,row);
      let l=w,r=0;for(let x=0;x<w;x++)if(original[4*(y*w+x)+3]>=75){l=Math.min(l,x);r=x;}
      if(l>=r)continue;
      const sl=interp(outline,sy,1)+1.6,sr=interp(outline,sy,2)-1.6;
      for(let x=l;x<=r;x++){
        const i=4*(y*w+x),across=clamp((x-l)/(r-l));
        const sx=sl+(sr-sl)*(map.flip?1-across:across);
        const color=[pixel(src,sx,sy,0),pixel(src,sx,sy,1),pixel(src,sx,sy,2)];
        const isSkin=smooth(7,28,color[0]-color[2])*smooth(145,202,color[0]);
        const ink=smooth(85,167,.25*color[0]+.55*color[1]+.20*color[2]);
        const a=smooth(54,83,row)*smooth(.6,3.0,Math.min(x-l,r-x));
        for(let c=0;c<3;c++){
          const correction=map.fabric[c]+isSkin*(map.skin[c]-map.fabric[c]);
          output[i+c]=clamp(Math.round(original[i+c]+a*(color[c]+ink*correction-original[i+c])),0,255);
        }
      }
    }
    part.toeSrc='model/feet/'+part.id+'Toe.png';
    await sharp(output,{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(root,part.toeSrc));
  }
}
module.exports=buildFeet;
if(require.main===module){
  (async()=>{const root=path.resolve(__dirname,'..'),manifest=path.join(root,'model','character.js');
    const scope={window:{}};vm.runInNewContext(await fs.readFile(manifest,'utf8'),scope);
    const model=scope.window.CHARACTER_MODEL;await buildFeet(root,model.parts);
    await fs.writeFile(manifest,'window.CHARACTER_MODEL = '+JSON.stringify(model,null,2)+';\n');
  })().catch(err=>{console.error(err);process.exitCode=1;});
}
